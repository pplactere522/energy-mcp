import { useEffect, useState } from 'react';
import {
    fetchAdminUsers,
    fetchAdminFacilities,
    adminCreateFacility,
    adminRenameFacility,
    adminDeleteFacility,
    fetchAdminDevices,
    adminAssignDeviceFacility,
} from '../api';
import type { AdminUser, FacilityRecord, AdminDevice } from '../utilities/apiUtils';

export default function AdminFacilities() {
    const [users, setUsers] = useState<AdminUser[]>([]);
    const [selectedUid, setSelectedUid] = useState<string>('');
    const [facilities, setFacilities] = useState<FacilityRecord[]>([]);
    const [devices, setDevices] = useState<AdminDevice[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

    // Create facility form
    const [newFacilityName, setNewFacilityName] = useState('');
    const [creating, setCreating] = useState(false);

    // Rename state: facilityId -> draft name
    const [renaming, setRenaming] = useState<Record<string, string>>({});

    // Load users once on mount
    useEffect(() => {
        fetchAdminUsers()
            .then(res => setUsers(res.users))
            .catch(e => setError(e.message));
    }, []);

    async function loadFacilityData(uid: string) {
        if (!uid) return;
        setLoading(true);
        setError(null);
        setActionError(null);
        try {
            const [facRes, devRes] = await Promise.all([
                fetchAdminFacilities(uid),
                fetchAdminDevices(uid),
            ]);
            setFacilities(facRes.facilities);
            setDevices(devRes.devices);
        } catch (e: any) {
            setError(e.message);
        } finally {
            setLoading(false);
        }
    }

    function handleUserSelect(uid: string) {
        setSelectedUid(uid);
        setFacilities([]);
        setDevices([]);
        setNewFacilityName('');
        setRenaming({});
        loadFacilityData(uid);
    }

    async function handleCreateFacility(e: React.FormEvent) {
        e.preventDefault();
        if (!newFacilityName.trim() || !selectedUid) return;
        setCreating(true);
        setActionError(null);
        try {
            await adminCreateFacility(selectedUid, newFacilityName.trim());
            setNewFacilityName('');
            await loadFacilityData(selectedUid);
        } catch (e: any) {
            setActionError(e.message);
        } finally {
            setCreating(false);
        }
    }

    async function handleRename(facilityId: string) {
        const name = renaming[facilityId]?.trim();
        if (!name) return;
        setActionError(null);
        try {
            await adminRenameFacility(facilityId, name);
            setRenaming(prev => { const n = { ...prev }; delete n[facilityId]; return n; });
            await loadFacilityData(selectedUid);
        } catch (e: any) {
            setActionError(e.message);
        }
    }

    async function handleDelete(facilityId: string, facilityName: string) {
        if (!window.confirm(`Delete facility "${facilityName}"? All its devices will become unassigned.`)) return;
        setActionError(null);
        try {
            await adminDeleteFacility(facilityId);
            await loadFacilityData(selectedUid);
        } catch (e: any) {
            setActionError(e.message);
        }
    }

    async function handleAssign(deviceId: string, facilityId: string | null) {
        setActionError(null);
        try {
            await adminAssignDeviceFacility(selectedUid, deviceId, facilityId);
            await loadFacilityData(selectedUid);
        } catch (e: any) {
            setActionError(e.message);
        }
    }

    const unassigned = devices.filter(d => !d.facility_id);

    const facilityDeviceMap: Record<string, AdminDevice[]> = {};
    for (const f of facilities) facilityDeviceMap[f.facility_id] = [];
    for (const d of devices) {
        if (d.facility_id && facilityDeviceMap[d.facility_id]) {
            facilityDeviceMap[d.facility_id].push(d);
        }
    }

    return (
        <div className="max-w-5xl mx-auto px-6 py-8 space-y-6">
            <h1 className="text-2xl font-semibold text-white">Facility Management</h1>

            {/* User selector */}
            <section className="bg-gray-800 border border-gray-700 rounded-xl p-6">
                <h2 className="text-white font-medium mb-3">Select User</h2>
                <select
                    value={selectedUid}
                    onChange={e => handleUserSelect(e.target.value)}
                    className="w-full max-w-sm bg-gray-700 text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                    <option value="">-- Choose a user --</option>
                    {users.map(u => (
                        <option key={u.uid} value={u.uid}>
                            {u.username} ({u.email})
                        </option>
                    ))}
                </select>
            </section>

            {actionError && (
                <p className="text-red-400 text-sm bg-red-900/20 border border-red-500/30 rounded-lg px-4 py-3">
                    {actionError}
                </p>
            )}

            {error && (
                <p className="text-red-400 text-sm bg-red-900/20 border border-red-500/30 rounded-lg px-4 py-3">
                    {error}
                </p>
            )}

            {selectedUid && !loading && (
                <>
                    {/* Create facility */}
                    <section className="bg-gray-800 border border-gray-700 rounded-xl p-6">
                        <h2 className="text-white font-medium mb-3">Add New Facility</h2>
                        <form onSubmit={handleCreateFacility} className="flex gap-3">
                            <input
                                required
                                value={newFacilityName}
                                onChange={e => setNewFacilityName(e.target.value)}
                                placeholder="Facility name (e.g. Main Building)"
                                className="flex-1 bg-gray-700 text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                            <button
                                type="submit"
                                disabled={creating || !newFacilityName.trim()}
                                className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm px-4 py-2 rounded-lg transition-colors"
                            >
                                {creating ? 'Adding...' : '+ Add Facility'}
                            </button>
                        </form>
                    </section>

                    {/* Facilities list */}
                    {facilities.length === 0 && (
                        <p className="text-gray-500 text-sm">No facilities yet for this user.</p>
                    )}

                    {facilities.map(facility => (
                        <section key={facility.facility_id} className="bg-gray-800 border border-gray-700 rounded-xl p-6 space-y-4">
                            {/* Facility header */}
                            <div className="flex items-center justify-between gap-4">
                                <div className="flex items-center gap-3 flex-1">
                                    <span className="text-white font-medium">🏭</span>
                                    {renaming[facility.facility_id] !== undefined ? (
                                        <div className="flex gap-2 flex-1">
                                            <input
                                                autoFocus
                                                value={renaming[facility.facility_id]}
                                                onChange={e => setRenaming(prev => ({ ...prev, [facility.facility_id]: e.target.value }))}
                                                className="flex-1 bg-gray-700 text-white rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-indigo-500"
                                            />
                                            <button
                                                onClick={() => handleRename(facility.facility_id)}
                                                className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1 rounded transition-colors"
                                            >
                                                Save
                                            </button>
                                            <button
                                                onClick={() => setRenaming(prev => { const n = { ...prev }; delete n[facility.facility_id]; return n; })}
                                                className="text-xs text-gray-400 hover:text-white px-2 py-1"
                                            >
                                                Cancel
                                            </button>
                                        </div>
                                    ) : (
                                        <span className="text-white font-semibold">{facility.name}</span>
                                    )}
                                </div>
                                <div className="flex gap-2 flex-shrink-0">
                                    <button
                                        onClick={() => setRenaming(prev => ({ ...prev, [facility.facility_id]: facility.name }))}
                                        className="text-xs text-indigo-400 hover:text-indigo-300 px-3 py-1 rounded hover:bg-gray-700 transition-colors"
                                    >
                                        Rename
                                    </button>
                                    <button
                                        onClick={() => handleDelete(facility.facility_id, facility.name)}
                                        className="text-xs text-red-400 hover:text-red-300 px-3 py-1 rounded hover:bg-red-900/20 transition-colors"
                                    >
                                        Delete
                                    </button>
                                </div>
                            </div>

                            {/* Devices in this facility */}
                            <div>
                                <p className="text-xs text-gray-400 mb-2">
                                    {facilityDeviceMap[facility.facility_id]?.length ?? 0} device(s) assigned
                                </p>
                                {(facilityDeviceMap[facility.facility_id] ?? []).length === 0 ? (
                                    <p className="text-gray-500 text-xs">No devices assigned.</p>
                                ) : (
                                    <div className="space-y-2">
                                        {facilityDeviceMap[facility.facility_id].map(device => (
                                            <div key={device.device_id} className="flex items-center justify-between bg-gray-700/50 rounded-lg px-4 py-2">
                                                <div>
                                                    <span className="text-white text-sm font-medium">{device.device_name ?? device.device_id}</span>
                                                    <span className="text-gray-400 text-xs ml-2">{device.device_id}</span>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <select
                                                        value={device.facility_id ?? ''}
                                                        onChange={e => handleAssign(device.device_id, e.target.value || null)}
                                                        className="bg-gray-600 text-white text-xs rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                                                    >
                                                        <option value="">Unassigned</option>
                                                        {facilities.map(f => (
                                                            <option key={f.facility_id} value={f.facility_id}>{f.name}</option>
                                                        ))}
                                                    </select>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </section>
                    ))}

                    {/* Unassigned devices */}
                    {unassigned.length > 0 && (
                        <section className="bg-gray-800 border border-gray-700 rounded-xl p-6 space-y-3">
                            <h2 className="text-white font-medium">📦 Unassigned Devices ({unassigned.length})</h2>
                            <div className="space-y-2">
                                {unassigned.map(device => (
                                    <div key={device.device_id} className="flex items-center justify-between bg-gray-700/50 rounded-lg px-4 py-2">
                                        <div>
                                            <span className="text-white text-sm font-medium">{device.device_name ?? device.device_id}</span>
                                            <span className="text-gray-400 text-xs ml-2">{device.device_id}</span>
                                        </div>
                                        <select
                                            value=""
                                            onChange={e => handleAssign(device.device_id, e.target.value || null)}
                                            className="bg-gray-600 text-white text-xs rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                                        >
                                            <option value="">Assign to facility...</option>
                                            {facilities.map(f => (
                                                <option key={f.facility_id} value={f.facility_id}>{f.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                ))}
                            </div>
                        </section>
                    )}
                </>
            )}

            {loading && (
                <div className="text-center text-gray-400 text-sm py-8">Loading...</div>
            )}
        </div>
    );
}
