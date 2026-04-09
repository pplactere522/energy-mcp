import { useState } from 'react';
import { Link } from 'react-router-dom';
import { forgotPassword } from '../api';

export default function ForgotPassword() {
    const [email, setEmail] = useState('');
    const [submitted, setSubmitted] = useState(false);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    async function handleSubmit(e: React.FormEvent) {
        e.preventDefault();
        setError('');
        setLoading(true);

        try {
            await forgotPassword(email);
            setSubmitted(true);
        } catch {
            setError('Something went wrong. Please try again.');
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="min-h-screen bg-gray-900 flex items-center justify-center">
            <div className="bg-gray-800 rounded-2xl p-8 w-full max-w-md shadow-xl">
                <div className="mb-8 text-center">
                    <h1 className="text-2xl font-bold text-white">Forgot Password</h1>
                    <p className="text-gray-400 mt-2">Enter your email to receive a reset link</p>
                </div>

                {submitted ? (
                    <div className="text-center space-y-4">
                        <p className="text-green-400">
                            If that email is registered, a reset link has been sent. Check your inbox.
                        </p>
                        <Link to="/login" className="text-indigo-400 hover:text-indigo-300 text-sm">
                            Back to sign in
                        </Link>
                    </div>
                ) : (
                    <form onSubmit={handleSubmit} className="space-y-4">
                        <div>
                            <label className="block text-sm text-gray-400 mb-1">Email address</label>
                            <input
                                type="email"
                                value={email}
                                onChange={e => setEmail(e.target.value)}
                                className="w-full bg-gray-700 text-white rounded-lg px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
                                placeholder="you@example.com"
                                required
                            />
                        </div>

                        {error && <p className="text-red-400 text-sm">{error}</p>}

                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-blue-800 text-white rounded-lg px-4 py-3 font-medium transition-colors"
                        >
                            {loading ? 'Sending...' : 'Send reset link'}
                        </button>

                        <p className="text-gray-400 text-sm text-center">
                            <Link to="/login" className="text-indigo-400 hover:text-indigo-300">
                                Back to sign in
                            </Link>
                        </p>
                    </form>
                )}
            </div>
        </div>
    );
}
