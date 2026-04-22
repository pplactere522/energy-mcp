import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { adminCreateDemoDevice, adminDeleteDemoDevice, fetchMyDevices } from '../api';
import type { MyDeviceListItem } from '../utilities/apiUtils';
import { useDeviceSearch } from '../hooks/useDeviceSeatch';

export default function AdminDevices() {
    const [devices, setDevices] = useState<MyDeviceListItem[]>([]);
    const [loading, setLoading] = useState(true);
    const [creating, setCreating] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);
    const [displayName, setDisplayName] = useState('');
    const [location, setLocation] = useState('');
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const [search, setSearch] = useState('');
        
    const filteredlist = useDeviceSearch(devices, search);

    const load = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const res = await fetchMyDevices();
            setDevices(res.devices ?? []);
        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : 'Failed to load devices');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        void load();
    }, [load]);

    async function handleCreate(e: React.FormEvent) {
        e.preventDefault();
        setCreating(true);
        setActionError(null);
        try {
            await adminCreateDemoDevice({
                name: displayName.trim() || undefined,
                location: location.trim() || undefined,
            });
            setDisplayName('');
            setLocation('');
            await load();
        } catch (e: unknown) {
            setActionError(e instanceof Error ? e.message : 'Create failed');
        } finally {
            setCreating(false);
        }
    }

    async function handleDelete(deviceId: string, label: string) {
        if (!window.confirm(`Remove meter "${label}" from your account? This cannot be undone.`)) return;
        setDeletingId(deviceId);
        setActionError(null);
        try {
            await adminDeleteDemoDevice(deviceId);
            await load();
        } catch (e: unknown) {
            setActionError(e instanceof Error ? e.message : 'Delete failed');
        } finally {
            setDeletingId(null);
        }
    }

    return (
        <div className="max-w-5xl mx-auto px-6 py-8 space-y-6">
            <h1 className="text-2xl font-semibold text-white">Devices (demo)</h1>
            <p className="text-gray-400 text-sm">
                Super-admin only. New meters are attached to your account, left unassigned to any facility, and filled with about three weeks of synthetic 15-minute readings plus waveform captures. You can remove a meter here; bulk `histlog` history is left in the database.
            </p>

            <section className="bg-gray-800 border border-gray-700 rounded-xl p-6 space-y-4">
                <h2 className="text-white font-medium">Add demo meter</h2>
                <form onSubmit={handleCreate} className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                        <input
                            value={displayName}
                            onChange={e => setDisplayName(e.target.value)}
                            placeholder="Display name (optional, default demo_NN)"
                            className="bg-gray-700 text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                        <input
                            value={location}
                            onChange={e => setLocation(e.target.value)}
                            placeholder="Location (optional)"
                            className="bg-gray-700 text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                    </div>
                    <button
                        type="submit"
                        disabled={creating}
                        className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm px-4 py-2 rounded-lg transition-colors"
                    >
                        {creating ? 'Creating & seeding…' : '+ Add demo device'}
                    </button>
                </form>
            </section>

            {actionError && (
                <p className="text-red-400 text-sm bg-red-900/20 border border-red-500/30 rounded-lg px-4 py-3">{actionError}</p>
            )}
            {error && (
                <p className="text-red-400 text-sm bg-red-900/20 border border-red-500/30 rounded-lg px-4 py-3">{error}</p>
            )}

            <section className="bg-gray-800 border border-gray-700 rounded-xl p-6">
                <input className="bg-gray-700 text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="Search devices..."
                />
                <h2 className="text-white font-medium mb-4">Your devices</h2>
                {loading ? (
                    <p className="text-gray-400 text-sm">Loading…</p>
                ) : filteredlist.length === 0 ? (
                    <p className="text-gray-500 text-sm">No devices yet. Add a demo meter above.</p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm text-left">
                            <thead>
                                <tr className="text-gray-400 border-b border-gray-700">
                                    <th className="pb-2 pr-4 font-medium">Name</th>
                                    <th className="pb-2 pr-4 font-medium">Device ID</th>
                                    <th className="pb-2 pr-4 font-medium">Last reading</th>
                                    <th className="pb-2 pr-4 font-medium">Facility</th>
                                    <th className="pb-2 pr-4 font-medium">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="text-gray-200">
                                {filteredlist.map(d => (
                                    <tr key={d.device_id} className="border-b border-gray-700/60">
                                        <td className="py-2 pr-4">{d.device_name ?? '—'}</td>
                                        <td className="py-2 pr-4 font-mono text-xs text-gray-400">{d.device_id}</td>
                                        <td className="py-2 pr-4 text-gray-300">{d.last_seen ?? '—'}</td>
                                        <td className="py-2 pr-4">
                                            {d.facility_id ? (
                                                <span className="text-gray-400 font-mono text-xs">{d.facility_id}</span>
                                            ) : (
                                                <span className="text-amber-400/90">Unassigned</span>
                                            )}
                                        </td>
                                        <td className="py-2 pr-4">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <Link
                                                    to={`/device/${encodeURIComponent(d.device_id)}`}
                                                    className="text-indigo-400 hover:text-indigo-300 text-xs"
                                                >
                                                    Open →
                                                </Link>
                                                <button
                                                    type="button"
                                                    disabled={deletingId === d.device_id}
                                                    onClick={() =>
                                                        handleDelete(d.device_id, d.device_name ?? d.device_id)
                                                    }
                                                    className="text-red-400 hover:text-red-300 text-xs disabled:opacity-50"
                                                >
                                                    {deletingId === d.device_id ? 'Removing…' : 'Delete'}
                                                </button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </section>
        </div>
    );
}
