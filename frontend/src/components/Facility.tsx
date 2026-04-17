import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { getFacilityData, getDeviceReadings, fetchFacilitySummary, fetchFacilityInsights, fetchDeviceHealthScores, updateMainFacility, updateFacilityRatePerKwh } from '../api';
import ChatWindow from './ChatWindow.tsx';
import type { Device, ReadingsResponse } from '../utilities/DeviceData.ts';
import { formatReadingWithUnit, formatReading } from '../utilities/SparkUtils.ts'
import type { DeviceHealthScore } from '../utilities/DeviceData.tsx'
import HealthBadge from './HealthBadge';
import { MapWidget } from './widgets/WidgetComponents.tsx';
import { toLocalDateTimeString } from '../utilities/range_utils.ts';

interface FacilityGroup {
    facility_id: string;
    name: string;
    ratePerKwh: number;
    devices: Device[];
}

interface FacilityData {
    uid: string;
    name: string;
    main_facility_id?: string | null;
    facilities: FacilityGroup[];
    unassigned_devices: Device[];
    coordinates?: { lat: number; lng: number };

    devices: Device[]; // flat list used by chat context
}

type CardView = 'stats' | 'sparks';

type SparkSeries = {
    voltage: number[];
    current: number[];
    frequency: number[];
    watts: number[];
    energy: number[];
    energy_interval: number[];
};

function Sparkline({ values, strokeClass }: { values: number[]; strokeClass: string }) {
    const cleaned = values.filter(value => Number.isFinite(value));
    const trimmed = cleaned.slice(-24);

    if (trimmed.length < 2) {
        return (
            <div className="h-10 flex items-center justify-center text-[10px] text-gray-500 bg-gray-800/60 rounded">
                No data
            </div>
        );
    }

    const width = 120;
    const height = 32;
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
            <span className="text-gray-400 text-xs w-20">{label}</span>
            <div className="flex-1">
                <Sparkline values={values} strokeClass={strokeClass} />
            </div>
            <span className="text-gray-200 text-xs w-16 text-right">{displayValue}</span>
        </div>
    );
}

export default function Facility() {
    const navigate = useNavigate();
    const [facility, setFacility] = useState<FacilityData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [cardViews, setCardViews] = useState<Record<string, CardView>>({});
    const [sparkData, setSparkData] = useState<Record<string, SparkSeries>>({});
    const [sparkLoading, setSparkLoading] = useState<Record<string, boolean>>({});
    const [sparkError, setSparkError] = useState<Record<string, string>>({});
    const [summary, setSummary] = useState<string | null>(null);
    const [summaryLoading, setSummaryLoading] = useState(false);
    const [insight, setInsight] = useState<string | null>(null);
    const [insightLoading, setInsightLoading] = useState(false);
    const [healthScores, setHealthScores] = useState<DeviceHealthScore[]>([]);
    const [healthLoading, setHealthLoading] = useState(false);
    const [selectedFacilityId, setSelectedFacilityId] = useState<string | null>(null);
    const [savingMainFacility, setSavingMainFacility] = useState(false);
    const [savingRate, setSavingRate] = useState(false);
    const [rateDraft, setRateDraft] = useState<number>(0.12);
    const [coordinates, setCoordinates] = useState(facility?.coordinates || { lat: 0, lng: 0 });   
    
    const defaultEnd = new Date();
    const defaultStart = new Date(defaultEnd.getTime() - 24 * 60 * 60 * 1000);
    const [rangeStart, setRangeStart] = useState<string>(toLocalDateTimeString(defaultStart));
    const [rangeEnd, setRangeEnd] = useState<string>(toLocalDateTimeString(defaultEnd));
    const [appliedRange, setAppliedRange] = useState<{ start: string; end: string }>({
        start: toLocalDateTimeString(defaultStart),
        end: toLocalDateTimeString(defaultEnd),
    });
    const [rangeError, setRangeError] = useState(''); 
    
    async function loadHealthScores() {
        setHealthLoading(true);
        try {
            const result = await fetchDeviceHealthScores();
            setHealthScores(result.scores);
        } catch {
            setHealthScores([]);
        } finally {
            setHealthLoading(false);
        }
    }
    async function loadInsights() {
        setInsightLoading(true);
        try {
            const result = await fetchFacilityInsights();
            setInsight(result.insight);
        } catch {
            setInsight('Unable to generate insights at this time.');
        } finally {
            setInsightLoading(false);
        }
    }

    async function loadSummary() {
        setSummaryLoading(true);
        try {
            const result = await fetchFacilitySummary();
            setSummary(result.summary);
        } catch {
            setSummary('Unable to generate summary at this time.')
        } finally {
            setSummaryLoading(false);
        }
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
        setSparkData({});
        setSparkError({});
        setSparkLoading({});

        Object.entries(cardViews).forEach(([deviceId, view]) => {
            if (view === 'sparks') {
                void ensureSparkData(deviceId);
            }
        });
    }

    function handlePresetRange(days: number) {
        const now = new Date();
        const start = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
        setRangeStart(toLocalDateTimeString(start));
        setRangeEnd(toLocalDateTimeString(now));
        setRangeError('');
    }

    useEffect(() => {
        async function loadFacility() {
            try {
                const data: FacilityData = await getFacilityData();
                setFacility(data);
                if (data.facilities.length > 0) {
                    const preferred = data.main_facility_id;
                    const hasPreferred = !!preferred && data.facilities.some(f => f.facility_id === preferred);
                    setSelectedFacilityId(hasPreferred ? preferred! : data.facilities[0].facility_id);
                }
            } catch (err) {
                setError('Failed to load facility data');
                console.error(err);
            } finally {
                setLoading(false);
            }
        }

        loadFacility();
    }, []);

    useEffect(() => {
        const f = facility?.facilities.find(x => x.facility_id === selectedFacilityId);
        if (f) setRateDraft(Number.isFinite(f.ratePerKwh) ? f.ratePerKwh : 0.12);
    }, [facility, selectedFacilityId]);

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

    async function ensureSparkData(deviceId: string) {
        if (sparkData[deviceId] || sparkLoading[deviceId]) return;

        setSparkLoading(prev => ({ ...prev, [deviceId]: true }));
        setSparkError(prev => ({ ...prev, [deviceId]: '' }));

        try {
            const [voltageRes, currentRes, frequencyRes, wattsRes, energyRes, intervalEnergyRes] = await Promise.all([
                getDeviceReadings(deviceId, 'readings.voltage.a', 24) as Promise<ReadingsResponse>,
                getDeviceReadings(deviceId, 'readings.current.a', 24) as Promise<ReadingsResponse>,
                getDeviceReadings(deviceId, 'readings.frequency', 24) as Promise<ReadingsResponse>,
                getDeviceReadings(deviceId, 'readings.watts.total', 24) as Promise<ReadingsResponse>,
                getDeviceReadings(deviceId, 'energy.wh.q14', 24) as Promise<ReadingsResponse>,
                getDeviceReadings(deviceId, 'energy.interval.wh.q14', 24) as Promise<ReadingsResponse>
            ]);

            const toValues = (response: ReadingsResponse) =>
                response.readings
                    .map(reading => reading.value)
                    .filter(value => Number.isFinite(value));

            setSparkData(prev => ({
                ...prev,
                [deviceId]: {
                    voltage: toValues(voltageRes),
                    current: toValues(currentRes),
                    frequency: toValues(frequencyRes),
                    watts: toValues(wattsRes),
                    energy: toValues(energyRes),
                    energy_interval: toValues(intervalEnergyRes)
                }
            }));
        } catch (err) {
            console.error(err);
            setSparkError(prev => ({ ...prev, [deviceId]: 'Failed to load trends' }));
        } finally {
            setSparkLoading(prev => ({ ...prev, [deviceId]: false }));
        }
    }

    function handleCardViewChange(deviceId: string, view: CardView) {
        setCardViews(prev => ({ ...prev, [deviceId]: view }));
        if (view === 'sparks') {
            void ensureSparkData(deviceId);
        }
    }

    async function handleMakeMainFacility() {
        if (!selectedFacilityId || !facility) return;

        setSavingMainFacility(true);
        try {
            await updateMainFacility(selectedFacilityId);
            setFacility(prev => prev ? { ...prev, main_facility_id: selectedFacilityId } : prev);
        } catch (err) {
            console.error(err);
            setError('Failed to update main facility');
        } finally {
            setSavingMainFacility(false);
        }
    }

    function renderDeviceCard(device: Device) {
        const cardView = cardViews[device.device_id] ?? 'stats';
        const deviceSpark = sparkData[device.device_id];
        const isSparkLoading = !!sparkLoading[device.device_id];
        const sparkErrorMessage = sparkError[device.device_id];

        return (
            <div
                key={device.device_id}
                onClick={() => navigate(`/device/${device.device_id}`)}
                className="bg-gray-800 border border-gray-700 rounded-lg p-6 cursor-pointer hover:border-blue-500 transition-colors"
            >
                {/* Device Header */}
                <div className="flex items-center justify-between mb-2">
                    <h3 className="text-lg font-semibold text-white">
                        {device.device_name}
                    </h3>
                    <span className={`px-3 py-1 rounded-full text-xs font-medium ${getStatusColor(device.status)}`}>
                        {device.status}
                    </span>
                </div>

                <div className="flex items-center justify-end mb-4">
                    <div className="inline-flex rounded-lg bg-gray-700/60 p-1">
                        <button
                            onClick={event => {
                                event.stopPropagation();
                                handleCardViewChange(device.device_id, 'stats');
                            }}
                            className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                                cardView === 'stats'
                                    ? 'bg-gray-200 text-gray-900'
                                    : 'text-gray-300 hover:text-white'
                            }`}
                            aria-pressed={cardView === 'stats'}
                        >
                            Stats
                        </button>
                        <button
                            onClick={event => {
                                event.stopPropagation();
                                handleCardViewChange(device.device_id, 'sparks');
                            }}
                            className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                                cardView === 'sparks'
                                    ? 'bg-gray-200 text-gray-900'
                                    : 'text-gray-300 hover:text-white'
                            }`}
                            aria-pressed={cardView === 'sparks'}
                        >
                            Trends
                        </button>
                    </div>
                </div>

                {cardView === 'stats' ? (
                    <>
                        <div className="grid grid-cols-2 gap-4 mb-4">
                            <div className="bg-gray-700 rounded-lg p-3">
                                <p className="text-gray-400 text-xs mb-1">Anomalies</p>
                                <p className="text-2xl font-bold text-orange-400">{device.anomalies}</p>
                            </div>
                            <div className="bg-gray-700 rounded-lg p-3">
                                <p className="text-gray-400 text-xs mb-1">PQ Events</p>
                                <p className="text-2xl font-bold text-red-400">{device.pq_events}</p>
                            </div>
                        </div>
                        <div className="space-y-2 text-sm">
                            <div className="flex justify-between">
                                <span className="text-gray-400">Voltage AN:</span>
                                <span className="text-gray-200">{formatReadingWithUnit(device.latest.voltage_a, 'V')}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-400">Current A:</span>
                                <span className="text-gray-200">{formatReadingWithUnit(device.latest.current_a, 'A')}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-400">Frequency:</span>
                                <span className="text-gray-200">{formatReadingWithUnit(device.latest.frequency, 'Hz')}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-400">Power:</span>
                                <span className="text-gray-200">{formatReadingWithUnit(device.latest.watts_total, 'W')}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-400">Energy:</span>
                                <span className="text-gray-200">{formatReadingWithUnit(device.latest.energy_wh_q14, 'Wh')}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-400">Interval Energy:</span>
                                <span className="text-gray-200">{formatReadingWithUnit(device.latest.energy_interval_wh_q14, 'Wh')}</span>
                            </div>
                        </div>
                    </>
                ) : (
                    <div className="space-y-3">
                        {isSparkLoading ? (
                            <div className="text-xs text-gray-500">Loading trends...</div>
                        ) : sparkErrorMessage ? (
                            <div className="text-xs text-red-300">{sparkErrorMessage}</div>
                        ) : (
                            <>
                                <SparkRow label="Voltage AN" unit="V" value={device.latest.voltage_a} values={deviceSpark?.voltage || []} strokeClass="text-blue-300" />
                                <SparkRow label="Current A" unit="A" value={device.latest.current_a} values={deviceSpark?.current || []} strokeClass="text-emerald-300" />
                                <SparkRow label="Frequency" unit="Hz" value={device.latest.frequency} values={deviceSpark?.frequency || []} strokeClass="text-amber-300" />
                                <SparkRow label="Power" unit="W" value={device.latest.watts_total} values={deviceSpark?.watts || []} strokeClass="text-red-300" />
                                <SparkRow label="Energy" unit="Wh" value={device.latest.energy_wh_q14} values={deviceSpark?.energy || []} strokeClass="text-purple-300" />
                                <SparkRow label="Energy in Interval" unit="Wh" value={device.latest.energy_interval_wh_q14} values={deviceSpark?.energy_interval || []} strokeClass="text-orange-300" />
                            </>
                        )}
                    </div>
                )}

                <div className="mt-4 pt-4 border-t border-gray-700">
                    <p className="text-gray-500 text-xs">
                        Last seen: {new Date(device.last_seen).toLocaleString()}
                    </p>
                </div>
            </div>
        );
    }

    const selectedFacility = facility?.facilities.find(f => f.facility_id === selectedFacilityId) ?? null;

    if (loading) {
        return (
            <div className="min-h-screen bg-gray-900 flex items-center justify-center">
                <p className="text-gray-400">Loading...</p>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gray-900 flex flex-col">
            {/* Header */}
            <div className="bg-gray-800 border-b border-gray-700 px-6 py-4 flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-bold text-white">Facility Dashboard</h1>
                    <p className="text-gray-400 text-sm">
                        {selectedFacility?.name ?? facility?.name} &bull; {selectedFacility?.devices.length ?? 0} devices
                    </p>
                </div>
                {facility && facility.facilities.length > 0 && (
                    <div className="flex items-center gap-2">
                        <label htmlFor="facility-switcher" className="text-gray-400 text-sm">Facility:</label>
                        <select
                            id="facility-switcher"
                            value={selectedFacilityId || ''}
                            onChange={e => setSelectedFacilityId(e.target.value)}
                            className="bg-gray-700 text-white rounded px-3 py-1 text-sm border border-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-400"
                        >
                            {facility.facilities.map(f => (
                                <option key={f.facility_id} value={f.facility_id}>{f.name}</option>
                            ))}
                        </select>
                        {selectedFacilityId && facility.main_facility_id === selectedFacilityId ? (
                            <span className="text-xs text-emerald-300 bg-emerald-900/40 border border-emerald-700 px-2 py-1 rounded">
                                Main facility
                            </span>
                        ) : (
                            <button
                                onClick={handleMakeMainFacility}
                                disabled={!selectedFacilityId || savingMainFacility}
                                className="text-xs bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white px-3 py-1 rounded transition-colors"
                            >
                                {savingMainFacility ? 'Saving...' : 'Make this my main facility'}
                            </button>
                        )}

                        <div className="hidden lg:flex items-center gap-2 ml-2">
                            <span className="text-gray-400 text-sm">Rate:</span>
                            <span className="text-gray-400 text-sm">$</span>
                            <input
                                type="number"
                                min={0.01}
                                max={10}
                                step={0.01}
                                value={rateDraft}
                                onChange={(e) => setRateDraft(parseFloat(e.target.value))}
                                className="bg-gray-700 text-white rounded px-3 py-1 text-sm w-24 border border-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-400"
                            />
                            <span className="text-gray-500 text-xs">/kWh</span>
                            <button
                                onClick={async () => {
                                    if (!selectedFacilityId) return;
                                    setSavingRate(true);
                                    setError('');
                                    try {
                                        await updateFacilityRatePerKwh(selectedFacilityId, rateDraft);
                                        setFacility(prev => prev ? ({
                                            ...prev,
                                            facilities: prev.facilities.map(f => f.facility_id === selectedFacilityId ? { ...f, ratePerKwh: rateDraft } : f)
                                        }) : prev);
                                    } catch (err) {
                                        console.error(err);
                                        setError('Failed to update facility rate');
                                    } finally {
                                        setSavingRate(false);
                                    }
                                }}
                                disabled={!selectedFacilityId || savingRate}
                                className="text-xs bg-gray-700 hover:bg-gray-600 disabled:opacity-60 text-white px-3 py-1 rounded transition-colors border border-gray-600"
                            >
                                {savingRate ? 'Saving...' : 'Save rate'}
                            </button>
                        </div>
                    </div>
                )}
            </div>                            
            
            {/* Content */}
            <div className="bg-gray-800 rounded-xl p-5 mb-6">
                {/* Facility Summary */}
                <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                    <span className="text-lg">⚡</span>
                    <h2 className="text-sm font-semibold text-white">AI Facility Summary</h2>
                    <span className="text-xs text-gray-500 bg-gray-700 px-2 py-0.5 rounded-full">AI</span>
                    </div>
                    <button
                    onClick={loadSummary}
                    disabled={summaryLoading}
                    className="text-xs text-indigo-400 hover:text-indigo-300 disabled:opacity-50 transition-colors flex items-center gap-1"
                    >
                    {summaryLoading ? 'Generating...' : summary ? '↻ Refresh' : 'Generate Summary'}
                    </button>
                </div>

                {summaryLoading && (
                    <div className="space-y-2 animate-pulse">
                    <div className="h-3 bg-gray-700 rounded w-full" />
                    <div className="h-3 bg-gray-700 rounded w-4/5" />
                    <div className="h-3 bg-gray-700 rounded w-3/5" />
                    </div>
                )}

                {!summaryLoading && summary && (
                    <p className="text-gray-300 text-sm leading-relaxed">{summary}</p>
                )}

                {!summaryLoading && !summary && (
                    <p className="text-gray-500 text-sm">Click "Generate Summary" to get an AI overview of your facility.</p>
                )}
            </div>       

            <div className="bg-gray-800 rounded-xl p-5 mb-6">
            <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                <span className="text-lg">🔮</span>
                <h2 className="text-sm font-semibold text-white">Predictive Insights</h2>
                <span className="text-xs text-gray-500 bg-gray-700 px-2 py-0.5 rounded-full">AI</span>
                </div>
                <button
                onClick={loadInsights}
                disabled={insightLoading}
                className="text-xs text-indigo-400 hover:text-indigo-300 disabled:opacity-50 transition-colors"
                >
                {insightLoading ? 'Analysing...' : insight ? '↻ Refresh' : 'Generate Insights'}
                </button>
            </div>

            {insightLoading && (
                <div className="space-y-2 animate-pulse">
                <div className="h-3 bg-gray-700 rounded w-full" />
                <div className="h-3 bg-gray-700 rounded w-4/5" />
                <div className="h-3 bg-gray-700 rounded w-3/5" />
                </div>
            )}

            {!insightLoading && insight && (
                <p className="text-gray-300 text-sm leading-relaxed">{insight}</p>
            )}

            {!insightLoading && !insight && (
                <p className="text-gray-500 text-sm">Click "Generate Insights" to get a predictive analysis of your facility.</p>
            )}
            </div>

            <div className="bg-gray-800 rounded-xl p-5 mb-6">
            <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                <span className="text-lg">🏥</span>
                <h2 className="text-sm font-semibold text-white">Device Health Scores</h2>
                <span className="text-xs text-gray-500 bg-gray-700 px-2 py-0.5 rounded-full">AI</span>
                </div>
                <button
                onClick={loadHealthScores}
                disabled={healthLoading}
                className="text-xs text-indigo-400 hover:text-indigo-300 disabled:opacity-50 transition-colors"
                >
                {healthLoading ? 'Analysing...' : healthScores.length > 0 ? '↻ Refresh' : 'Generate Scores'}
                </button>
            </div>

            {healthLoading && (
                <div className="space-y-2 animate-pulse">
                <div className="h-3 bg-gray-700 rounded w-full" />
                <div className="h-3 bg-gray-700 rounded w-4/5" />
                </div>
            )}

            {!healthLoading && healthScores.length > 0 && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {healthScores.map((d) => (
                    <div key={d.device} className="bg-gray-700/50 rounded-lg p-3 flex flex-col gap-2">
                    <span className="text-xs text-gray-300 font-medium truncate">{d.device}</span>
                    <HealthBadge score={d.score} reason={d.reason} />
                    <span className="text-xs text-gray-500 leading-snug">{d.reason}</span>
                    </div>
                ))}
                </div>
            )}

            {!healthLoading && healthScores.length === 0 && (
                <p className="text-gray-500 text-sm">Click "Generate Scores" to analyse device health.</p>
            )}
            </div>            
                            
            <div className="flex-1 overflow-y-auto px-6 py-8">
                {error && (
                    <div className="bg-red-900 border border-red-700 rounded-lg p-4 text-red-100 mb-4">
                        {error}
                    </div>
                )}

                {selectedFacility ? (
                    <div className="mb-10">
                        <h2 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
                            <span>🏭</span> {selectedFacility.name}
                            <span className="text-xs text-gray-400 font-normal">({selectedFacility.devices.length} devices)</span>
                        </h2>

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
                                                    
                        {selectedFacility.devices.length > 0 ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                                {selectedFacility.devices.map(device => renderDeviceCard(device))}
                            </div>
                        ) : (
                            <p className="text-gray-500 text-sm">No devices assigned to this facility.</p>
                        )}
                    </div>
                ) : (
                    <div className="text-center text-gray-500">
                        <p>No facilities available</p>
                    </div>
                )}

            <MapWidget config={{ location: coordinates }} onConfigChange={cfg => setCoordinates(cfg.location)} />               
            </div>

            {/* Chat Window */}
            <ChatWindow context={facility ? {
                page: 'facility',
                name: facility.name,
                devices: facility.devices.map(d => ({
                    device_id: d.device_id,
                    status: d.status,
                }))
            } : undefined}/>
        </div>
    );
}
