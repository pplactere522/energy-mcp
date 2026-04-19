import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { useAuth } from '../AuthContext';
import type { UserRole } from '../AuthContext';

export default function OAuthCallback() {
    const [searchParams] = useSearchParams();
    const { login } = useAuth();
    const navigate = useNavigate();
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        const errorParam = searchParams.get('error');
        if (errorParam) {
            setError(errorParam);
            return;
        }

        const token = searchParams.get('token');
        const refreshToken = searchParams.get('refreshToken');
        const username = searchParams.get('username');
        const uid = searchParams.get('uid');
        const role = searchParams.get('role') as UserRole | null;
        const permissionsRaw = searchParams.get('permissions');

        if (!token || !username || !uid || !role || !permissionsRaw) {
            setError('Incomplete authentication response. Please try again.');
            return;
        }

        let permissions: string[];
        try {
            permissions = JSON.parse(permissionsRaw);
        } catch {
            setError('Invalid authentication response. Please try again.');
            return;
        }

        login(token, username, uid, role, permissions, refreshToken ?? undefined);
        navigate('/dashboard', { replace: true });
    }, []);

    if (error) {
        return (
            <div className="min-h-screen bg-gray-900 flex items-center justify-center">
                <div className="bg-gray-800 rounded-2xl p-8 w-full max-w-md shadow-xl text-center">
                    <h1 className="text-xl font-bold text-white mb-4">Sign in failed</h1>
                    <p className="text-red-400 mb-6">{error}</p>
                    <Link to="/login" className="text-indigo-400 hover:text-indigo-300 text-sm">
                        Back to login
                    </Link>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-gray-900 flex items-center justify-center">
            <div className="bg-gray-800 rounded-2xl p-8 w-full max-w-md shadow-xl text-center">
                <h1 className="text-xl font-bold text-white mb-4">Signing in&hellip;</h1>
                <p className="text-gray-400 text-sm">Please wait while we complete your sign-in.</p>
            </div>
        </div>
    );
}
