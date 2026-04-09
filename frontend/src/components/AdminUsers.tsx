import { useEffect, useState } from 'react';
import { useAuth } from '../AuthContext';
import {
    fetchAdminUsers,
    fetchAdminRoles,
    adminCreateUser,
    adminUpdateUserRole,
    adminSetUserStatus,
} from '../api';
import type { AdminUser } from '../utilities/apiUtils';

const ROLE_LABELS: Record<string, string> = {
    super_admin: 'Super Admin',
    operations_admin: 'Operations Admin',
    analyst: 'Analyst',
    viewer: 'Viewer',
};

export default function AdminUsers() {
    const { user: currentUser } = useAuth();
    const [users, setUsers] = useState<AdminUser[]>([]);
    const [roles, setRoles] = useState<string[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

    // create form state
    const [showCreate, setShowCreate] = useState(false);
    const [createForm, setCreateForm] = useState({ username: '', email: '', password: '', role: 'viewer' });
    const [creating, setCreating] = useState(false);

    async function load() {
        setLoading(true);
        setError(null);
        try {
            const [usersRes, rolesRes] = await Promise.all([fetchAdminUsers(), fetchAdminRoles()]);
            setUsers(usersRes.users);
            setRoles(rolesRes.roles.map(r => r.name));
        } catch (e: any) {
            setError(e.message);
        } finally {
            setLoading(false);
        }
    }

    useEffect(() => { load(); }, []);

    async function handleRoleChange(uid: string, role: string) {
        setActionError(null);
        try {
            await adminUpdateUserRole(uid, role);
            await load();
        } catch (e: any) {
            setActionError(e.message);
        }
    }

    async function handleStatusToggle(user: AdminUser) {
        setActionError(null);
        try {
            await adminSetUserStatus(user.uid, user.active === 0);
            await load();
        } catch (e: any) {
            setActionError(e.message);
        }
    }

    async function handleCreate(e: React.FormEvent) {
        e.preventDefault();
        setCreating(true);
        setActionError(null);
        try {
            await adminCreateUser(createForm.username, createForm.email, createForm.password, createForm.role);
            setCreateForm({ username: '', email: '', password: '', role: 'viewer' });
            setShowCreate(false);
            await load();
        } catch (e: any) {
            setActionError(e.message);
        } finally {
            setCreating(false);
        }
    }

    return (
        <div className="max-w-5xl mx-auto px-6 py-8 space-y-6">
            <div className="flex items-center justify-between">
                <h1 className="text-2xl font-semibold text-white">User Management</h1>
                <button
                    onClick={() => { setShowCreate(!showCreate); setActionError(null); }}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white text-sm px-4 py-2 rounded-lg transition-colors"
                >
                    {showCreate ? 'Cancel' : '+ Create User'}
                </button>
            </div>

            {/* Create user form */}
            {showCreate && (
                <section className="bg-gray-800 border border-gray-700 rounded-xl p-6">
                    <h2 className="text-white font-medium mb-4">New User</h2>
                    <form onSubmit={handleCreate} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div>
                            <label className="block text-xs text-gray-400 mb-1">Username</label>
                            <input
                                required
                                value={createForm.username}
                                onChange={e => setCreateForm(p => ({ ...p, username: e.target.value }))}
                                className="w-full bg-gray-700 text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                        </div>
                        <div>
                            <label className="block text-xs text-gray-400 mb-1">Email</label>
                            <input
                                required
                                type="email"
                                value={createForm.email}
                                onChange={e => setCreateForm(p => ({ ...p, email: e.target.value }))}
                                className="w-full bg-gray-700 text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                        </div>
                        <div>
                            <label className="block text-xs text-gray-400 mb-1">Temporary Password</label>
                            <input
                                required
                                type="password"
                                value={createForm.password}
                                onChange={e => setCreateForm(p => ({ ...p, password: e.target.value }))}
                                className="w-full bg-gray-700 text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                        </div>
                        <div>
                            <label className="block text-xs text-gray-400 mb-1">Role</label>
                            <select
                                value={createForm.role}
                                onChange={e => setCreateForm(p => ({ ...p, role: e.target.value }))}
                                className="w-full bg-gray-700 text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            >
                                {roles.map(r => (
                                    <option key={r} value={r}>{ROLE_LABELS[r] ?? r}</option>
                                ))}
                            </select>
                        </div>
                        <div className="sm:col-span-2 flex justify-end">
                            <button
                                type="submit"
                                disabled={creating}
                                className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm px-6 py-2 rounded-lg transition-colors"
                            >
                                {creating ? 'Creating...' : 'Create User'}
                            </button>
                        </div>
                    </form>
                </section>
            )}

            {actionError && (
                <p className="text-red-400 text-sm bg-red-900/20 border border-red-500/30 rounded-lg px-4 py-3">
                    {actionError}
                </p>
            )}

            {/* User table */}
            <section className="bg-gray-800 border border-gray-700 rounded-xl overflow-hidden">
                {loading && (
                    <div className="p-8 text-center text-gray-400 text-sm">Loading...</div>
                )}
                {error && (
                    <div className="p-8 text-center text-red-400 text-sm">{error}</div>
                )}
                {!loading && !error && (
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="border-b border-gray-700 text-left">
                                <th className="px-4 py-3 text-gray-400 font-medium">Username</th>
                                <th className="px-4 py-3 text-gray-400 font-medium">Email</th>
                                <th className="px-4 py-3 text-gray-400 font-medium">Role</th>
                                <th className="px-4 py-3 text-gray-400 font-medium">Status</th>
                                <th className="px-4 py-3 text-gray-400 font-medium">Created</th>
                                <th className="px-4 py-3 text-gray-400 font-medium">Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {users.map(u => {
                                const isCurrent = currentUser?.uid === u.uid;
                                return (
                                    <tr key={u.uid} className="border-b border-gray-700/50 hover:bg-gray-750">
                                        <td className="px-4 py-3 text-white font-medium">{u.username}</td>
                                        <td className="px-4 py-3 text-gray-300">{u.email}</td>
                                        <td className="px-4 py-3">
                                            <select
                                                value={u.role}
                                                onChange={e => handleRoleChange(u.uid, e.target.value)}
                                                className="bg-gray-700 text-white rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-60"
                                                disabled={isCurrent}
                                                title={isCurrent ? 'You cannot change your own role' : ''}
                                            >
                                                {roles.map(r => (
                                                    <option key={r} value={r}>{ROLE_LABELS[r] ?? r}</option>
                                                ))}
                                            </select>
                                        </td>
                                        <td className="px-4 py-3">
                                            <span className={`inline-block text-xs px-2 py-0.5 rounded-full font-medium ${
                                                u.active ? 'bg-green-900/40 text-green-400' : 'bg-red-900/40 text-red-400'
                                            }`}>
                                                {u.active ? 'Active' : 'Inactive'}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3 text-gray-400 text-xs">
                                            {new Date(u.created_at).toLocaleDateString()}
                                        </td>
                                        <td className="px-4 py-3">
                                            <button
                                                onClick={() => handleStatusToggle(u)}
                                                className={`text-xs px-3 py-1 rounded transition-colors ${
                                                    u.active
                                                        ? 'text-red-400 hover:bg-red-900/20'
                                                        : 'text-green-400 hover:bg-green-900/20'
                                                }`}
                                                disabled={isCurrent}
                                                title={isCurrent ? 'You cannot change your own status' : ''}
                                            >
                                                {u.active ? 'Deactivate' : 'Activate'}
                                            </button>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                )}
            </section>
        </div>
    );
}
