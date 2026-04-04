import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { getFacilityData, getDeviceReadings, clearToken, fetchFacilitySummary, fetchFacilityInsights, fetchDeviceHealthScores } from '../api';
import ChatWindow from './ChatWindow.tsx';
import type { Device, ReadingsResponse } from '../utilities/DeviceData.ts';
import { formatReadingWithUnit, formatReading } from '../utilities/SparkUtils.ts'
import type { DeviceHealthScore } from '../utilities/DeviceData.tsx'
import HealthBadge from './HealthBadge';

interface FacilityData {
    uid: string;
    name: string;
    devices: Device[];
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

    useEffect(() => {
        async function loadFacility() {
            try {
                const data = await getFacilityData();
                setFacility(data);
            } catch (err) {
                setError('Failed to load facility data');
                console.error(err);
            } finally {
                setLoading(false);
            }
        }

        loadFacility();
    }, []);

    function handleLogout() {
        clearToken();
        navigate('/login');
    }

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
                        {facility?.name} • {facility?.devices?.length || 0} devices
                    </p>
                </div>
                
                {/* Cool  gear drawing did not delete maybe use another time */}
                {/* <div className="flex items-center gap-3">
                    <button 
                        onClick={() => navigate('/settings')}
                        type="button"
                        aria-label="Settings"
                        className="text-gray-400 hover:text-white transition-colors"
                    >
                            <svg
                                viewBox="0 0 24 24"
                                className="h-5 w-5"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.6"
                                strokeLinecap="round"
                                aria-hidden="true"
                            >
                                <path d="M12 9.75a2.25 2.25 0 1 0 0 4.5 2.25 2.25 0 0 0 0-4.5Z" />
                                 <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06A2 2 0 1 1 7.04 3.4l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V2a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
                            </svg>
                    </button>                
                </div> */}
                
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

                {facility && facility.devices.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {facility.devices.map(device => {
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
                                        {/* Stats */}
                                        <div className="grid grid-cols-2 gap-4 mb-4">
                                            <div className="bg-gray-700 rounded-lg p-3">
                                                <p className="text-gray-400 text-xs mb-1">Anomalies</p>
                                                <p className="text-2xl font-bold text-orange-400">
                                                    {device.anomalies}
                                                </p>
                                            </div>
                                            <div className="bg-gray-700 rounded-lg p-3">
                                                <p className="text-gray-400 text-xs mb-1">PQ Events</p>
                                                <p className="text-2xl font-bold text-red-400">
                                                    {device.pq_events}
                                                </p>
                                            </div>
                                        </div>

                                        {/* Readings */}
                                        <div className="space-y-2 text-sm">
                                            <div className="flex justify-between">
                                                <span className="text-gray-400">Voltage AN:</span>
                                                <span className="text-gray-200">
                                                    {formatReadingWithUnit(device.latest.voltage_a, 'V')}
                                                </span>
                                            </div>
                                            <div className="flex justify-between">
                                                <span className="text-gray-400">Current A:</span>
                                                <span className="text-gray-200">
                                                    {formatReadingWithUnit(device.latest.current_a, 'A')}
                                                </span>
                                            </div>
                                            <div className="flex justify-between">
                                                <span className="text-gray-400">Frequency:</span>
                                                <span className="text-gray-200">
                                                    {formatReadingWithUnit(device.latest.frequency, 'Hz')}
                                                </span>
                                            </div>

                                            <div className="flex justify-between">
                                                <span className="text-gray-400">Power:</span>
                                                <span className="text-gray-200">
                                                    {formatReadingWithUnit(device.latest.watts_total, 'W')}
                                                </span>
                                            </div> 

                                            <div className="flex justify-between">
                                                <span className="text-gray-400">Energy:</span>
                                                <span className="text-gray-200">
                                                    {formatReadingWithUnit(device.latest.energy_wh_q14, 'Wh')}
                                                </span>
                                            </div>  

                                            <div className="flex justify-between">
                                                <span className="text-gray-400">Interval Energy:</span>
                                                <span className="text-gray-200">
                                                    {formatReadingWithUnit(device.latest.energy_interval_wh_q14, 'Wh')}
                                                </span>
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
                                                <SparkRow
                                                    label="Voltage AN"
                                                    unit="V"
                                                    value={device.latest.voltage_a}
                                                    values={deviceSpark?.voltage || []}
                                                    strokeClass="text-blue-300"
                                                />
                                                <SparkRow
                                                    label="Current A"
                                                    unit="A"
                                                    value={device.latest.current_a}
                                                    values={deviceSpark?.current || []}
                                                    strokeClass="text-emerald-300"
                                                />
                                                <SparkRow
                                                    label="Frequency"
                                                    unit="Hz"
                                                    value={device.latest.frequency}
                                                    values={deviceSpark?.frequency || []}
                                                    strokeClass="text-amber-300"
                                                />

                                                <SparkRow
                                                    label="Power"
                                                    unit="W"
                                                    value={device.latest.watts_total}
                                                    values={deviceSpark?.watts || []}
                                                    strokeClass="text-red-300"
                                                />  

                                                <SparkRow
                                                    label="Energy"
                                                    unit="Wh"
                                                    value={device.latest.energy_wh_q14}
                                                    values={deviceSpark?.energy || []}
                                                    strokeClass="text-purple-300"
                                                />   

                                                <SparkRow
                                                    label="Energy in Interval"
                                                    unit="Wh"
                                                    value={device.latest.energy_interval_wh_q14}
                                                    values={deviceSpark?.energy_interval || []}
                                                    strokeClass="text-orange-300"
                                                />                                                                                                                                                
                                            </>
                                        )}
                                    </div>
                                )}

                                {/* Last Seen */}
                                <div className="mt-4 pt-4 border-t border-gray-700">
                                    <p className="text-gray-500 text-xs">
                                        Last seen: {new Date(device.last_seen).toLocaleString()}
                                    </p>
                                </div>
                            </div>
                        );
                    })}
                    </div>
                ) : (
                    <div className="text-center text-gray-500">
                        <p>No devices available</p>
                    </div>
                )}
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
