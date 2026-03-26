import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { getFacilityData, clearToken } from '../api';
import ChatWindow from './ChatWindow.tsx';

interface Device {
    device_id: string;
    device_name: string;
    status: string;
    last_seen: string;
    anomalies: number;
    pq_events: number;
    latest: {
        voltage_an: number | null;
        voltage_bn: number | null;
        voltage_cn: number | null;
        current_a: number | null;
        current_b: number | null;
        current_c: number | null;
        frequency: number | null;
        power_factor: number | null;
    };
}

interface FacilityData {
    uid: string;
    name: string;
    devices: Device[];
}

export default function Facility() {
    const navigate = useNavigate();
    const [facility, setFacility] = useState<FacilityData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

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
                <button
                    onClick={handleLogout}
                    className="text-gray-400 hover:text-white text-sm transition-colors"
                >
                    Sign out
                </button>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto px-6 py-8">
                {error && (
                    <div className="bg-red-900 border border-red-700 rounded-lg p-4 text-red-100 mb-4">
                        {error}
                    </div>
                )}

                {facility && facility.devices.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                        {facility.devices.map(device => (
                            <div
                                key={device.device_id}
                                onClick={() => navigate(`/device/${device.device_id}`)}
                                className="bg-gray-800 border border-gray-700 rounded-lg p-6 cursor-pointer hover:border-blue-500 transition-colors"
                            >
                                {/* Device Header */}
                                <div className="flex items-center justify-between mb-4">
                                    <h3 className="text-lg font-semibold text-white">
                                        {device.device_name}
                                    </h3>
                                    <span className={`px-3 py-1 rounded-full text-xs font-medium ${getStatusColor(device.status)}`}>
                                        {device.status}
                                    </span>
                                </div>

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
                                            {device.latest.voltage_an?.toFixed(1) || 'N/A'} V
                                        </span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-gray-400">Current A:</span>
                                        <span className="text-gray-200">
                                            {device.latest.current_a?.toFixed(1) || 'N/A'} A
                                        </span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-gray-400">Frequency:</span>
                                        <span className="text-gray-200">
                                            {device.latest.frequency?.toFixed(1) || 'N/A'} Hz
                                        </span>
                                    </div>
                                </div>

                                {/* Last Seen */}
                                <div className="mt-4 pt-4 border-t border-gray-700">
                                    <p className="text-gray-500 text-xs">
                                        Last seen: {new Date(device.last_seen).toLocaleString()}
                                    </p>
                                </div>
                            </div>
                        ))}
                    </div>
                ) : (
                    <div className="text-center text-gray-500">
                        <p>No devices available</p>
                    </div>
                )}
            </div>

            {/* Chat Window */}
            <ChatWindow context={{
                page: 'facility',
                facilityData: facility ? {
                    uid: facility.uid,
                    name: facility.name,
                    devices: facility.devices.map(d => ({
                        device_id: d.device_id,
                        status: d.status,
                        anomalies: d.anomalies,
                        pq_events: d.pq_events
                    }))
                } : undefined
            }} />
        </div>
    );
}
