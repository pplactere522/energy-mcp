import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { loginrequest, API_URL } from '../api';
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

                {/* OAuth sign-in */}
                <div className="mt-6">
                    <div className="relative">
                        <div className="absolute inset-0 flex items-center">
                            <div className="w-full border-t border-gray-600" />
                        </div>
                        <div className="relative flex justify-center text-sm">
                            <span className="px-3 bg-gray-800 text-gray-400">or continue with</span>
                        </div>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-3">
                        <button
                            type="button"
                            onClick={() => { window.location.href = `${API_URL}/auth/oauth/google`; }}
                            className="flex items-center justify-center gap-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg px-4 py-2.5 text-sm font-medium transition-colors"
                        >
                            <svg viewBox="0 0 48 48" width="18" height="18">
                                <path fill="#4285F4" d="M47.5 24.6c0-1.6-.1-3.2-.4-4.7H24v8.9h13.2c-.6 3-2.3 5.5-4.9 7.2v6h7.9c4.6-4.3 7.3-10.6 7.3-17.4z" />
                                <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.9-6c-2.2 1.5-4.9 2.3-8 2.3-6.2 0-11.4-4.2-13.3-9.7H2.7v6.2C6.6 42.7 14.8 48 24 48z" />
                                <path fill="#FBBC05" d="M10.8 28.8A14.9 14.9 0 0 1 9.6 24c0-1.7.3-3.3.8-4.8v-6.2H2.7A24 24 0 0 0 0 24c0 3.9.9 7.5 2.7 10.9l8.1-6.1z" />
                                <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.8-6.8C35.9 2.4 30.5 0 24 0 14.8 0 6.6 5.3 2.7 13.1l8.1 6.1c1.9-5.6 7.1-9.7 13.2-9.7z" />
                            </svg>
                            Google
                        </button>
                        <button
                            type="button"
                            onClick={() => { window.location.href = `${API_URL}/auth/oauth/github`; }}
                            className="flex items-center justify-center gap-2 bg-gray-700 hover:bg-gray-600 text-white rounded-lg px-4 py-2.5 text-sm font-medium transition-colors"
                        >
                            <svg viewBox="0 0 16 16" width="18" height="18" fill="currentColor">
                                <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8 8 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
                            </svg>
                            GitHub
                        </button>
                    </div>
                </div>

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