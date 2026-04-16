import { useEffect, useMemo, useState } from 'react';
import { fetchEnergyCost, getFacilityData } from '../api';
import type { EnergyCostResult } from '../utilities/apiUtils'

const HOURS_OPTIONS = [
    { label: '24h', value: 24 },
    { label: '7 Days', value: 168 },
    { label: '30 Days', value: 720 },
    { label: '90 Days', value: 2160 },
];

export default function EnergyCost() {
    const [reduction, setReduction] = useState(10);
    const [hours, setHours] = useState(720);
    const [facilityId, setFacilityId] = useState<string | null>(null);
    const [mainFacilityId, setMainFacilityId] = useState<string | null>(null);
    const [facilities, setFacilities] = useState<{ facility_id: string; name: string; ratePerKwh: number }[]>([]);
    const [result, setResult] = useState<EnergyCostResult | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        async function loadFacilities() {
            try {
                const data = await getFacilityData();
                const list = (data?.facilities ?? []) as { facility_id: string; name: string; ratePerKwh?: number }[];
                setFacilities(list.map(f => ({ facility_id: f.facility_id, name: f.name, ratePerKwh: Number(f.ratePerKwh ?? 0.12) })));
                const mainId = (data?.main_facility_id ?? null) as string | null;
                setMainFacilityId(mainId);
                if (list.length > 0) {
                    const hasMain = !!mainId && list.some(f => f.facility_id === mainId);
                    setFacilityId(hasMain ? mainId : list[0].facility_id);
                }
            } catch {
                // Energy cost analysis can still render; user will see empty facilities dropdown.
                setFacilities([]);
                setMainFacilityId(null);
                setFacilityId(null);
            }
        }

        void loadFacilities();
    }, []);

    const selectedFacility = useMemo(
        () => facilities.find(f => f.facility_id === facilityId) ?? null,
        [facilities, facilityId]
    );

    async function handleAnalyse() {
        setLoading(true);
        setError(null);
        try {
            const data = await fetchEnergyCost(reduction, hours, facilityId);
            setResult(data);
        } catch {
            setError('Failed to run analysis');
        } finally {
            setLoading(false);
        }
    }

    return (
        <div className="p-6 space-y-6">
        <div>
            <h1 className="text-2xl font-bold text-white">Energy Cost Analysis</h1>
            <p className="text-gray-400 text-sm mt-1">Estimate savings from reducing energy consumption</p>
        </div>

        {/* Controls */}
        <div className="bg-gray-800 rounded-xl p-5 space-y-5">
            {!mainFacilityId && (
                <div className="rounded-lg border border-amber-700/70 bg-amber-900/20 px-4 py-3 text-sm text-amber-200">
                    <p className="font-semibold">No main facility is set.</p>
                    <p className="text-amber-200/90 mt-1">
                        Please go to the Facility Dashboard and click <span className="font-semibold">“Make this my main facility”</span> so Energy Cost defaults correctly.
                    </p>
                </div>
            )}

            {/* Facility selector */}
            <div>
                <label className="block text-xs text-gray-400 mb-2">Facility</label>
                <div className="flex items-center gap-3 flex-wrap">
                    <select
                        value={facilityId ?? ''}
                        onChange={(e) => setFacilityId(e.target.value)}
                        className="bg-gray-700 text-white rounded-lg px-3 py-2 text-sm w-72 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        disabled={facilities.length === 0}
                    >
                        {facilities.length === 0 ? (
                            <option value="">No facilities found</option>
                        ) : (
                            facilities.map(f => (
                                <option key={f.facility_id} value={f.facility_id}>
                                    {f.name}{mainFacilityId === f.facility_id ? ' (Main)' : ''}
                                </option>
                            ))
                        )}
                    </select>

                    <div className="flex items-center gap-2">
                        <span className="text-gray-400 text-xs">Rate:</span>
                        <span className="text-white text-sm font-semibold">${(selectedFacility?.ratePerKwh ?? 0.12).toFixed(2)}</span>
                        <span className="text-gray-500 text-xs">/kWh</span>
                    </div>
                </div>
            </div>

            {/* Reduction slider */}
            <div>
            <label className="block text-xs text-gray-400 mb-2">
                Consumption reduction: <span className="text-white font-semibold">{reduction}%</span>
            </label>
            <input
                type="range"
                min={1}
                max={50}
                value={reduction}
                onChange={(e) => setReduction(parseInt(e.target.value))}
                className="w-full accent-indigo-500"
            />
            <div className="flex justify-between text-xs text-gray-500 mt-1">
                <span>1%</span>
                <span>50%</span>
            </div>
            </div>

            {/* Time period */}
            <div>
            <label className="block text-xs text-gray-400 mb-2">Time period</label>
            <div className="flex gap-2 flex-wrap">
                {HOURS_OPTIONS.map((h) => (
                <button
                    key={h.value}
                    onClick={() => setHours(h.value)}
                    className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                    hours === h.value
                        ? 'bg-indigo-600 text-white'
                        : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                    }`}
                >
                    {h.label}
                </button>
                ))}
            </div>
            </div>

            {error && <p className="text-red-400 text-sm">{error}</p>}

            <button
            onClick={handleAnalyse}
            disabled={loading}
            className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white px-5 py-2 rounded-lg text-sm font-medium transition-colors"
            >
            {loading ? 'Analysing...' : 'Run Analysis'}
            </button>
        </div>

        {/* Results */}
        {result && (
            <div className="space-y-4">

            {/* Summary cards */}
            <div className="grid grid-cols-3 gap-4">
                <div className="bg-gray-800 rounded-xl p-4 text-center">
                <p className="text-xs text-gray-400 mb-1">Current Cost</p>
                <p className="text-2xl font-bold text-white">${result.totalCurrentCost.toFixed(2)}</p>
                </div>
                <div className="bg-gray-800 rounded-xl p-4 text-center">
                <p className="text-xs text-gray-400 mb-1">Projected Cost</p>
                <p className="text-2xl font-bold text-indigo-400">${result.totalProjectedCost.toFixed(2)}</p>
                </div>
                <div className="bg-gray-800 rounded-xl p-4 text-center">
                <p className="text-xs text-gray-400 mb-1">Total Saving</p>
                <p className="text-2xl font-bold text-green-400">${result.totalSaving.toFixed(2)}</p>
                </div>
            </div>

            {/* AI narrative */}
            <div className="bg-gray-800 rounded-xl p-5">
                <div className="flex items-center gap-2 mb-3">
                <span className="text-lg">🤖</span>
                <h2 className="text-sm font-semibold text-white">AI Analysis</h2>
                <span className="text-xs text-gray-500 bg-gray-700 px-2 py-0.5 rounded-full">AI</span>
                </div>
                <p className="text-gray-300 text-sm leading-relaxed">{result.narrative}</p>
            </div>

            {/* Device breakdown */}
            <div className="bg-gray-800 rounded-xl p-5">
                <h2 className="text-sm font-semibold text-white mb-4">Device Breakdown</h2>
                <div className="overflow-x-auto">
                <table className="w-full text-sm">
                    <thead>
                    <tr className="text-gray-400 text-xs border-b border-gray-700">
                        <th className="text-left pb-2">Device</th>
                        <th className="text-right pb-2">Avg Watts</th>
                        <th className="text-right pb-2">Current Cost</th>
                        <th className="text-right pb-2">Projected Cost</th>
                        <th className="text-right pb-2">Saving</th>
                    </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-700/50">
                    {result.devices
                        .sort((a, b) => b.saving - a.saving)
                        .map((d) => (
                        <tr key={d.device} className="text-gray-300">
                            <td className="py-2">{d.device}</td>
                            <td className="text-right py-2">{d.avg_watts}W</td>
                            <td className="text-right py-2">${d.current_cost.toFixed(2)}</td>
                            <td className="text-right py-2 text-indigo-400">${d.projected_cost.toFixed(2)}</td>
                            <td className="text-right py-2 text-green-400">${d.saving.toFixed(2)}</td>
                        </tr>
                        ))}
                    </tbody>
                </table>
                </div>
            </div>
            </div>
        )}
        </div>
    );
}