import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../AuthContext';
import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet';
import { useChat } from '../../hooks/useChat';
import ChatMessages from '../ChatMessages';

// ─────────────────────────────────────────────
// WelcomeWidget
// ─────────────────────────────────────────────
export function WelcomeWidget() {
    const { user } = useAuth();
    const navigate = useNavigate();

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
import { fetchFacilitySummary, getFacilityData, fetchFacilitySummaryById } from '../../api';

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
                <p className="text-xs text-gray-400 truncate font-medium flex-shrink-0">{fd.facilityName}</p>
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
// EnergyCostWidget
// ─────────────────────────────────────────────
import { fetchEnergyCost } from '../../api';

interface EnergyCostConfig { reduction?: number; hours?: number; rate?: number; }

export function EnergyCostWidget({
    config,
    editOpen = false,
    onConfigChange,
}: {
    config: EnergyCostConfig;
    editOpen?: boolean;
    onConfigChange?: (cfg: Record<string, unknown>) => void;
}) {
    const reduction = config?.reduction ?? 10;
    const hours     = config?.hours     ?? 24;
    const rate      = config?.rate      ?? 0.12;

    const [data, setData] = useState<any>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        setLoading(true);
        fetchEnergyCost(reduction, hours, rate)
            .then(setData)
            .catch(() => setData(null))
            .finally(() => setLoading(false));
    }, [reduction, hours, rate]);

    if (editOpen) {
        return (
            <div className="flex flex-col gap-3 h-full overflow-y-auto">
                <p className="text-xs text-gray-400 font-medium flex-shrink-0">Configure parameters:</p>
                <label className="flex flex-col gap-1">
                    <span className="text-xs text-gray-400">Reduction %</span>
                    <input
                        type="number" min={1} max={100}
                        value={reduction}
                        onChange={e => onConfigChange?.({ ...config, reduction: Number(e.target.value) })}
                        className="bg-gray-700 text-white text-xs rounded px-2 py-1 w-full focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                </label>
                <label className="flex flex-col gap-1">
                    <span className="text-xs text-gray-400">Hours to analyse</span>
                    <input
                        type="number" min={1} max={720}
                        value={hours}
                        onChange={e => onConfigChange?.({ ...config, hours: Number(e.target.value) })}
                        className="bg-gray-700 text-white text-xs rounded px-2 py-1 w-full focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                </label>
                <label className="flex flex-col gap-1">
                    <span className="text-xs text-gray-400">Rate ($/kWh)</span>
                    <input
                        type="number" min={0.01} max={10} step={0.01}
                        value={rate}
                        onChange={e => onConfigChange?.({ ...config, rate: Number(e.target.value) })}
                        className="bg-gray-700 text-white text-xs rounded px-2 py-1 w-full focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                </label>
            </div>
        );
    }

    if (loading) return <div className="text-gray-500 text-sm animate-pulse">Calculating…</div>;
    if (!data)   return <div className="text-red-400 text-sm">Failed to load cost data.</div>;

    return (
        <div className="flex flex-col gap-2 h-full">
            <div className="grid grid-cols-2 gap-2">
                <div className="bg-gray-700 rounded-lg p-2 text-center">
                    <p className="text-lg font-bold text-white">${data.totalCurrentCost?.toFixed(2)}</p>
                    <p className="text-xs text-gray-400">Current Cost</p>
                </div>
                <div className="bg-emerald-800 rounded-lg p-2 text-center">
                    <p className="text-lg font-bold text-emerald-300">${data.totalSaving?.toFixed(2)}</p>
                    <p className="text-xs text-gray-400">Potential Saving</p>
                </div>
            </div>
            <p className="text-xs text-gray-400 mt-auto">
                Based on {reduction}% reduction over {hours}h @ ${rate}/kWh
            </p>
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