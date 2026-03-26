import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { getDeviceData, clearToken } from '../api';
import ChatWindow from './ChatWindow.tsx';

interface Reading {
    field: string;
    value: number;
    timestamp: string;
}

interface Waveform {
    id: string;
    trigger_time: string;
    type: string;
    details: string;
}

interface DeviceData {
    device_id: string;
    uid: string;
    status: string;
    anomaly_count: number;
    pq_event_count: number;
    latest_readings: Reading[];
    key_readings: {
        voltage_an: number | null;
        voltage_bn: number | null;
        voltage_cn: number | null;
        current_a: number | null;
        current_b: number | null;
        current_c: number | null;
        frequency: number | null;
        power_factor: number | null;
    };
    recent_waveforms: Waveform[];
}

export default function Device() {
    const navigate = useNavigate();
    const { deviceId } = useParams<{ deviceId: string }>();
    const [device, setDevice] = useState<DeviceData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [viewMode, setViewMode] = useState<'grid' | 'graph'>('grid');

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
                    <button
                        onClick={() => navigate('/facility')}
                        className="text-gray-400 hover:text-white transition-colors"
                    >
                        ← Back
                    </button>
                    <div>
                        <h1 className="text-2xl font-bold text-white">{device.device_id}</h1>
                        <span className={`inline-block mt-2 px-3 py-1 rounded-full text-xs font-medium ${getStatusColor(device.status)}`}>
                            {device.status}
                        </span>
                    </div>
                </div>
                <button
                    onClick={handleLogout}
                    className="text-gray-400 hover:text-white text-sm transition-colors"
                >
                    SRecign out
                </button>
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
                                onClick={() => setViewMode('graph')}
                                className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                                    viewMode === 'graph'
                                        ? 'bg-blue-600 text-white'
                                        : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                                }`}
                            >
                                Graph
                            </button>
                        </div>
                    </div>

                    {viewMode === 'grid' ? (
                        // Grid View
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                            <div className="bg-gray-800 border border-gray-700 rounded-lg p-4">
                                <p className="text-gray-400 text-sm mb-2">Voltage AN</p>
                                <p className="text-2xl font-bold text-gray-100">
                                    {device.key_readings.voltage_an?.toFixed(1) || 'N/A'} <span className="text-xs text-gray-500">V</span>
                                </p>
                            </div>
                            <div className="bg-gray-800 border border-gray-700 rounded-lg p-4">
                                <p className="text-gray-400 text-sm mb-2">Voltage BN</p>
                                <p className="text-2xl font-bold text-gray-100">
                                    {device.key_readings.voltage_bn?.toFixed(1) || 'N/A'} <span className="text-xs text-gray-500">V</span>
                                </p>
                            </div>
                            <div className="bg-gray-800 border border-gray-700 rounded-lg p-4">
                                <p className="text-gray-400 text-sm mb-2">Voltage CN</p>
                                <p className="text-2xl font-bold text-gray-100">
                                    {device.key_readings.voltage_cn?.toFixed(1) || 'N/A'} <span className="text-xs text-gray-500">V</span>
                                </p>
                            </div>
                            <div className="bg-gray-800 border border-gray-700 rounded-lg p-4">
                                <p className="text-gray-400 text-sm mb-2">Frequency</p>
                                <p className="text-2xl font-bold text-gray-100">
                                    {device.key_readings.frequency?.toFixed(2) || 'N/A'} <span className="text-xs text-gray-500">Hz</span>
                                </p>
                            </div>
                            <div className="bg-gray-800 border border-gray-700 rounded-lg p-4">
                                <p className="text-gray-400 text-sm mb-2">Current A</p>
                                <p className="text-2xl font-bold text-gray-100">
                                    {device.key_readings.current_a?.toFixed(1) || 'N/A'} <span className="text-xs text-gray-500">A</span>
                                </p>
                            </div>
                            <div className="bg-gray-800 border border-gray-700 rounded-lg p-4">
                                <p className="text-gray-400 text-sm mb-2">Current B</p>
                                <p className="text-2xl font-bold text-gray-100">
                                    {device.key_readings.current_b?.toFixed(1) || 'N/A'} <span className="text-xs text-gray-500">A</span>
                                </p>
                            </div>
                            <div className="bg-gray-800 border border-gray-700 rounded-lg p-4">
                                <p className="text-gray-400 text-sm mb-2">Current C</p>
                                <p className="text-2xl font-bold text-gray-100">
                                    {device.key_readings.current_c?.toFixed(1) || 'N/A'} <span className="text-xs text-gray-500">A</span>
                                </p>
                            </div>
                        </div>
                    ) : (
                        // Graph View Placeholder - User can expand this with a charting library
                        <div className="bg-gray-800 border border-gray-700 rounded-lg p-8 text-center">
                            <p className="text-gray-400">Graph view placeholder</p>
                            <p className="text-gray-500 text-sm mt-2">Integrate with a charting library (e.g., Recharts, Chart.js)</p>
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
                                        <span className="font-semibold text-gray-100">{waveform.type}</span>
                                        <span className="text-gray-500 text-sm">
                                            {new Date(waveform.trigger_time).toLocaleString()}
                                        </span>
                                    </div>
                                    {waveform.details && (
                                        <p className="text-gray-400 text-sm">{waveform.details}</p>
                                    )}
                                </div>
                            ))}
                        </div>
                    ) : (
                        <p className="text-gray-500">No waveform events recorded</p>
                    )}
                </div>
            </div>

            {/* Chat Window */}
            <ChatWindow context={{ 
                page: 'device',
                deviceData: device ? {
                    device_id: device.device_id,
                    status: device.status,
                    anomaly_count: device.anomaly_count,
                    pq_event_count: device.pq_event_count                    
                } : undefined
            }}/>
        </div>
    );
}
