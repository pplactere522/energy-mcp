import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../AuthContext';
import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet';
import { useChat } from '../../hooks/useChat';
import { useA2AChat } from '../../hooks/useA2AChat';
import { fetchFacilitySummary, getDeviceReadings, getDeviceReadingsByRange, getFacilityData, fetchFacilitySummaryById, fetchSummaryRecent } from '../../api';
import type { Device, ReadingsResponse } from '../../utilities/DeviceData';
import { formatReadingWithUnit, formatReading } from '../../utilities/SparkUtils';
import ChatMessages from '../ChatMessages';
import type { SummaryRecentCounts } from '../../utilities/apiUtils';
import {
    LineChart, Line, XAxis, YAxis, CartesianGrid,
    Tooltip, Legend, ResponsiveContainer,
} from 'recharts';
import { CHART_FIELDS, CHART_LINE_COLORS } from '../../utilities/chartUtils';
// ─────────────────────────────────────────────
// WelcomeWidget
// ─────────────────────────────────────────────
export function WelcomeWidget() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const [summary, setSummary] = useState<SummaryRecentCounts | null>(null);
    const [sinceLabel, setSinceLabel] = useState<string>('');

    useEffect(() => {
        if (!user?.uid) return;

        const key = `lastVisitAt:${user.uid}`;
        const stored = localStorage.getItem(key);
        const since = stored ?? new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

        if (stored) {
            const d = new Date(stored);
            setSinceLabel(
                d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) +
                ' at ' +
                d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
            );
        } else {
            setSinceLabel('the last 24 hours');
        }

        fetchSummaryRecent(since)
            .then(res => setSummary(res.counts))
            .catch(() => setSummary(null));
    }, [user?.uid]);


    const summaryItems = summary
        ? [
            { label: 'PQ events', value: summary.pqEvents },
            { label: 'Waveforms', value: summary.waveforms },
            { label: 'Alerts created', value: summary.alerts },
            { label: 'Smart alerts', value: summary.smartAlerts },
            { label: 'Reports scheduled', value: summary.scheduledReports },
            { label: 'Admin actions', value: summary.adminActions },
          ].filter(i => i.value > 0)
        : [];

    return (
        <div className="flex flex-col gap-3 h-full justify-between">
            <div>
                <p className="text-2xl font-bold text-white">
                    Welcome back, {user?.username ?? 'User'} 👋
                </p>
                <p className="text-gray-400 text-sm mt-1">
                    Energy monitoring platform — ready to explore your data.
                </p>
            </div>

            {summary !== null && (
                <div className="text-xs text-gray-400">
                    <p className="font-medium text-gray-300 mb-1">Since your last visit on {sinceLabel}:</p>
                    {summaryItems.length > 0 ? (
                        <ul className="space-y-0.5">
                            {summaryItems.map(item => (
                                <li key={item.label} className="flex justify-between gap-4">
                                    <span>{item.label}</span>
                                    <span className="text-white font-semibold">{item.value}</span>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className="text-gray-500 italic">No new activity.</p>
                    )}
                </div>
            )}
            <div className="flex gap-2 flex-wrap">
                <button
                    onClick={() => navigate('/facility')}
                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 rounded text-xs font-medium transition-colors"
                >
                    View Facilities
                </button>
                <button
                    onClick={() => navigate('/health')}
                    className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-600 rounded text-xs font-medium transition-colors"
                >
                    Device Health
                </button>
            </div>
        </div>
    );
}

// ─────────────────────────────────────────────
// FacilitySummaryWidget
// ─────────────────────────────────────────────
interface FacilitySummaryConfig { facilityId?: string; }

export function FacilitySummaryWidget({
    config = {},
    editOpen = false,
    onConfigChange,
}: {
    config?: FacilitySummaryConfig;
    editOpen?: boolean;
    onConfigChange?: (cfg: Record<string, unknown>) => void;
}) {
    const [data, setData] = useState<{ summary: string; data: any } | null>(null);
    const [summaryLoading, setSummaryLoading] = useState(true);
    const [facilities, setFacilities] = useState<Array<{ facility_id: string; name: string; devices: any[] }>>([]);
    const [facilityData, setFacilityData] = useState<any>(null);
    const [facilityLoading, setFacilityLoading] = useState(false);
    const navigate = useNavigate();

    // Load global summary + facility list on mount
    useEffect(() => {
        fetchFacilitySummary()
            .then(setData)
            .catch(() => setData(null))
            .finally(() => setSummaryLoading(false));
        getFacilityData()
            .then(d => setFacilities(d.facilities ?? []))
            .catch(() => {});
    }, []);

    // Load per-facility summary whenever selected facility changes
    useEffect(() => {
        if (!config.facilityId) {
            setFacilityData(null);
            return;
        }
        setFacilityLoading(true);
        fetchFacilitySummaryById(config.facilityId)
            .then(r => setFacilityData(r.data))
            .catch(() => setFacilityData(null))
            .finally(() => setFacilityLoading(false));
    }, [config.facilityId]);

    if (editOpen) {
        return (
            <div className="flex flex-col gap-1 h-full overflow-y-auto">
                <p className="text-xs text-gray-400 font-medium mb-1 flex-shrink-0">Show data for:</p>
                <label className="flex items-center gap-2 cursor-pointer py-1">
                    <input
                        type="radio"
                        name="fac-pick"
                        checked={!config.facilityId}
                        onChange={() => onConfigChange?.({ facilityId: undefined })}
                        className="accent-blue-500"
                    />
                    <span className="text-xs text-gray-200">All Facilities</span>
                </label>
                {facilities.map(f => (
                    <label key={f.facility_id} className="flex items-center gap-2 cursor-pointer py-1">
                        <input
                            type="radio"
                            name="fac-pick"
                            checked={config.facilityId === f.facility_id}
                            onChange={() => onConfigChange?.({ facilityId: f.facility_id })}
                            className="accent-blue-500"
                        />
                        <span className="text-xs text-gray-200">{f.name}</span>
                    </label>
                ))}
                {facilities.length === 0 && (
                    <p className="text-xs text-gray-500 animate-pulse">Loading facilities…</p>
                )}
            </div>
        );
    }

    // Facility-specific view
    if (config.facilityId) {
        if (facilityLoading) return <div className="text-gray-500 text-sm animate-pulse">Loading facility data…</div>;
        if (!facilityData) return <div className="text-red-400 text-sm">Failed to load facility data.</div>;

        const fd = facilityData;
        const facStats = [
            { label: 'Devices',           value: fd.deviceCount },
            { label: 'Voltage Anomalies', value: fd.totalVoltageAnomalies },
            { label: 'PF Anomalies',      value: fd.totalPfAnomalies },
            { label: 'PQ Events',         value: fd.totalPqEvents },
        ];

        return (
            <div className="flex flex-col gap-3 h-full">
                <button
                    type="button"
                    onClick={() => navigate('/facility')}
                    className="text-left text-xs text-gray-400 truncate font-medium flex-shrink-0 hover:text-blue-300 transition-colors"
                    title="Open facility dashboard"
                >
                    {fd.facilityName}
                </button>
                <div className="grid grid-cols-2 gap-2">
                    {facStats.map(s => (
                        <div key={s.label} className="bg-gray-700 rounded-lg p-2 text-center">
                            <p className="text-xl font-bold text-white">{s.value}</p>
                            <p className="text-xs text-gray-400">{s.label}</p>
                        </div>
                    ))}
                </div>
                {fd.worstVoltageDevice && fd.worstVoltageDevice !== 'N/A' && (
                    <p className="text-xs text-gray-400 mt-auto">
                        Worst voltage: <span className="text-yellow-400">{fd.worstVoltageDevice}</span>
                    </p>
                )}
            </div>
        );
    }

    if (summaryLoading) return <div className="text-gray-500 text-sm animate-pulse">Loading summary…</div>;
    if (!data) return <div className="text-red-400 text-sm">Failed to load summary.</div>;

    const d = data.data;
    const stats = [
        { label: 'Devices',          value: d?.deviceCount ?? '—' },
        { label: 'Voltage Anomalies',value: d?.totalVoltageAnomalies ?? '—' },
        { label: 'PF Anomalies',     value: d?.totalPfAnomalies ?? '—' },
        { label: 'PQ Events',        value: d?.totalPqEvents ?? '—' },
    ];

    return (
        <div className="flex flex-col gap-3 h-full">
            <div className="grid grid-cols-2 gap-2">
                {stats.map(s => (
                    <div key={s.label} className="bg-gray-700 rounded-lg p-2 text-center">
                        <p className="text-xl font-bold text-white">{s.value}</p>
                        <p className="text-xs text-gray-400">{s.label}</p>
                    </div>
                ))}
            </div>
            {d?.worstVoltageDevice && (
                <p className="text-xs text-gray-400 mt-auto">
                    Worst voltage device: <span className="text-yellow-400">{d.worstVoltageDevice}</span>
                </p>
            )}
        </div>
    );
}

// ─────────────────────────────────────────────
// DeviceWidget
// ─────────────────────────────────────────────
interface DeviceWidgetConfig { deviceId?: string; }

type CardView = 'stats' | 'sparks';
type SparkSeries = {
    voltage: number[];
    current: number[];
    frequency: number[];
    watts: number[];
    energy: number[];
    energy_interval: number[];
};

function getStatusColor(status: string): string {
    switch ((status ?? '').toLowerCase()) {
        case 'online':
            return 'bg-green-900 text-green-100';
        case 'offline':
            return 'bg-red-900 text-red-100';
        case 'unknown':
        default:
            return 'bg-gray-700 text-gray-100';
    }
}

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
    fractionDigits = 1,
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

export function DeviceWidget({
    config = {},
    editOpen = false,
    onConfigChange,
}: {
    config?: DeviceWidgetConfig;
    editOpen?: boolean;
    onConfigChange?: (cfg: Record<string, unknown>) => void;
}) {
    const navigate = useNavigate();
    const [facilitiesData, setFacilitiesData] = useState<any>(null);
    const [loadingFacilities, setLoadingFacilities] = useState(true);
    const [facilityLoadError, setFacilityLoadError] = useState('');

    const [cardView, setCardView] = useState<CardView>('stats');
    const [sparkData, setSparkData] = useState<SparkSeries | null>(null);
    const [sparkLoading, setSparkLoading] = useState(false);
    const [sparkError, setSparkError] = useState('');

    useEffect(() => {
        setLoadingFacilities(true);
        setFacilityLoadError('');
        getFacilityData()
            .then(d => setFacilitiesData(d))
            .catch(() => setFacilityLoadError('Failed to load facilities/devices.'))
            .finally(() => setLoadingFacilities(false));
    }, []);

    const deviceOptions = useMemo(() => {
        const facilities = facilitiesData?.facilities ?? [];
        const unassigned = facilitiesData?.unassigned_devices ?? [];

        const groups: Array<{ group: string; items: Array<{ device_id: string; device_name: string }> }> = [];
        for (const f of facilities) {
            const items = (f.devices ?? []).map((d: any) => ({ device_id: d.device_id, device_name: d.device_name }));
            if (items.length) groups.push({ group: f.name ?? 'Facility', items });
        }
        if (unassigned.length) {
            groups.push({
                group: 'Unassigned',
                items: unassigned.map((d: any) => ({ device_id: d.device_id, device_name: d.device_name })),
            });
        }
        return groups;
    }, [facilitiesData]);

    const selectedDevice: Device | null = useMemo(() => {
        if (!config.deviceId || !facilitiesData) return null;
        const facilities = facilitiesData?.facilities ?? [];
        const unassigned = facilitiesData?.unassigned_devices ?? [];
        for (const f of facilities) {
            const found = (f.devices ?? []).find((d: any) => d.device_id === config.deviceId);
            if (found) return found as Device;
        }
        const foundUnassigned = (unassigned ?? []).find((d: any) => d.device_id === config.deviceId);
        return (foundUnassigned as Device) ?? null;
    }, [config.deviceId, facilitiesData]);

    async function ensureSparkData(deviceId: string) {
        if (sparkData || sparkLoading) return;
        setSparkLoading(true);
        setSparkError('');
        try {
            const [voltageRes, currentRes, frequencyRes, wattsRes, energyRes, intervalEnergyRes] = await Promise.all([
                getDeviceReadings(deviceId, 'readings.voltage.a', 24) as Promise<ReadingsResponse>,
                getDeviceReadings(deviceId, 'readings.current.a', 24) as Promise<ReadingsResponse>,
                getDeviceReadings(deviceId, 'readings.frequency', 24) as Promise<ReadingsResponse>,
                getDeviceReadings(deviceId, 'readings.watts.total', 24) as Promise<ReadingsResponse>,
                getDeviceReadings(deviceId, 'energy.wh.q14', 24) as Promise<ReadingsResponse>,
                getDeviceReadings(deviceId, 'energy.interval.wh.q14', 24) as Promise<ReadingsResponse>,
            ]);

            const toValues = (response: ReadingsResponse) =>
                response.readings.map(reading => reading.value).filter(value => Number.isFinite(value));

            setSparkData({
                voltage: toValues(voltageRes),
                current: toValues(currentRes),
                frequency: toValues(frequencyRes),
                watts: toValues(wattsRes),
                energy: toValues(energyRes),
                energy_interval: toValues(intervalEnergyRes),
            });
        } catch {
            setSparkError('Failed to load trends');
        } finally {
            setSparkLoading(false);
        }
    }

    useEffect(() => {
        // Reset trends state when switching devices
        setCardView('stats');
        setSparkData(null);
        setSparkLoading(false);
        setSparkError('');
    }, [config.deviceId]);

    if (loadingFacilities) return <div className="text-gray-500 text-sm animate-pulse">Loading devices…</div>;
    if (facilityLoadError) return <div className="text-red-400 text-sm">{facilityLoadError}</div>;

    if (editOpen) {
        return (
            <div className="flex flex-col gap-2 h-full overflow-y-auto">
                <p className="text-xs text-gray-400 font-medium flex-shrink-0">Select a device:</p>
                <select
                    value={config.deviceId ?? ''}
                    onChange={(e) => onConfigChange?.({ ...config, deviceId: e.target.value || undefined })}
                    className="bg-gray-700 text-white text-xs rounded px-2 py-2 w-full focus:outline-none focus:ring-1 focus:ring-blue-500 border border-gray-600"
                >
                    <option value="">— Choose a device —</option>
                    {deviceOptions.map(group => (
                        <optgroup key={group.group} label={group.group}>
                            {group.items.map(d => (
                                <option key={d.device_id} value={d.device_id}>
                                    {d.device_name}
                                </option>
                            ))}
                        </optgroup>
                    ))}
                </select>
                <p className="text-[11px] text-gray-500">
                    Tip: you can add multiple Device widgets to watch multiple devices.
                </p>
            </div>
        );
    }

    if (!config.deviceId) {
        return <div className="text-gray-400 text-sm">No device selected. Use ⚙ to choose one.</div>;
    }

    if (!selectedDevice) {
        return <div className="text-gray-400 text-sm">Device not found. Use ⚙ to reselect.</div>;
    }

    return (
        <div className="h-full overflow-y-auto pr-1">
            <div className="bg-gray-800 border border-gray-700 rounded-lg p-4">
                <div className="flex items-center justify-between mb-2 gap-2">
                    <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); navigate(`/device/${encodeURIComponent(selectedDevice.device_id)}`); }}
                        className="text-left text-base font-semibold text-white truncate hover:text-blue-300 transition-colors"
                        title="Open device page"
                    >
                        {selectedDevice.device_name}
                    </button>
                    <span className={`px-3 py-1 rounded-full text-xs font-medium flex-shrink-0 ${getStatusColor(selectedDevice.status)}`}>
                        {selectedDevice.status}
                    </span>
                </div>

                <div className="flex items-center justify-end mb-4">
                    <div className="inline-flex rounded-lg bg-gray-700/60 p-1">
                        <button
                            type="button"
                            onClick={() => setCardView('stats')}
                            className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                                cardView === 'stats' ? 'bg-gray-200 text-gray-900' : 'text-gray-300 hover:text-white'
                            }`}
                            aria-pressed={cardView === 'stats'}
                        >
                            Stats
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setCardView('sparks');
                                void ensureSparkData(selectedDevice.device_id);
                            }}
                            className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                                cardView === 'sparks' ? 'bg-gray-200 text-gray-900' : 'text-gray-300 hover:text-white'
                            }`}
                            aria-pressed={cardView === 'sparks'}
                        >
                            Trends
                        </button>
                    </div>
                </div>

                {cardView === 'stats' ? (
                    <>
                        <div className="grid grid-cols-2 gap-3 mb-4">
                            <div className="bg-gray-700 rounded-lg p-3 text-center">
                                <p className="text-gray-400 text-xs mb-1">Anomalies</p>
                                <p className="text-2xl font-bold text-orange-400">{selectedDevice.anomalies}</p>
                            </div>
                            <div className="bg-gray-700 rounded-lg p-3 text-center">
                                <p className="text-gray-400 text-xs mb-1">PQ Events</p>
                                <p className="text-2xl font-bold text-red-400">{selectedDevice.pq_events}</p>
                            </div>
                        </div>
                        <div className="space-y-2 text-sm">
                            <div className="flex justify-between">
                                <span className="text-gray-400">Voltage AN:</span>
                                <span className="text-gray-200">{formatReadingWithUnit(selectedDevice.latest.voltage_a, 'V')}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-400">Current A:</span>
                                <span className="text-gray-200">{formatReadingWithUnit(selectedDevice.latest.current_a, 'A')}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-400">Frequency:</span>
                                <span className="text-gray-200">{formatReadingWithUnit(selectedDevice.latest.frequency, 'Hz')}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-400">Power:</span>
                                <span className="text-gray-200">{formatReadingWithUnit(selectedDevice.latest.watts_total, 'W')}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-400">Energy:</span>
                                <span className="text-gray-200">{formatReadingWithUnit(selectedDevice.latest.energy_wh_q14, 'Wh')}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-400">Interval Energy:</span>
                                <span className="text-gray-200">{formatReadingWithUnit(selectedDevice.latest.energy_interval_wh_q14, 'Wh')}</span>
                            </div>
                        </div>
                    </>
                ) : (
                    <div className="space-y-3">
                        {sparkLoading ? (
                            <div className="text-xs text-gray-500">Loading trends...</div>
                        ) : sparkError ? (
                            <div className="text-xs text-red-300">{sparkError}</div>
                        ) : (
                            <>
                                <SparkRow label="Voltage AN" unit="V" value={selectedDevice.latest.voltage_a} values={sparkData?.voltage || []} strokeClass="text-blue-300" />
                                <SparkRow label="Current A" unit="A" value={selectedDevice.latest.current_a} values={sparkData?.current || []} strokeClass="text-emerald-300" />
                                <SparkRow label="Frequency" unit="Hz" value={selectedDevice.latest.frequency} values={sparkData?.frequency || []} strokeClass="text-amber-300" />
                                <SparkRow label="Power" unit="W" value={selectedDevice.latest.watts_total} values={sparkData?.watts || []} strokeClass="text-red-300" />
                                <SparkRow label="Energy" unit="Wh" value={selectedDevice.latest.energy_wh_q14} values={sparkData?.energy || []} strokeClass="text-purple-300" />
                                <SparkRow label="Energy in Interval" unit="Wh" value={selectedDevice.latest.energy_interval_wh_q14} values={sparkData?.energy_interval || []} strokeClass="text-orange-300" />
                            </>
                        )}
                    </div>
                )}

                <div className="mt-4 pt-4 border-t border-gray-700">
                    <p className="text-gray-500 text-xs">
                        Last seen: {new Date(selectedDevice.last_seen).toLocaleString()}
                    </p>
                </div>
            </div>
        </div>
    );
}

// ─────────────────────────────────────────────
// DeviceHealthWidget
// ─────────────────────────────────────────────
import { fetchDeviceHealthScores } from '../../api';
import type { DeviceHealthScore } from '../../utilities/DeviceData';

interface DeviceHealthConfig { hiddenDevices?: string[]; }

export function DeviceHealthWidget({
    config = {},
    editOpen = false,
    onConfigChange,
}: {
    config?: DeviceHealthConfig;
    editOpen?: boolean;
    onConfigChange?: (cfg: Record<string, unknown>) => void;
}) {
    const [scores, setScores] = useState<DeviceHealthScore[]>([]);
    const [loading, setLoading] = useState(true);
    const hiddenDevices: string[] = config.hiddenDevices ?? [];

    useEffect(() => {
        fetchDeviceHealthScores()
            .then(r => setScores(r.scores))
            .catch(() => setScores([]))
            .finally(() => setLoading(false));
    }, []);

    if (loading) return <div className="text-gray-500 text-sm animate-pulse">Loading health data…</div>;
    if (!scores.length) return <div className="text-gray-400 text-sm">No devices found.</div>;

    if (editOpen) {
        return (
            <div className="flex flex-col gap-0.5 overflow-y-auto h-full pr-1">
                <p className="text-xs text-gray-400 font-medium mb-1 flex-shrink-0">Show / hide devices:</p>
                {scores.map(s => {
                    const isHidden = hiddenDevices.includes(s.device);
                    return (
                        <label key={s.device} className="flex items-center gap-2 cursor-pointer py-0.5">
                            <input
                                type="checkbox"
                                checked={!isHidden}
                                onChange={() => {
                                    const newHidden = isHidden
                                        ? hiddenDevices.filter(d => d !== s.device)
                                        : [...hiddenDevices, s.device];
                                    onConfigChange?.({ ...config, hiddenDevices: newHidden });
                                }}
                                className="accent-blue-500"
                            />
                            <span className="text-xs text-gray-200 flex-1 truncate">{s.device}</span>
                        </label>
                    );
                })}
            </div>
        );
    }

    const visibleScores = scores.filter(s => !hiddenDevices.includes(s.device));

    return (
        <div className="flex flex-col gap-1 overflow-y-auto h-full pr-1">
            {visibleScores.map(s => {
                const color = s.score >= 80 ? 'bg-emerald-500' : s.score >= 50 ? 'bg-yellow-400' : 'bg-red-500';
                return (
                    <div key={s.device} className="flex items-center gap-2">
                        <div className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${color}`} />
                        <span className="text-xs text-gray-300 flex-1 truncate">{s.device}</span>
                        <span className="text-xs text-gray-400 font-mono">{s.score}</span>
                    </div>
                );
            })}
            {visibleScores.length === 0 && (
                <p className="text-xs text-gray-500 italic">All devices hidden — use ⚙ to show some.</p>
            )}
        </div>
    );
}

// ─────────────────────────────────────────────
// QuickLinksWidget
// ─────────────────────────────────────────────
const DEFAULT_LINKS = [
    { label: 'Facility',     path: '/facility' },
    { label: 'Health',       path: '/health' },
    { label: 'Reports',      path: '/reports' },
    { label: 'Billing',      path: '/billing' },
    { label: 'Scheduler',    path: '/scheduler' },
    { label: 'Settings',     path: '/settings' },
];

interface QuickLinksConfig { hiddenLinks?: string[]; }

export function QuickLinksWidget({
    config = {},
    editOpen = false,
    onConfigChange,
}: {
    config?: QuickLinksConfig;
    editOpen?: boolean;
    onConfigChange?: (cfg: Record<string, unknown>) => void;
}) {
    const navigate = useNavigate();
    const hiddenLinks: string[] = config.hiddenLinks ?? [];
    const visibleLinks = DEFAULT_LINKS.filter(l => !hiddenLinks.includes(l.path));

    if (editOpen) {
        return (
            <div className="flex flex-col gap-0.5 h-full overflow-y-auto">
                <p className="text-xs text-gray-400 font-medium mb-1 flex-shrink-0">Select links to show:</p>
                {DEFAULT_LINKS.map(l => {
                    const isHidden = hiddenLinks.includes(l.path);
                    return (
                        <label key={l.path} className="flex items-center gap-2 cursor-pointer py-0.5">
                            <input
                                type="checkbox"
                                checked={!isHidden}
                                onChange={() => {
                                    const newHidden = isHidden
                                        ? hiddenLinks.filter(p => p !== l.path)
                                        : [...hiddenLinks, l.path];
                                    onConfigChange?.({ ...config, hiddenLinks: newHidden });
                                }}
                                className="accent-blue-500"
                            />
                            <span className="text-xs text-gray-200">{l.label}</span>
                        </label>
                    );
                })}
            </div>
        );
    }

    return (
        <div className="grid grid-cols-2 gap-2 h-full content-start">
            {visibleLinks.map(l => (
                <button
                    key={l.path}
                    onClick={() => navigate(l.path)}
                    className="px-2 py-2 bg-gray-700 hover:bg-gray-600 rounded text-xs font-medium text-gray-200 transition-colors text-left truncate"
                >
                    {l.label}
                </button>
            ))}
        </div>
    );
}

// ─────────────────────────────────────────────
// ClockWidget
// ─────────────────────────────────────────────
export function ClockWidget() {
    const [now, setNow] = useState(new Date());

    useEffect(() => {
        const t = setInterval(() => setNow(new Date()), 1000);
        return () => clearInterval(t);
    }, []);

    const time = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const date = now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

    return (
        <div className="flex flex-col items-center justify-center h-full">
            <p className="text-2xl font-mono font-bold text-white">{time}</p>
            <p className="text-xs text-gray-400 mt-1 text-center">{date}</p>
        </div>
    );
}

// ─────────────────────────────────────────────
// ChatWidget
// ─────────────────────────────────────────────
export function ChatWidget() {
    const { messages, input, setInput, loading, handleSend } = useChat();
    
    return (
        <div className="bg-gray-800 border border-gray-700 rounded-xl shadow-xl h-full flex flex-col overflow-hidden">
            <div className="bg-gray-700 border-b border-gray-600 px-4 py-3 flex items-center justify-between">
                <h3 className="text-white font-semibold text-sm">💬 Energy Assistant</h3>
                <span className="text-[11px] text-gray-300">{loading ? 'Thinking…' : 'Ready'}</span>
            </div>

            {/* Response / history area (shown ABOVE input) */}
            <div className="flex-1 min-h-0 overflow-y-auto">
                <ChatMessages messages={messages} loading={loading} compact={true} />
            </div>

            {/* Input */}
            <div className="bg-gray-700 border-t border-gray-600 px-3 py-3">
                <form onSubmit={handleSend} className="flex gap-2">
                    <input
                        type="text"
                        value={input}
                        onChange={e => setInput(e.target.value)}
                        disabled={loading}
                        placeholder="Ask..."
                        className="flex-1 bg-gray-600 text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
                    />
                    <button
                        type="submit"
                        disabled={loading || !input.trim()}
                        className="bg-blue-600 hover:bg-blue-700 disabled:bg-gray-600 text-white rounded-lg px-4 py-2 text-sm font-medium transition-colors"
                    >
                        {loading ? '...' : 'Send'}
                    </button>
                </form>
            </div>
        </div>
    );
}

// ─────────────────────────────────────────────
// ChatA2AWidget
// ─────────────────────────────────────────────
export function ChatA2AWidget() {
    const { messages, input, setInput, loading, handleSend, sendTemplate } = useA2AChat();

    return (
        <div className="bg-gray-800 border border-gray-700 rounded-xl shadow-xl h-full flex flex-col overflow-hidden">
            <div className="bg-indigo-900 border-b border-indigo-700 px-4 py-3 flex items-center justify-between">
                <h3 className="text-white font-semibold text-sm">🤖 A2A Energy Agents</h3>
                <span className="text-[11px] text-indigo-300">{loading ? 'Consulting agents…' : 'Ready'}</span>
            </div>

            {/* Messages */}
            <div className="flex-1 min-h-0 overflow-y-auto">
                <ChatMessages messages={messages} loading={loading} compact={true} />
            </div>
            {/* Input */}
            <div className="bg-gray-700 border-t border-gray-600 px-3 py-3">
                <form onSubmit={handleSend} className="flex gap-2">
                    <input
                        type="text"
                        value={input}
                        onChange={e => setInput(e.target.value)}
                        disabled={loading}
                        placeholder="Ask the agents…"
                        className="flex-1 bg-gray-600 text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
                    />
                    <button
                        type="submit"
                        disabled={loading || !input.trim()}
                        className="bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-600 text-white rounded-lg px-4 py-2 text-sm font-medium transition-colors"
                    >
                        {loading ? '...' : 'Send'}
                    </button>
                </form>
            </div>
        </div>
    );
}

// ─────────────────────────────────────────────
// ReadingsChartWidget
// ─────────────────────────────────────────────
interface ReadingsChartConfig {
    deviceIds?: string[];
    field?: string;
    fields?: string[];
}

function mergeChartSeries(
    data: Record<string, { timestamp: string; value: number }[]>,
    nameMap: Record<string, string>
): Record<string, string | number>[] {
    const allTimestamps = Array.from(
        new Set(Object.values(data).flatMap(rows => rows.map(r => r.timestamp)))
    ).sort();
    return allTimestamps.map(ts => {
        const point: Record<string, string | number> = { timestamp: ts.replace(' ', 'T') };
        for (const [deviceId, rows] of Object.entries(data)) {
            const name = nameMap[deviceId] ?? deviceId;
            const match = rows.find(r => r.timestamp === ts);
            if (match) point[name] = match.value;
        }
        return point;
    });
}

export function ReadingsChartWidget({
    config = {},
    editOpen = false,
    onConfigChange,
}: {
    config?: ReadingsChartConfig;
    editOpen?: boolean;
    onConfigChange?: (cfg: Record<string, unknown>) => void;
}) {
    const [facilitiesData, setFacilitiesData] = useState<any>(null);
    const [loadingFacilities, setLoadingFacilities] = useState(true);

    const deviceIds: string[] = config.deviceIds ?? [];
    const fields: string[] = config.fields ?? (config.field ? [config.field] : ['readings.voltage.a']);

    const [chartData, setChartData] = useState<Record<string, string | number>[]>([]);
    const [nameMap, setNameMap] = useState<Record<string, string>>({});
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        getFacilityData()
            .then(d => setFacilitiesData(d))
            .catch(() => {})
            .finally(() => setLoadingFacilities(false));
    }, []);

    const allDevices = useMemo<{ device_id: string; device_name: string }[]>(() => {
        const facilities = facilitiesData?.facilities ?? [];
        const unassigned = facilitiesData?.unassigned_devices ?? [];
        const list: { device_id: string; device_name: string }[] = [];
        for (const f of facilities) {
            for (const d of (f.devices ?? [])) {
                list.push({ device_id: d.device_id, device_name: d.device_name });
            }
        }
        for (const d of unassigned) {
            list.push({ device_id: d.device_id, device_name: d.device_name });
        }
        return list;
    }, [facilitiesData]);

    // Fetch chart data whenever config changes (not while in edit mode)
    useEffect(() => {
        if (editOpen || deviceIds.length === 0) return;
        setLoading(true);
        setError(null);

        const start = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        const end = new Date().toISOString();

        Promise.all(deviceIds.map(async deviceId => {
            const result = await getDeviceReadingsByRange(deviceId, fields, start, end);
            const grouped: Record<string, { timestamp: string; value: number }[]> = {};
            result.readings.forEach(r => {
                const seriesKey = `${deviceId}:${r.field}`;
                if (!grouped[seriesKey]) grouped[seriesKey] = [];
                grouped[seriesKey].push({ timestamp: r.timestamp.replace(' ', 'T'), value: r.value });
            });
            return grouped;
        }))
            .then(deviceResponses => {
                const data: Record<string, { timestamp: string; value: number }[]> = {};
                const newNameMap: Record<string, string> = {};

                deviceResponses.forEach(seriesGroup => {
                    for (const [seriesKey, rows] of Object.entries(seriesGroup)) {
                        data[seriesKey] = rows;
                        const [deviceId, fieldName] = seriesKey.split(':');
                        const deviceName = allDevices.find(d => d.device_id === deviceId)?.device_name ?? deviceId;
                        const fieldLabel = CHART_FIELDS.find(f => f.value === fieldName)?.label ?? fieldName;
                        newNameMap[seriesKey] = `${deviceName} · ${fieldLabel}`;
                    }
                });

                setNameMap(newNameMap);
                setChartData(mergeChartSeries(data, newNameMap));
            })
            .catch(() => setError('Failed to load chart data'))
            .finally(() => setLoading(false));
    }, [editOpen, deviceIds.join(','), fields.join(','), allDevices]);

    function toggleDevice(id: string) {
        const next = deviceIds.includes(id)
            ? deviceIds.filter(d => d !== id)
            : [...deviceIds, id];
        onConfigChange?.({ ...config, deviceIds: next });
    }

    if (editOpen) {
        return (
            <div className="flex flex-col gap-3 h-full overflow-y-auto">
                {/* Reading selection */}
                <div>
                    <p className="text-xs text-gray-400 font-medium mb-1">Reading types:</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                        {CHART_FIELDS.map(f => (
                            <label key={f.value} className="flex items-center gap-2 cursor-pointer py-1">
                                <input
                                    type="checkbox"
                                    checked={fields.includes(f.value)}
                                    onChange={() => {
                                        const nextFields = fields.includes(f.value)
                                            ? fields.filter(value => value !== f.value)
                                            : [...fields, f.value];
                                        onConfigChange?.({ ...config, fields: nextFields, field: undefined });
                                    }}
                                    className="accent-indigo-500"
                                />
                                <span className="text-xs text-gray-200">{f.label}</span>
                            </label>
                        ))}
                    </div>
                </div>

                {/* Device multi-select */}
                <div className="flex-1 min-h-0 overflow-y-auto">
                    <p className="text-xs text-gray-400 font-medium mb-1">Devices:</p>
                    {loadingFacilities ? (
                        <p className="text-xs text-gray-500 animate-pulse">Loading devices…</p>
                    ) : allDevices.length === 0 ? (
                        <p className="text-xs text-gray-500">No devices available.</p>
                    ) : (
                        <div className="flex flex-col gap-0.5">
                            {allDevices.map(d => (
                                <label key={d.device_id} className="flex items-center gap-2 cursor-pointer py-0.5">
                                    <input
                                        type="checkbox"
                                        checked={deviceIds.includes(d.device_id)}
                                        onChange={() => toggleDevice(d.device_id)}
                                        className="accent-indigo-500"
                                    />
                                    <span className="text-xs text-gray-200 truncate">{d.device_name}</span>
                                </label>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        );
    }

    if (deviceIds.length === 0) {
        return <div className="text-gray-400 text-sm">No devices selected. Use ⚙ to configure.</div>;
    }

    if (loading) {
        return <div className="text-gray-500 text-sm animate-pulse">Loading chart…</div>;
    }

    if (error) {
        return <div className="text-red-400 text-sm">{error}</div>;
    }

    if (chartData.length === 0) {
        return <div className="text-gray-400 text-sm">No data available for the last 24h.</div>;
    }

    const deviceNames = Object.values(nameMap);
    const fieldLabel = fields.length === 1
        ? CHART_FIELDS.find(f => f.value === fields[0])?.label ?? fields[0]
        : `${fields.length} readings`;
    const rangeLabel = '24h';

    return (
        <div className="flex flex-col h-full gap-1">
            <p className="text-xs text-gray-400 flex-shrink-0">
                {fieldLabel} · last {rangeLabel}
            </p>
            <div className="flex-1 min-h-0">
                <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#374151" />
                        <XAxis
                            dataKey="timestamp"
                            tick={{ fontSize: 9, fill: '#9ca3af' }}
                            tickFormatter={v => {
                                const d = new Date(v as string);
                                return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
                            }}
                            interval="preserveStartEnd"
                        />
                        <YAxis tick={{ fontSize: 9, fill: '#9ca3af' }} width={45} />
                        <Tooltip
                            contentStyle={{ backgroundColor: '#1f2937', border: '1px solid #374151', borderRadius: '8px', fontSize: '11px' }}
                            labelFormatter={v => new Date(v as string).toLocaleString()}
                        />
                        <Legend wrapperStyle={{ fontSize: '10px', color: '#d1d5db' }} />
                        {deviceNames.map((name, i) => (
                            <Line
                                key={name}
                                type="monotone"
                                dataKey={name}
                                stroke={CHART_LINE_COLORS[i % CHART_LINE_COLORS.length]}
                                dot={false}
                                strokeWidth={1.5}
                                isAnimationActive={false}
                            />
                        ))}
                    </LineChart>
                </ResponsiveContainer>
            </div>
        </div>
    );
}

// ─────────────────────────────────────────────
// MapWidget
// ─────────────────────────────────────────────
export function MapWidget({ config, onConfigChange }: { config: any, onConfigChange?: (cfg: any) => void }) {
    const [location, setLocation] = useState(config.location || { lat: 40.901819, lng: -73.580299 }); // Default: SF

    function LocationMarker() {
        useMapEvents({
            click(e: any) {
                const ll = e?.latlng;
                if (!ll) return;
                setLocation(ll);
                onConfigChange?.({ ...config, location: ll });
            },
        }); 
        return <Marker position={location} />;   
    }

    return (
        <div style={{ height: 250, width: '100%' }}>
        <MapContainer {...({ center: location } as any)} zoom={13} style={{ height: '100%', width: '100%', borderRadius: 8 }}>
            <TileLayer
                {...({
                    attribution:
                        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
                } as any)}
                url='https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
            />
            <LocationMarker />
        </MapContainer>
        <div className="mt-2 text-xs text-gray-400">
            Click on the map to pin a location.<br />
            Lat: {location.lat.toFixed(5)}, Lng: {location.lng.toFixed(5)}
        </div>
        </div>
    );
}