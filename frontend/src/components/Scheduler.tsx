import ChatWindow from './ChatWindow.tsx';
import { useState, useEffect } from 'react';
import {
    getFacilityData,
  fetchAlerts, createAlert, deleteAlert,
  fetchSmartAlerts, createSmartAlert, deleteSmartAlert,
  fetchScheduledReports, createScheduledReport, deleteScheduledReport,
} from '../api';
import type { AlertConfig, SmartAlertConfig, ScheduledReportConfig } from '../utilities/apiUtils.ts';

const ALERT_TYPES = [
  { value: 'peak_demand',      label: 'Peak Demand',       hasThreshold: true,  unit: 'W' },
  { value: 'predicted_demand', label: 'Predicted Demand',  hasThreshold: true,  unit: 'W' },
  { value: 'pq',               label: 'Power Quality',     hasThreshold: true,  unit: 'events' },
  { value: 'waveform',         label: 'Waveform Event',    hasThreshold: false, unit: '' },
  { value: 'wages',            label: 'WAGES Leak',        hasThreshold: true,  unit: 'A' },
];

const REPORT_TYPES = [
  { value: 'jsreport',  label: 'JS Report' },
  { value: 'billing',   label: 'Billing Report' },
  { value: 'csuite',    label: 'C-Suite Report' },
];

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const EMPTY_ALERT = {
  deviceIds: [] as string[],
  alert_type: 'peak_demand',
  threshold: undefined as number | undefined,
  email: '',
};

const EMPTY_SMART_ALERT = {
  deviceIds: [] as string[],
  alert_type: 'peak_demand',
  threshold: undefined as number | undefined,
  email: '',
};

const EMPTY_REPORT = {
  report_type: 'jsreport',
  frequency: 'weekly' as 'daily' | 'weekly',
  day_of_week: 1,
  send_time: '08:00',
  email: '',
};


export default function Scheduler() {
    const [alerts, setAlerts] = useState<AlertConfig[]>([]);
    const [reports, setReports] = useState<ScheduledReportConfig[]>([]);
    const [devices, setDevices] = useState<{ device_id: string; device_name: string }[]>([]);
    const [smartAlerts, setSmartAlerts] = useState<SmartAlertConfig[]>([]);

    const [showAlertForm, setShowAlertForm] = useState(false);
    const [showReportForm, setShowReportForm] = useState(false);
    const [showSmartAlertForm, setShowSmartAlertForm] = useState(false);
    const [alertForm, setAlertForm] = useState(EMPTY_ALERT);
    const [reportForm, setReportForm] = useState(EMPTY_REPORT);
    const [smartAlertForm, setSmartAlertForm] = useState(EMPTY_SMART_ALERT);

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        loadData();
    }, []);

    async function loadData() {
        try {
            const [alertsRes, reportsRes, facilityRes, smartAlertsRes] = await Promise.all([
                fetchAlerts(),
                fetchScheduledReports(),
                getFacilityData(),
                fetchSmartAlerts(),
            ]);
            setAlerts(alertsRes.alerts);
            setReports(reportsRes.reports);
            setDevices(facilityRes.devices ?? []);
            setSmartAlerts(smartAlertsRes.smartAlerts);
        } catch {
            setError('Failed to load scheduler data');
        }
    }

    async function handleCreateAlert() {
        if (!alertForm.deviceIds.length || !alertForm.email) {
        setError('Select at least one device and enter an email');
        return;
        }
        setLoading(true);
        setError(null);
        try {
            await createAlert({
                deviceIds: alertForm.deviceIds,
                alert_type: alertForm.alert_type,
                threshold: alertForm.threshold,
                email: alertForm.email,                
            });
            setAlertForm(EMPTY_ALERT);
            setShowAlertForm(false);
            await loadData();
        } catch {
            setError('Failed to create alert');
        } finally {
            setLoading(false);
        }
    }    

    async function handleDeleteAlert(id: number) {
        try {
            await deleteAlert(id);
            setAlerts(prev => prev.filter(a => a.id !== id));
        } catch {

        }
    }
    
    async function handleCreateReport() {
        if (!reportForm.email) {
        setError('Email is required');
        return;
        }
        setLoading(true);
        setError(null);
        try {
        await createScheduledReport(reportForm);
        setReportForm(EMPTY_REPORT);
        setShowReportForm(false);
        await loadData();
        } catch {
        setError('Failed to create scheduled report');
        } finally {
        setLoading(false);
        }
    }

    async function handleDeleteReport(id: number) {
    
        try {
            await deleteScheduledReport(id);
            setReports(prev => prev.filter(r => r.id !== id));
        } catch {
            setError('Failed to delete scheduled report');
        }
    }

    async function handleCreateSmartAlert() {
        if (!smartAlertForm.deviceIds.length || !smartAlertForm.email) {
            setError('Select at least one device and enter an email');
            return;
        }
        setLoading(true);
        setError(null);
        try {
            await createSmartAlert({
                deviceIds: smartAlertForm.deviceIds,
                alert_type: smartAlertForm.alert_type,
                threshold: smartAlertForm.threshold,
                email: smartAlertForm.email,
            });
            setSmartAlertForm(EMPTY_SMART_ALERT);
            setShowSmartAlertForm(false);
            await loadData();
        } catch {
            setError('Failed to create smart alert');
        } finally {
            setLoading(false);
        }
    }

    async function handleDeleteSmartAlert(id: number) {
        try {
            await deleteSmartAlert(id);
            setSmartAlerts(prev => prev.filter(a => a.id !== id));
        } catch {
            setError('Failed to delete smart alert');
        }
    }


    const selectedAlertType = ALERT_TYPES.find(t => t.value === alertForm.alert_type);
    return (
        <div className="p-6 space-y-8">
        <div>
            <h1 className="text-2xl font-bold text-white">Scheduler</h1>
            <p className="text-gray-400 text-sm mt-1">Configure alerts and scheduled reports</p>
        </div>

        {error && <p className="text-red-400 text-sm">{error}</p>}

        {/* ── Alerts Section ── */}
        <div className="space-y-4">
            <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">⚠️ Alerts</h2>
            <button
                onClick={() => { setShowAlertForm(true); setError(null); }}
                className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
            >
                + Add Alert
            </button>
            </div>

            {/* Alert form */}
            {showAlertForm && (
            <div className="bg-gray-800 rounded-xl p-5 space-y-4 border border-indigo-500/30">
                <h3 className="text-sm font-semibold text-white">New Alert</h3>

                <div className="grid grid-cols-2 gap-4">
                <div>
                    <label className="block text-xs text-gray-400 mb-2">
                        Devices <span className="text-gray-500">(select one or more)</span>
                    </label>
                    <div className="flex flex-wrap gap-2">
                        {devices.map(d => {
                        const selected = alertForm.deviceIds.includes(d.device_id);
                        return (
                            <button
                            key={d.device_id}
                            type="button"
                            onClick={() => setAlertForm(prev => ({
                                ...prev,
                                deviceIds: selected
                                ? prev.deviceIds.filter(id => id !== d.device_id)
                                : [...prev.deviceIds, d.device_id]
                            }))}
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

                <div>
                    <label className="block text-xs text-gray-400 mb-1">Alert Type</label>
                    <select
                    value={alertForm.alert_type}
                    onChange={e => setAlertForm(prev => ({ ...prev, alert_type: e.target.value }))}
                    className="w-full bg-gray-700 text-white rounded-lg px-3 py-2 text-sm"
                    >
                    {ALERT_TYPES.map(t => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                    </select>
                </div>

                {selectedAlertType?.hasThreshold && (
                    <div>
                    <label className="block text-xs text-gray-400 mb-1">
                        Threshold ({selectedAlertType.unit})
                    </label>
                    <input
                        type="number"
                        value={alertForm.threshold ?? ''}
                        onChange={e => setAlertForm(prev => ({ ...prev, threshold: parseFloat(e.target.value) }))}
                        className="w-full bg-gray-700 text-white rounded-lg px-3 py-2 text-sm"
                        placeholder={`e.g. 5000`}
                    />
                    </div>
                )}

                <div>
                    <label className="block text-xs text-gray-400 mb-1">Email</label>
                    <input
                    type="email"
                    value={alertForm.email}
                    onChange={e => setAlertForm(prev => ({ ...prev, email: e.target.value }))}
                    className="w-full bg-gray-700 text-white rounded-lg px-3 py-2 text-sm"
                    placeholder="you@example.com"
                    />
                </div>
                </div>

                <div className="flex gap-2">
                <button
                    onClick={handleCreateAlert}
                    disabled={loading}
                    className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
                >
                    {loading ? 'Saving...' : 'Save Alert'}
                </button>
                <button
                    onClick={() => { setShowAlertForm(false); setAlertForm(EMPTY_ALERT); }}
                    className="bg-gray-700 hover:bg-gray-600 text-gray-300 px-4 py-2 rounded-lg text-sm font-medium transition-colors"
                >
                    Cancel
                </button>
                </div>
            </div>
            )}

            {/* Alert list */}
            {alerts.length === 0 && !showAlertForm && (
            <div className="bg-gray-800 rounded-xl p-8 text-center">
                <p className="text-gray-500 text-sm">No alerts configured. Click "Add Alert" to get started.</p>
            </div>
            )}

            {alerts.map(alert => {
            // const device = devices.find(d => d.device_id === alert.device_id);
            const deviceNames = alert.device_id
            .split(',')
            .map(id => devices.find(d => d.device_id === id)?.device_name ?? id)
            .join(', ');            
            const type = ALERT_TYPES.find(t => t.value === alert.alert_type);
            return (
                <div key={alert.id} className="bg-gray-800 rounded-xl p-4 flex items-center justify-between">
                <div className="space-y-1">
                    <div className="flex items-center gap-2">
                    <span className="text-white text-sm font-medium">{deviceNames}</span>
                    <span className="text-xs bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 px-2 py-0.5 rounded-full">
                        {type?.label ?? alert.alert_type}
                    </span>
                    </div>
                    <p className="text-gray-400 text-xs">
                    {type?.hasThreshold && alert.threshold ? `Threshold: ${alert.threshold} ${type.unit} · ` : ''}
                    Email: {alert.email}
                    </p>
                </div>
                <button
                    onClick={() => handleDeleteAlert(alert.id!)}
                    className="text-gray-500 hover:text-red-400 transition-colors text-sm"
                >
                    ✕
                </button>
                </div>
            );
            })}
        </div>

        {/* ── Smart Alerts Section ── */}
        <div className="space-y-4">
            <div className="flex items-center justify-between">
                <div>
                    <h2 className="text-lg font-semibold text-white">🤖 Smart Alerts</h2>
                    <p className="text-gray-400 text-xs mt-0.5">AI-generated personalized notifications with explanations and recommendations</p>
                </div>
                <button
                    onClick={() => { setShowSmartAlertForm(true); setError(null); }}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
                >
                    + Add Smart Alert
                </button>
            </div>

            {/* Smart Alert form */}
            {showSmartAlertForm && (
            <div className="bg-gray-800 rounded-xl p-5 space-y-4 border border-indigo-500/30">
                <h3 className="text-sm font-semibold text-white">New Smart Alert</h3>
                <p className="text-xs text-indigo-300">When triggered, OpenAI will generate a personalized explanation and recommendations for this alert.</p>

                <div className="grid grid-cols-2 gap-4">
                <div>
                    <label className="block text-xs text-gray-400 mb-2">
                        Devices <span className="text-gray-500">(select one or more)</span>
                    </label>
                    <div className="flex flex-wrap gap-2">
                        {devices.map(d => {
                        const selected = smartAlertForm.deviceIds.includes(d.device_id);
                        return (
                            <button
                            key={d.device_id}
                            type="button"
                            onClick={() => setSmartAlertForm(prev => ({
                                ...prev,
                                deviceIds: selected
                                ? prev.deviceIds.filter(id => id !== d.device_id)
                                : [...prev.deviceIds, d.device_id]
                            }))}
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

                <div>
                    <label className="block text-xs text-gray-400 mb-1">Alert Type</label>
                    <select
                        value={smartAlertForm.alert_type}
                        onChange={e => setSmartAlertForm(prev => ({ ...prev, alert_type: e.target.value }))}
                        className="w-full bg-gray-700 text-white rounded-lg px-3 py-2 text-sm"
                    >
                        {ALERT_TYPES.map(t => (
                            <option key={t.value} value={t.value}>{t.label}</option>
                        ))}
                    </select>
                </div>

                {ALERT_TYPES.find(t => t.value === smartAlertForm.alert_type)?.hasThreshold && (
                    <div>
                        <label className="block text-xs text-gray-400 mb-1">
                            Threshold ({ALERT_TYPES.find(t => t.value === smartAlertForm.alert_type)?.unit})
                        </label>
                        <input
                            type="number"
                            value={smartAlertForm.threshold ?? ''}
                            onChange={e => setSmartAlertForm(prev => ({ ...prev, threshold: parseFloat(e.target.value) }))}
                            className="w-full bg-gray-700 text-white rounded-lg px-3 py-2 text-sm"
                            placeholder="e.g. 5000"
                        />
                    </div>
                )}

                <div>
                    <label className="block text-xs text-gray-400 mb-1">Email</label>
                    <input
                        type="email"
                        value={smartAlertForm.email}
                        onChange={e => setSmartAlertForm(prev => ({ ...prev, email: e.target.value }))}
                        className="w-full bg-gray-700 text-white rounded-lg px-3 py-2 text-sm"
                        placeholder="you@example.com"
                    />
                </div>
                </div>

                <div className="flex gap-2">
                <button
                    onClick={handleCreateSmartAlert}
                    disabled={loading}
                    className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
                >
                    {loading ? 'Saving...' : 'Save Smart Alert'}
                </button>
                <button
                    onClick={() => { setShowSmartAlertForm(false); setSmartAlertForm(EMPTY_SMART_ALERT); }}
                    className="bg-gray-700 hover:bg-gray-600 text-gray-300 px-4 py-2 rounded-lg text-sm font-medium transition-colors"
                >
                    Cancel
                </button>
                </div>
            </div>
            )}

            {/* Smart Alert list */}
            {smartAlerts.length === 0 && !showSmartAlertForm && (
            <div className="bg-gray-800 rounded-xl p-8 text-center">
                <p className="text-gray-500 text-sm">No smart alerts configured. Click "Add Smart Alert" to get started.</p>
            </div>
            )}

            {smartAlerts.map(alert => {
            const deviceNames = (alert.device_id ?? '')
                .split(',')
                .map(id => devices.find(d => d.device_id === id)?.device_name ?? id)
                .join(', ');
            const type = ALERT_TYPES.find(t => t.value === alert.alert_type);
            return (
                <div key={alert.id} className="bg-gray-800 rounded-xl p-4 flex items-center justify-between border border-indigo-500/10">
                <div className="space-y-1">
                    <div className="flex items-center gap-2">
                    <span className="text-white text-sm font-medium">{deviceNames}</span>
                    <span className="text-xs bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 px-2 py-0.5 rounded-full">
                        {type?.label ?? alert.alert_type}
                    </span>
                    <span className="text-xs bg-purple-600/20 text-purple-400 border border-purple-500/30 px-2 py-0.5 rounded-full">
                        🤖 AI
                    </span>
                    </div>
                    <p className="text-gray-400 text-xs">
                    {type?.hasThreshold && alert.threshold ? `Threshold: ${alert.threshold} ${type.unit} · ` : ''}
                    Email: {alert.email}
                    </p>
                </div>
                <button
                    onClick={() => handleDeleteSmartAlert(alert.id!)}
                    className="text-gray-500 hover:text-red-400 transition-colors text-sm"
                >
                    ✕
                </button>
                </div>
            );
            })}
        </div>

        {/* ── Scheduled Reports Section ── */}
        <div className="space-y-4">
            <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">📋 Scheduled Reports</h2>
            <button
                onClick={() => { setShowReportForm(true); setError(null); }}
                className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
            >
                + Add Schedule
            </button>
            </div>

            {/* Report form */}
            {showReportForm && (
            <div className="bg-gray-800 rounded-xl p-5 space-y-4 border border-indigo-500/30">
                <h3 className="text-sm font-semibold text-white">New Scheduled Report</h3>

                <div className="grid grid-cols-2 gap-4">
                <div>
                    <label className="block text-xs text-gray-400 mb-1">Report Type</label>
                    <select
                    value={reportForm.report_type}
                    onChange={e => setReportForm(prev => ({ ...prev, report_type: e.target.value }))}
                    className="w-full bg-gray-700 text-white rounded-lg px-3 py-2 text-sm"
                    >
                    {REPORT_TYPES.map(r => (
                        <option key={r.value} value={r.value}>{r.label}</option>
                    ))}
                    </select>
                </div>

                <div>
                    <label className="block text-xs text-gray-400 mb-1">Frequency</label>
                    <div className="flex gap-2">
                    {(['daily', 'weekly'] as const).map(f => (
                        <button
                        key={f}
                        onClick={() => setReportForm(prev => ({ ...prev, frequency: f }))}
                        className={`px-3 py-2 rounded-lg text-sm font-medium capitalize transition-colors ${
                            reportForm.frequency === f
                            ? 'bg-indigo-600 text-white'
                            : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                        }`}
                        >
                        {f}
                        </button>
                    ))}
                    </div>
                </div>

                {reportForm.frequency === 'weekly' && (
                    <div>
                    <label className="block text-xs text-gray-400 mb-1">Day of Week</label>
                    <select
                        value={reportForm.day_of_week}
                        onChange={e => setReportForm(prev => ({ ...prev, day_of_week: parseInt(e.target.value) }))}
                        className="w-full bg-gray-700 text-white rounded-lg px-3 py-2 text-sm"
                    >
                        {DAYS.map((day, i) => (
                        <option key={i} value={i}>{day}</option>
                        ))}
                    </select>
                    </div>
                )}

                <div>
                    <label className="block text-xs text-gray-400 mb-1">Send Time</label>
                    <input
                    type="time"
                    value={reportForm.send_time}
                    onChange={e => setReportForm(prev => ({ ...prev, send_time: e.target.value }))}
                    className="bg-gray-700 text-white rounded-lg px-3 py-2 text-sm"
                    />
                </div>

                <div>
                    <label className="block text-xs text-gray-400 mb-1">Email</label>
                    <input
                    type="email"
                    value={reportForm.email}
                    onChange={e => setReportForm(prev => ({ ...prev, email: e.target.value }))}
                    className="w-full bg-gray-700 text-white rounded-lg px-3 py-2 text-sm"
                    placeholder="you@example.com"
                    />
                </div>
                </div>

                <div className="flex gap-2">
                <button
                    onClick={handleCreateReport}
                    disabled={loading}
                    className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
                >
                    {loading ? 'Saving...' : 'Save Schedule'}
                </button>
                <button
                    onClick={() => { setShowReportForm(false); setReportForm(EMPTY_REPORT); }}
                    className="bg-gray-700 hover:bg-gray-600 text-gray-300 px-4 py-2 rounded-lg text-sm font-medium transition-colors"
                >
                    Cancel
                </button>
                </div>
            </div>
            )}

            {/* Report list */}
            {reports.length === 0 && !showReportForm && (
            <div className="bg-gray-800 rounded-xl p-8 text-center">
                <p className="text-gray-500 text-sm">No scheduled reports. Click "Add Schedule" to get started.</p>
            </div>
            )}

            {reports.map(report => {
            const type = REPORT_TYPES.find(r => r.value === report.report_type);
            return (
                <div key={report.id} className="bg-gray-800 rounded-xl p-4 flex items-center justify-between">
                <div className="space-y-1">
                    <div className="flex items-center gap-2">
                    <span className="text-white text-sm font-medium">{type?.label ?? report.report_type}</span>
                    <span className="text-xs bg-green-600/20 text-green-400 border border-green-500/30 px-2 py-0.5 rounded-full capitalize">
                        {report.frequency}
                    </span>
                    </div>
                    <p className="text-gray-400 text-xs">
                    {report.frequency === 'weekly' ? `Every ${DAYS[report.day_of_week]} at ` : 'Daily at '}
                    {report.send_time} · {report.email}
                    </p>
                </div>
                <button
                    onClick={() => handleDeleteReport(report.id!)}
                    className="text-gray-500 hover:text-red-400 transition-colors text-sm"
                >
                    ✕
                </button>
                </div>
            );
            })}
        </div>
        {/* Chat Window */}
        <ChatWindow context= { undefined } />         
        </div>
    );
}