import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { loginrequest } from '../api';
import { useAuth } from '../AuthContext';
import { useLocation } from 'react-router-dom';

interface LoginProps {
    onLogin?: (user: { name: string; uid: string; devices: string[] }) => void;
}

export default function Login({ onLogin }: LoginProps) {
    const navigate = useNavigate();
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const { login } = useAuth();
    const location = useLocation();
    const registered = location.state?.registered;
    const passwordReset = location.state?.passwordReset;

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        setError('');
        setLoading(true);

        try {
            const data = await loginrequest(username, password);
            onLogin?.(data);
            login(data.token, data.username, data.uid, data.role, data.permissions ?? [], data.refreshToken);
            navigate('/dashboard');
        } catch {
            setError('Invalid username or password');
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="min-h-screen bg-gray-900 flex items-center justify-center">
            <div className="bg-gray-800 rounded-2xl p-8 w-full max-w-md shadow-xl">
                <div className="mb-8 text-center">
                    <h1 className="text-2xl font-bold text-white">Energy Assistant</h1>
                    <p className="text-gray-400 mt-2">Sign in to your account</p>
                </div>

                {registered && (
                    <p className="text-green-400 text-sm text-center">Acount created! Please sign in.</p>
                )}
                {passwordReset && (
                    <p className="text-green-400 text-sm text-center">Password updated! Please sign in.</p>
                )}
                <form onSubmit={handleSubmit} className="space-y-4">
                    <div>
                        <label className="block text-sm text-gray-400 mb-1">Username</label>
                        <input
                            type="text"
                            value={username}
                            onChange={e => setUsername(e.target.value)}
                            className="w-full bg-gray-700 text-white rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
                            placeholder="username"
                            required
                        />
                    </div>

                    <div>
                        <label className="block text-sm text-gray-400 mb-1">Password</label>
                        <input
                            type="password"
                            value={password}
                            onChange={e => setPassword(e.target.value)}
                            className="w-full bg-gray-700 text-white rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
                            placeholder="••••••••"
                            required
                        />
                    </div>

                    {error && (
                        <p className="text-red-400 text-sm">{error}</p>
                    )}

                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-blue-800 text-white rounded-lg px-4 py-3 font-medium transition-colors"
                    >
                        {loading ? 'Signing in...' : 'Sign in'}
                    </button>
                </form>
                <p className="text-gray-400 text-sm text-center mt-4">
                    <Link to='/forgot-password' className="text-indigo-400 hover:text-indigo-300">
                        Forgot password?
                    </Link>
                </p>
                <p className="text-gray-400 text-sm text-center mt-2">
                    Dont have an account? {' '}
                    <Link to='/register' className="text-indigo-400 hover:text-indigo-300">
                        Register
                    </Link>
                </p>
            </div>
        </div>
    );
}