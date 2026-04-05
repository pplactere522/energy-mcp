import { useState } from 'react';
import { fetchDeviceHealthScores } from '../api';
import type { DeviceHealthScore } from '../utilities/DeviceData';
import HealthBadge from './HealthBadge';

export default function Health() {
    const [healthScores, setHealthScores] = useState<DeviceHealthScore[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function loadHealthScores() {
        setLoading(true);
        setError(null);
        try {
            const result = await fetchDeviceHealthScores();
            setHealthScores(result.scores);
         } catch {
            setError('Failed to load health scores.');
         } finally {
            setLoading(false);
         }
    }

    return (
        <div className="p-6 space-y-6 stagger">
        <div className="flex items-center justify-between">
            <div>
            <h1 className="text-2xl font-bold text-white">Device Health</h1>
            <p className="text-gray-400 text-sm mt-1">AI-generated health scores based on anomaly trends</p>
            </div>
            <button
            onClick={loadHealthScores}
            disabled={loading}
            className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
            >
            {loading ? 'Analysing...' : healthScores.length > 0 ? '↻ Refresh' : 'Generate Scores'}
            </button>
        </div>

        {error && <p className="text-red-400 text-sm">{error}</p>}

        {loading && (
            <div className="space-y-3">
            {[...Array(5)].map((_, i) => (
                <div key={i} className="bg-gray-800 rounded-xl p-5 animate-pulse">
                <div className="h-3 bg-gray-700 rounded w-1/4 mb-3" />
                <div className="h-3 bg-gray-700 rounded w-3/4" />
                </div>
            ))}
            </div>
        )}

        {!loading && healthScores.length === 0 && !error && (
            <div className="bg-gray-800 rounded-xl p-10 text-center">
            <p className="text-4xl mb-3">🏥</p>
            <p className="text-gray-400 text-sm">Click "Generate Scores" to analyse all devices.</p>
            </div>
        )}

        {!loading && healthScores.length > 0 && (
            <div className="space-y-3">
            {healthScores
                .sort((a, b) => a.score - b.score) // worst first
                .map((d) => (
                <div key={d.device} className="bg-gray-800 rounded-xl p-5 flex items-start gap-4">
                    <div className="pt-0.5">
                    <HealthBadge score={d.score} />
                    </div>
                    <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3 mb-1">
                        <span className="text-white font-medium text-sm">{d.device}</span>
                        <span className={`text-xs font-bold ${
                        d.score >= 8 ? 'text-green-400' : d.score >= 5 ? 'text-amber-400' : 'text-red-400'
                        }`}>
                        {d.score >= 8 ? 'Healthy' : d.score >= 5 ? 'Monitor' : 'Critical'}
                        </span>
                    </div>
                    <p className="text-gray-400 text-sm leading-relaxed">{d.reason}</p>
                    </div>
                </div>
                ))}
            </div>
        )}
        </div>
    );
}