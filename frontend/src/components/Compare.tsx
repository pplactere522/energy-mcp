import { useState, useEffect } from 'react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer
} from 'recharts';
import { fetchCompareReadings, getFacilityData } from '../api';
import type { CompareData } from '../utilities/apiUtils';
import ChatWindow from './ChatWindow';
import { CHART_FIELDS, CHART_HOURS_OPTIONS, CHART_LINE_COLORS } from '../utilities/chartUtils';

function mergeSeriesData(
  data: CompareData['data'],
  nameMap: Record<string, string>
): Record<string, string | number>[] {
    const allTimestamps = Array.from(
        new Set(Object.values(data).flatMap((rows) => rows.map((r) => r.timestamp)))
    ).sort();

    return allTimestamps.map((ts) => {
        const point: Record<string, string | number> = {
        timestamp: ts.replace(' ', 'T'),
        };
        for (const [deviceId, rows] of Object.entries(data)) {
        const name = nameMap[deviceId] ?? deviceId;
        const match = rows.find((r) => r.timestamp === ts);
        if (match) point[name] = match.value;
        }
        return point;
    });
}

export default function Compare() {
    // All devices for the uid — we'll derive from facility endpoint
    const [allDevices, setAllDevices] = useState<{ device_id: string; device_name: string }[]>([]);
    const [selectedIds, setSelectedIds] = useState<string[]>([]);
    const [field, setField] = useState('readings.voltage.a');
    const [hours, setHours] = useState(24);
    const [compareData, setCompareData] = useState<CompareData | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);    

    // Load device list from facility endpoint
    useEffect(() => {
        getFacilityData()
            .then((json) => setAllDevices(json.devices ?? []))
            .catch(() => setError('Failed to load devices'));
    }, []);

    function toggleDevice(id: string) {
        setSelectedIds((prev) => prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id]);
    }

    async function handleCompare() {
        if (selectedIds.length < 2) {
            setError('Select at least 2 devices');
            return;
        }  
        setError(null);
        setLoading(true);
        try {
            const result = await fetchCompareReadings(selectedIds, field, hours);
            setCompareData(result);
        } catch {
            setError('Failed to fetch comparison data')
        } finally {
            setLoading(false);
        }
    }

    const chartData = compareData ?
        mergeSeriesData(compareData.data, compareData.nameMap) 
        : [];

    const deviceNames = compareData
        ? Object.values(compareData.nameMap)
        : [];

    return (
        <div className="p-6 space-y-6 stagger">
        <h1 className="text-2xl font-bold text-white">Device Comparison</h1>

        {/* Controls */}
        <div className="bg-gray-800 rounded-xl p-5 space-y-4">

            {/* Field + Time Range */}
            <div className="flex flex-wrap gap-4">
            <div>
                <label className="block text-xs text-gray-400 mb-1">Field</label>
                <select
                value={field}
                onChange={(e) => setField(e.target.value)}
                className="bg-gray-700 text-white rounded-lg px-3 py-2 text-sm"
                >
                {CHART_FIELDS.map((f) => (
                    <option key={f.value} value={f.value}>{f.label}</option>
                ))}
                </select>
            </div>

            <div>
                <label className="block text-xs text-gray-400 mb-1">Time Range</label>
                <div className="flex gap-2">
                {CHART_HOURS_OPTIONS.map((h) => (
                    <button
                    key={h.value}
                    onClick={() => setHours(h.value)}
                    className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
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
            </div>

            {/* Device picker */}
            <div>
            <label className="block text-xs text-gray-400 mb-2">
                Devices <span className="text-gray-500">(select 2–10)</span>
            </label>
            <div className="flex flex-wrap gap-2">
                {allDevices.map((d) => {
                const selected = selectedIds.includes(d.device_id);
                return (
                    <button
                    key={d.device_id}
                    onClick={() => toggleDevice(d.device_id)}
                    className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
                        selected
                        ? 'bg-indigo-600 border-indigo-500 text-white'
                        : 'bg-gray-700 border-gray-600 text-gray-300 hover:bg-gray-600'
                    }`}
                    >
                    {d.device_name}
                    </button>
                );
                })}
            </div>
            </div>

            {error && <p className="text-red-400 text-sm">{error}</p>}

            <button
            onClick={handleCompare}
            disabled={loading || selectedIds.length < 2}
            className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white px-5 py-2 rounded-lg text-sm font-medium transition-colors"
            >
            {loading ? 'Loading...' : 'Compare'}
            </button>
        </div>

        {/* Chart */}
        {chartData.length > 0 && (
            <div className="bg-gray-800 rounded-xl p-5">
            <h2 className="text-sm font-medium text-gray-400 mb-4">
                {CHART_FIELDS.find((f) => f.value === field)?.label} — last {hours}h
            </h2>
            <ResponsiveContainer width="100%" height={400}>
                <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--chart-grid)" />
                <XAxis
                    dataKey="timestamp"
                    tick={{ fill: 'var(--chart-axis)', fontSize: 11 }}
                    tickFormatter={(val) =>
                    new Date(val).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    }
                />
                <YAxis tick={{ fill: 'var(--chart-axis)', fontSize: 11 }} />
                <Tooltip
                    contentStyle={{
                        backgroundColor: 'var(--chart-tooltip-bg)',
                        border: '1px solid var(--chart-tooltip-border)',
                        borderRadius: '10px'
                    }}
                    labelStyle={{ color: 'var(--chart-tooltip-text)' }}
                    labelFormatter={(val) => new Date(val).toLocaleString()}
                />
                <Legend wrapperStyle={{ color: 'var(--chart-axis)' }} />
                {deviceNames.map((name, i) => (
                    <Line
                    key={name}
                    type="monotone"
                    dataKey={name}
                    stroke={CHART_LINE_COLORS[i % CHART_LINE_COLORS.length]}
                    dot={false}
                    strokeWidth={2}
                    />
                ))}
                </LineChart>
            </ResponsiveContainer>
            </div>
        )}

        {compareData && chartData.length === 0 && (
            <p className="text-gray-400 text-sm">No data found for the selected devices and time range.</p>
        )}

        {/* Chat Window */}
        <ChatWindow context={compareData ? {
            page: 'compare',
        } : undefined}/>
        </div>
    );    
}