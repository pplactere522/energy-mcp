import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { getDeviceData, getDeviceReadingsByRange, getWaveformSamples } from '../api';
import ChatWindow from './ChatWindow.tsx';
import type { DeviceData } from '../utilities/DeviceData.ts'
import { formatReadingWithUnit, formatReading } from '../utilities/SparkUtils.ts'
import { toLocalDateTimeString, parseToIsoString } from '../utilities/range_utils.ts';
import type { RangeReadingsResponse } from '../utilities/range_utils.ts';

type ViewMode = 'grid' | 'sparks';

type SparkSeries = {
    voltage_a: number[];
    voltage_b: number[];
    voltage_c: number[];
    current_a: number[];
    current_b: number[];
    current_c: number[];
    frequency: number[];
    watts_total: number[];
    energy_interval_wh_q14: number[];
    energy_interval_wh_q23: number[];
    energy_interval_varh_q12: number[];
    energy_interval_varh_q34: number[];

    demand_interval_wh_q14: number[];
    demand_interval_wh_q23: number[];
    demand_interval_varh_q12: number[];
    demand_interval_varh_q34: number[];
    demand_interval_vah_q1234: number[];
    demand_watt_pos_total: number[];
    demand_watt_neg_total: number[];    
    demand_var_pos_total: number[];    
    demand_var_neg_total: number[];    
    demand_va_total: number[];        
};


function Sparkline({ values, strokeClass }: { values: number[]; strokeClass: string }) {
    const cleaned = values.filter(value => Number.isFinite(value));
    const trimmed = cleaned.slice(-36);

    console.log(values);
    if (trimmed.length < 2) {
        return (
            <div className="h-10">

            </div>
        );
    }

    const width = 1060;
    const height = 36;
    const padding = 3;
    const min = Math.min(...trimmed);
    const max = Math.max(...trimmed);
    const range = max - min || 1;
    const points = trimmed
        .map((value, index) => {
            const x = (index / (trimmed.length - 1)) * (width - padding * 2) + padding;
            const y = height - padding - ((value - min) / range) * (height - padding * 2);
            return `${x},${y}`;
        })
        .join(' ');

    return (
        <svg
            viewBox={`0 0 ${width} ${height}`}
            className={`w-full h-10 ${strokeClass}`}
            aria-hidden
        >
            <polyline
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
                points={points}
            />
        </svg>
    );
}

function SparkRow({
    label,
    unit,
    value,
    values,
    strokeClass,
    fractionDigits = 1
}: {
    label: string;
    unit: string;
    value: number | null | undefined;
    values: number[];
    strokeClass: string;
    fractionDigits?: number;
}) {
    const formatted = formatReading(value, fractionDigits);
    const displayValue = formatted === 'N/A' ? formatted : `${formatted} ${unit}`;

    return (
        <div className="flex items-center gap-3">
            <span className="text-gray-400 text-xs w-24">{label}</span>
            <div className="flex-1">
                <Sparkline values={values} strokeClass={strokeClass} />
            </div>
            <span className="text-gray-200 text-xs w-16 text-right">{displayValue}</span>
        </div>
    );
}

function WaveformChart({ series } : { series: number[][] }) {

    console.log(series);
    const trimmedSeries = series
        .map(channel => channel.filter(value => Number.isFinite(value)).slice(-900))
        .filter(channel => channel.length > 0);

    const maxlen = trimmedSeries.reduce((max, channel) => Math.max(max, channel.length), 0);


    if (maxlen < 2) {
        return (
            <div className="h-48 flex items-center justify-center text-sm text-gray-500 bg-gray-900/70 rounded">
                No samples
            </div>
        );
    }

    const width = 640;
    const height = 220;
    const values = trimmedSeries.flat();
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min || 1;

    const collorClasses = [
        'text-emerald-300',
        'text-sky-300',
        'text-indigo-300',
        'text-amber-300',
        'text-rose-300',
        'text-teal-300'
    ];

    return (
        <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-48"
            aria-hidden
        >
            {trimmedSeries.map((channel, index) => {
                if (channel.length < 2) return null;
                const points = channel
                    .map((value, pointIndex) => {
                        const x = (pointIndex / (channel.length - 1)) * width;
                        const y = height - ((value - min) / range) * height;
                        return `${x},${y}`;                        
                })
                .join(' ');
            
            return (
                <polyline 
                    key={`waveform-${index}`}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinejoin="round"            
                    strokeLinecap="round"            
                    points={points}
                    className={collorClasses[index % collorClasses.length]}
                    />
                );
            })}
        </svg>
    );
}

export default function Device() {
    const { deviceId } = useParams<{ deviceId: string }>();
    const [device, setDevice] = useState<DeviceData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [viewMode, setViewMode] = useState<ViewMode>('grid');
    const [sparkData, setSparkData] = useState<SparkSeries | null>(null);
    const [sparkLoading, setSparkLoading] = useState(false);
    const [sparkError, setSparkError] = useState('');

    const defaultEnd = new Date();
    const defaultStart = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [rangeStart, setRangeStart] = useState<string>(toLocalDateTimeString(defaultStart));
    const [rangeEnd, setRangeEnd] = useState<string>(toLocalDateTimeString(defaultEnd));
    const [appliedRange, setAppliedRange] = useState<{ start: string; end: string }>({
        start: toLocalDateTimeString(defaultStart),
        end: toLocalDateTimeString(defaultEnd),
    });
    const [rangeError, setRangeError] = useState('');

    const [selectedWaveformId, setSelectedWaveformId] = useState<string | null>(null);
    const [waveformSamples, setWaveformSamples] = useState<number[][] | null>(null);
    const [samplesLoading, setSamplesLoading] = useState(false);
    const [samplesError, setSamplesError] = useState('');
    const selectedWaveform = device?.recent_waveforms?.find(waveform => waveform.id == selectedWaveformId);

    useEffect(() => {
        if(!selectedWaveformId) return;

        let cancelled = false;
        setSamplesLoading(true);
        setSamplesError('');

        getWaveformSamples(selectedWaveformId)
            .then(data => {

                // Extract the first element which contains the sample data
                const sampleObj = data.waveformSamples?.[0];
                if (!sampleObj) {
                    if(!cancelled) setWaveformSamples([]);
                    return;
                }

                // Parse JSON strings and create number[][] array
                const parsedSamples: number[][] = [];
                const sampleKeys = ['samples_van', 'samples_vbn', 'samples_vcn', 'samples_ia', 'samples_ib', 'samples_ic'];  
                for (const key of sampleKeys) {
                    if (key in sampleObj) {
                        try {
                            const parsed = JSON.parse(sampleObj[key as keyof typeof sampleObj]);
                            parsedSamples.push(parsed);
                        } catch (err) {
                            console.error(`Failed to parse ${key}:`, err);
                        }
                    }
                }

                if(!cancelled) setWaveformSamples(parsedSamples);
            })
            .catch(err => {
                if(!cancelled) setSamplesError(`Failed to load waveform samples for index: ${selectedWaveformId}`);
                console.error(err);
            })
            .finally(() => {
                if(!cancelled) setSamplesLoading(false);
            });

            return () => {
                cancelled = true;
            };
    }, [selectedWaveformId]);

    function handleWaveformSelect(waveformId: string) {
        setSelectedWaveformId(waveformId);
        setWaveformSamples(null);
        setSamplesError('');
    }

    function handleWaveformClose() {
        setSelectedWaveformId(null);
        setWaveformSamples(null);
        setSamplesError('');
    }

    function handleApplyRange() {
        const startDate = new Date(rangeStart);
        const endDate = new Date(rangeEnd);

        if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
            setRangeError('Invalid date/time value');
            return;
        }
        if (startDate >= endDate) {
            setRangeError('Start must be before end');
            return;
        }

        setRangeError('');
        setAppliedRange({ start: rangeStart, end: rangeEnd });
        setSparkData(null);
    }

    function handlePresetRange(days: number) {
        const now = new Date();
        const start = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
        setRangeStart(toLocalDateTimeString(start));
        setRangeEnd(toLocalDateTimeString(now));
        setRangeError('');
    }

    useEffect(() => {
        async function loadDevice() {
            if (!deviceId) return;
            try {
                const data = await getDeviceData(deviceId);
                setDevice(data);
            } catch (err) {
                setError('Failed to load device data');
                console.error(err);
            } finally {
                setLoading(false);
            }
        }

        loadDevice();
    }, [deviceId]);

    useEffect(() => {
        if (viewMode !== 'sparks' || sparkData || sparkLoading) return;
        if (!deviceId) return;
        const currentDeviceId = deviceId;

        async function loadSparks() {
            setSparkLoading(true);
            setSparkError('');

            try {
                const fields = [
                    'readings.voltage.a',
                    'readings.voltage.b',
                    'readings.voltage.c',
                    'readings.current.a',
                    'readings.current.b',
                    'readings.current.c',
                    'readings.frequency',
                    'readings.watts.total',
                    'energy.interval.wh.q14',
                    'energy.interval.wh.q23',
                    'energy.interval.varh.q12',
                    'energy.interval.varh.q34',            

                    'demand.interval.wh.q14',
                    'demand.interval.wh.q23',
                    'demand.interval.varh.q12',
                    'demand.interval.varh.q34',
                    'demand.interval.vah.q1234',
                    'demand.watt.pos.total',
                    'demand.watt.neg.total',
                    'demand.var.pos.total',
                    'demand.var.neg.total',
                    'demand.var.total',
                ];

                const responses = await Promise.all(
                    fields.map(field => getDeviceReadingsByRange(
                        currentDeviceId,
                        [field],
                        parseToIsoString(appliedRange.start),
                        parseToIsoString(appliedRange.end)
                    ) as Promise<RangeReadingsResponse>)
                );

                const toValues = (response: RangeReadingsResponse) =>
                    response.readings
                        .map(reading => reading.value)
                        .filter(value => Number.isFinite(value));

                const seriesMap = new Map(
                    responses.map(response => [response.fields[0], toValues(response)])
                );

                setSparkData({
                    voltage_a: seriesMap.get('readings.voltage.a') || [],
                    voltage_b: seriesMap.get('readings.voltage.b') || [],
                    voltage_c: seriesMap.get('readings.voltage.c') || [],
                    current_a: seriesMap.get('readings.current.a') || [],
                    current_b: seriesMap.get('readings.current.b') || [],
                    current_c: seriesMap.get('readings.current.c') || [],
                    frequency: seriesMap.get('readings.frequency') || [],
                    watts_total: seriesMap.get('readings.watts.total') || [],
                    energy_interval_wh_q14: seriesMap.get('energy.interval.wh.q14') || [],
                    energy_interval_wh_q23: seriesMap.get('energy.interval.wh.q23') || [],
                    energy_interval_varh_q12: seriesMap.get('energy.interval.varh.q12') || [],
                    energy_interval_varh_q34: seriesMap.get('energy.interval.varh.q34') || [],

                    demand_interval_wh_q14: seriesMap.get('demand.interval.wh.q14') || [],
                    demand_interval_wh_q23: seriesMap.get('demand.interval.wh.q23') || [],
                    demand_interval_varh_q12: seriesMap.get('demand.interval.varh.q12') || [],
                    demand_interval_varh_q34: seriesMap.get('demand.interval.varh.q34') || [],
                    demand_interval_vah_q1234: seriesMap.get('demand.interval.vah.q1234') || [],
                    demand_watt_pos_total: seriesMap.get('demand.watt.pos.total') || [],
                    demand_watt_neg_total: seriesMap.get('demand.watt.neg.total') || [],
                    demand_var_pos_total: seriesMap.get('demand.var.pos.total') || [],
                    demand_var_neg_total: seriesMap.get('demand.var.neg.total') || [],
                    demand_va_total: seriesMap.get('demand.var.total') || [],                       
                });
            } catch (err) {
                console.error(err);
                setSparkError('Failed to load trends');
            } finally {
                setSparkLoading(false);
            }
        }

        void loadSparks();
    }, [deviceId, viewMode, appliedRange, sparkData, sparkLoading]);

    function getStatusColor(status: string): string {
        switch (status.toLowerCase()) {
            case 'online':
                return 'bg-green-900 text-green-100';
            case 'offline':
                return 'bg-red-900 text-red-100';
            case 'unknown':
            default:
                return 'bg-gray-700 text-gray-100';
        }
    }

    if (loading) {
        return (
            <div className="min-h-screen bg-gray-900 flex items-center justify-center">
                <p className="text-gray-400">Loading...</p>
            </div>
        );
    }

    if (!device) {
        return (
            <div className="min-h-screen bg-gray-900 flex items-center justify-center">
                <p className="text-gray-400">Device not found</p>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gray-900 flex flex-col pb-96">
            {/* Header */}
            <div className="bg-gray-800 border-b border-gray-700 px-6 py-4 flex items-center justify-between">
                <div className="flex items-center gap-4">
                    {/* <button
                        onClick={() => navigate('/facility')}
                        className="text-gray-400 hover:text-white transition-colors"
                    >
                        ← Back
                    </button> */}
                    <div>
                        <h1 className="text-2xl font-bold text-white">{device.device_name}</h1>
                        <span className={`inline-block mt-2 px-3 py-1 rounded-full text-xs font-medium ${getStatusColor(device.status)}`}>
                            {device.status}
                        </span>
                    </div>
                </div>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto px-6 py-8">
                {error && (
                    <div className="bg-red-900 border border-red-700 rounded-lg p-4 text-red-100 mb-4">
                        {error}
                    </div>
                )}

                {/* Summary Stats */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
                    <div className="bg-gray-800 border border-gray-700 rounded-lg p-6">
                        <p className="text-gray-400 text-sm mb-2">Anomalies</p>
                        <p className="text-4xl font-bold text-orange-400">{device.anomaly_count}</p>
                    </div>
                    <div className="bg-gray-800 border border-gray-700 rounded-lg p-6">
                        <p className="text-gray-400 text-sm mb-2">PQ Events</p>
                        <p className="text-4xl font-bold text-red-400">{device.pq_event_count}</p>
                    </div>
                    <div className="bg-gray-800 border border-gray-700 rounded-lg p-6">
                        <p className="text-gray-400 text-sm mb-2">Power Factor</p>
                        <p className="text-4xl font-bold text-blue-400">
                            {device.key_readings.power_factor?.toFixed(2) || 'N/A'}
                        </p>
                    </div>
                </div>

                {/* Key Readings - Grid/Graph Toggle */}
                <div className="mb-6">
                    <div className="flex items-center justify-between mb-4">
                        <h2 className="text-xl font-semibold text-white">Current Readings</h2>
                        <div className="flex gap-2">
                            <button
                                onClick={() => setViewMode('grid')}
                                className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                                    viewMode === 'grid'
                                        ? 'bg-blue-600 text-white'
                                        : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                                }`}
                            >
                                Grid
                            </button>
                            <button
                                onClick={() => setViewMode('sparks')}
                                className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                                    viewMode === 'sparks'
                                        ? 'bg-blue-600 text-white'
                                        : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                                }`}
                            >
                                Trends
                            </button>
                        </div>
                    </div>

                    {viewMode === 'grid' ? (
                        // Grid View
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                            <div className="bg-gray-800 border border-gray-700 rounded-lg p-4">
                                <p className="text-gray-400 text-sm mb-2">Voltage</p>
                                <p className="text-2xl font-bold text-gray-100">
                                    <SparkRow label="Phase AN" unit="V" value={device.key_readings.voltage_a} values={sparkData?.voltage_a || []} strokeClass="text-blue-400" />
                                    <SparkRow label="Phase BN" unit="V" value={device.key_readings.voltage_b} values={sparkData?.voltage_b || []} strokeClass="text-blue-400" />
                                    <SparkRow label="Phase CN" unit="V" value={device.key_readings.voltage_c} values={sparkData?.voltage_c || []} strokeClass="text-blue-400" />
                                </p>
                            </div>

                            <div className="bg-gray-800 border border-gray-700 rounded-lg p-4">
                                <p className="text-gray-400 text-sm mb-2">Current</p>
                                <p className="text-2xl font-bold text-gray-100">
                                    <SparkRow label="Phase A" unit="A" value={device.key_readings.current_a} values={sparkData?.current_a || []} strokeClass="text-blue-400" />
                                    <SparkRow label="Phase B" unit="A" value={device.key_readings.current_b} values={sparkData?.current_b || []} strokeClass="text-blue-400" />
                                    <SparkRow label="Phase C" unit="A" value={device.key_readings.current_c} values={sparkData?.current_c || []} strokeClass="text-blue-400" />
                                </p>
                            </div>
                            <div className="bg-gray-800 border border-gray-700 rounded-lg p-4">
                                <p className="text-gray-400 text-sm mb-2">Power</p>
                                <p className="text-2xl font-bold text-gray-100">
                                    <SparkRow label="Watts Total" unit="W" value={device.key_readings.watts_total} values={sparkData?.watts_total || []} strokeClass="text-blue-400" />
                                </p>
                            </div>

                            <div className="bg-gray-800 border border-gray-700 rounded-lg p-4">
                                <p className="text-gray-400 text-sm mb-2">Demand</p>
                                <p className="text-2xl font-bold text-gray-100">
                                    <SparkRow label="Watts Pos Total" unit="W" value={device.key_readings.demand_watt_pos_total} values={sparkData?.demand_watt_pos_total || []} strokeClass="text-blue-400" />
                                    <SparkRow label="Watts Neg Total" unit="W" value={device.key_readings.demand_watt_neg_total} values={sparkData?.demand_watt_neg_total || []} strokeClass="text-blue-400" />
                                    <SparkRow label="VAR Neg Total" unit="VAR" value={device.key_readings.demand_var_pos_total} values={sparkData?.demand_var_neg_total || []} strokeClass="text-blue-400" />
                                    <SparkRow label="VAR Neg Total" unit="VAR" value={device.key_readings.demand_var_neg_total} values={sparkData?.demand_var_neg_total || []} strokeClass="text-blue-400" />
                                </p>
                            </div>      

                            <div className="bg-gray-800 border border-gray-700 rounded-lg p-4">
                                <p className="text-gray-400 text-sm mb-2">Demand Interval</p>
                                <p className="text-2xl font-bold text-gray-100">
                                    <SparkRow label="Watts Pos Total" unit="W" value={device.key_readings.demand_interval_wh_q14} values={sparkData?.demand_interval_wh_q14 || []} strokeClass="text-blue-400" />
                                    <SparkRow label="Watts Neg Total" unit="W" value={device.key_readings.demand_interval_wh_q23} values={sparkData?.demand_interval_wh_q23 || []} strokeClass="text-blue-400" />
                                    <SparkRow label="VAR Neg Total" unit="VAR" value={device.key_readings.demand_interval_varh_q12} values={sparkData?.demand_interval_varh_q12 || []} strokeClass="text-blue-400" />
                                    <SparkRow label="VAR Neg Total" unit="VAR" value={device.key_readings.demand_interval_varh_q34} values={sparkData?.demand_interval_varh_q34 || []} strokeClass="text-blue-400" />
                                </p>
                            </div>                                                        


                            <div className="bg-gray-800 border border-gray-700 rounded-lg p-4">
                                <p className="text-gray-400 text-sm mb-2">Energy Interval</p>
                                <p className="text-2xl font-bold text-gray-100">
                                    <SparkRow label="Wh Q14" unit="Wh" value={device.key_readings.energy_interval_wh_q14} values={sparkData?.energy_interval_wh_q14 || []} strokeClass="text-blue-400" />
                                    <SparkRow label="Wh Q14" unit="Wh" value={device.key_readings.energy_interval_wh_q23} values={sparkData?.energy_interval_wh_q23 || []} strokeClass="text-blue-400" />
                                    <SparkRow label="VARh Q12" unit="Varh" value={device.key_readings.energy_interval_varh_q12} values={sparkData?.energy_interval_varh_q12 || []} strokeClass="text-blue-400" />
                                    <SparkRow label="VARh Q34" unit="Varh" value={device.key_readings.energy_interval_varh_q34} values={sparkData?.energy_interval_varh_q34 || []} strokeClass="text-blue-400" />
                                </p>
                            </div>
                                                      
                        </div>
                    ) : (
                        <div className="bg-gray-800 border border-gray-700 rounded-lg p-6 space-y-4">
                            <div className="space-y-4">
                                <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
                                    <div className="flex flex-wrap gap-2 items-center">
                                        <span className="text-xs text-gray-400 uppercase tracking-wide">Time range</span>
                                        {[[1, '1d'], [7, '7d'], [30, '30d'], [90, '90d']].map(([days, label]) => (
                                            <button
                                                key={label}
                                                type="button"
                                                onClick={() => handlePresetRange(Number(days))}
                                                className="px-3 py-1 rounded-lg bg-gray-700 text-gray-200 text-xs hover:bg-gray-600 transition"
                                            >
                                                {label}
                                            </button>
                                        ))}
                                    </div>
                                    <button
                                        type="button"
                                        onClick={handleApplyRange}
                                        className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-500 transition"
                                    >
                                        Apply range
                                    </button>
                                </div>
                                <div className="grid gap-3 sm:grid-cols-2">
                                    <label className="block text-sm text-gray-300">
                                        <span className="text-xs text-gray-400">Start</span>
                                        <input
                                            type="datetime-local"
                                            className="mt-1 w-full rounded-lg bg-gray-900 border border-gray-700 px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                            value={rangeStart}
                                            onChange={(e) => setRangeStart(e.target.value)}
                                        />
                                    </label>
                                    <label className="block text-sm text-gray-300">
                                        <span className="text-xs text-gray-400">End</span>
                                        <input
                                            type="datetime-local"
                                            className="mt-1 w-full rounded-lg bg-gray-900 border border-gray-700 px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                            value={rangeEnd}
                                            onChange={(e) => setRangeEnd(e.target.value)}
                                        />
                                    </label>
                                </div>
                                {rangeError && (
                                    <p className="text-xs text-red-300">{rangeError}</p>
                                )}
                            </div>
                            {sparkLoading ? (
                                <p className="text-gray-400 text-sm">Loading trends...</p>
                            ) : sparkError ? (
                                <p className="text-red-300 text-sm">{sparkError}</p>
                            ) : (
                                <>
                                    <div>
                                        <p className="text-gray-400 text-xs uppercase tracking-wide mb-3">Voltage</p>
                                        <div className="space-y-3">
                                            <SparkRow
                                                label="Voltage AN"
                                                unit="V"
                                                value={device.key_readings.voltage_a}
                                                values={sparkData?.voltage_a || []}
                                                strokeClass="text-blue-300"
                                            />
                                            <SparkRow
                                                label="Voltage BN"
                                                unit="V"
                                                value={device.key_readings.voltage_b}
                                                values={sparkData?.voltage_b || []}
                                                strokeClass="text-sky-300"
                                            />
                                            <SparkRow
                                                label="Voltage CN"
                                                unit="V"
                                                value={device.key_readings.voltage_c}
                                                values={sparkData?.voltage_c || []}
                                                strokeClass="text-indigo-300"
                                            />
                                        </div>
                                    </div>

                                    <div>
                                        <p className="text-gray-400 text-xs uppercase tracking-wide mb-3">Current</p>
                                        <div className="space-y-3">
                                            <SparkRow
                                                label="Current A"
                                                unit="A"
                                                value={device.key_readings.current_a}
                                                values={sparkData?.current_a || []}
                                                strokeClass="text-emerald-300"
                                            />
                                            <SparkRow
                                                label="Current B"
                                                unit="A"
                                                value={device.key_readings.current_b}
                                                values={sparkData?.current_b || []}
                                                strokeClass="text-teal-300"
                                            />
                                            <SparkRow
                                                label="Current C"
                                                unit="A"
                                                value={device.key_readings.current_c}
                                                values={sparkData?.current_c || []}
                                                strokeClass="text-green-300"
                                            />
                                        </div>
                                    </div>

                                    <div>
                                        <p className="text-gray-400 text-xs uppercase tracking-wide mb-3">Frequency</p>
                                        <SparkRow
                                            label="Frequency"
                                            unit="Hz"
                                            value={device.key_readings.frequency}
                                            values={sparkData?.frequency || []}
                                            strokeClass="text-amber-300"
                                            fractionDigits={2}
                                        />
                                    </div>

                                    <div>
                                        <p className="text-gray-400 text-xs uppercase tracking-wide mb-3">Power</p>
                                        <div className="space-y-3">
                                            <SparkRow
                                                label="Watts Total"
                                                unit="W"
                                                value={device.key_readings.watts_total}
                                                values={sparkData?.watts_total || []}
                                                strokeClass="text-emerald-300"
                                            />
                                        </div>
                                    </div>  

                                    <div>
                                        <p className="text-gray-400 text-xs uppercase tracking-wide mb-3">Energy In Interval</p>
                                        <div className="space-y-3">
                                            <SparkRow
                                                label="Wh Q14"
                                                unit="Wh"
                                                value={device.key_readings.energy_interval_wh_q14}
                                                values={sparkData?.energy_interval_wh_q14 || []}
                                                strokeClass="text-emerald-300"
                                            />
                                            <SparkRow
                                                label="Wh Q23"
                                                unit="Wh"
                                                value={device.key_readings.energy_interval_wh_q23}
                                                values={sparkData?.energy_interval_wh_q23 || []}
                                                strokeClass="text-teal-300"
                                            />
                                        </div>
                                    </div>                                                                        
                                </>
                            )}
                        </div>
                    )}
                </div>

                {/* Recent Waveform Events */}
                <div>
                    <h2 className="text-xl font-semibold text-white mb-4">Recent Waveform Events</h2>
                    {device.recent_waveforms && device.recent_waveforms.length > 0 ? (
                        <div className="space-y-3">
                            {device.recent_waveforms.map((waveform, idx) => (
                                <div
                                    key={waveform.id || idx}
                                    className="bg-gray-800 border border-gray-700 rounded-lg p-4"
                                >
                                    <div className="flex items-center justify-between mb-2">
                                        <span className="font-semibold text-gray-100">{waveform.trigger_type}</span>
                                        <button
                                            type="button"
                                            onClick={() => handleWaveformSelect(waveform.id)}
                                            className="text-xs text-blue-300 hover:text-blue-200 transition-colors"
                                            >
                                                View Samples
                                        </button>
                                    </div>
                                    <div className="text-gray-500 text-sm mb-2">
                                        {new Date(waveform.trigger_time).toLocaleDateString()}
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs text-gray-300">
                                        <div>
                                            <p className="text-gray-500">Duration</p>
                                            <p>{formatReadingWithUnit(waveform.duration, 'ms', 0)}</p>
                                        </div>
                                        <div>
                                            <p className="text-gray-500">RMS VAN</p>
                                            <p>{formatReadingWithUnit(waveform.rms_van, 'V')}</p>
                                        </div>
                                        <div>
                                            <p className="text-gray-500">RMS VBN</p>
                                            <p>{formatReadingWithUnit(waveform.rms_vbn, 'V')}</p>
                                        </div>
                                        <div>
                                            <p className="text-gray-500">RMS VCN</p>
                                            <p>{formatReadingWithUnit(waveform.rms_vcn, 'V')}</p>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <p className="text-gray-500">No waveform events recorded</p>
                    )}
                </div>
            </div>

            {selectedWaveformId && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                    <button
                        type="button"
                        aria-label="close waveform samples"
                        className="absolute inset-0 bg-black/60"
                        onClick={handleWaveformClose}
                    />
                    <div
                        role="dialog"
                        aria-modal="true"
                        className="relative w-full max-w-3xl bg-gray-900 border border-gray-700 reounder-xl p-6 shadow-xl"
                        >
                        <div className="flex items-start justify-between gap-4 mb-4">
                            <div>
                                <h3 className="text-lg font-gray-400 mt-1">
                                    {selectedWaveform && (
                                        <p>
                                            {selectedWaveform?.trigger_type} * {new Date(selectedWaveform?.trigger_time).toLocaleString()}
                                        </p>
                                    )}
                                </h3>
                            </div>
                            <button
                                type="button"
                                onClick={handleWaveformClose}
                                className="text-gray-400 hover:text-white text-sm"    
                            >
                                Close
                            </button>
                        </div>

                        {samplesLoading ? (
                            <div className="text-sm text-gray-400">Loading waveform samples...</div>   
                        ) : samplesError ? (
                            <div className="text-sm text-red-300">{samplesError}</div>   
                        ) : waveformSamples && waveformSamples.length > 0 ? (
                            <div className="space-y-3">
                                <WaveformChart series={waveformSamples}/>
                                <div className="text-xs text-gray-500">
                                    Channels: {waveformSamples.length} * Samples per channel: {waveformSamples[0].length ?? 0}
                                </div>
                            </div>
                        ) : (
                            <div className="text-sm text-gray-500">No waveform samples available</div>   
                        )}

                    </div>
                </div>
            )}

            {/* Chat Window */}
            <ChatWindow context={device ? { 
                page: 'device',
                device_id: device.device_id,
                device_name: device.device_name,
                status: device.status,
            }: undefined}/>
        </div>
    );
}
