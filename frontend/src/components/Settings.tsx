import { useEffect, useState } from 'react';
import { useAuth } from '../AuthContext';
import { useNavigate } from 'react-router-dom';
import ChatWindow from './ChatWindow.tsx';
import { saveSettings, loadSettings, fetchDigestSubscription, saveDigestSubscription, cancelDigestSubscription } from '../api';
import { useTheme, type Theme } from '../ThemeContext';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

type AIModel = 'openai' | 'ollama'

export default function Settings() {
    const { user, logout } = useAuth();
    const navigate = useNavigate();
    const { theme, setTheme } = useTheme();
    
    //Profile
    const [name, setName] = useState(user?.username || '');
    const [email, setEmail] = useState('');

    // Notifications
    const [notifyAnomalies, setNotifyAnomalies] = useState(true);
    const [notifyPQEvents, setNotifyPQEvents] = useState(true);
    const [notifyReports, setNotifyReports] = useState(false);
    
    // AI Model
    const [aiModel, setAiModel] = useState<AIModel>('openai');

    //Email
    const [sub, setSub] = useState<{ email: string; frequency: 'daily' | 'weekly'; dayOfWeek: number; sendTime: string } | null>(null);
    const [subForm, setSubForm] = useState({ email: '', frequency: 'weekly' as 'daily' | 'weekly', dayOfWeek: 1, sendTime: '08:00' });
    const [subLoading, setSubLoading] = useState(false);
    const [subMessage, setSubMessage] = useState<string | null>(null);

    useEffect(() => {
        fetchDigestSubscription().then(({ subscription }) => {
            if(subscription) {
                setSub(subscription);
                setSubForm(subscription);
            }
        });
    }, [])

    async function handleSubscribe() {
        setSubLoading(true);
        setSubMessage(null);
        try {
            await saveDigestSubscription(subForm);
            setSub(subForm);
            setSubMessage('Subscription saved!');            
        } catch {
            setSubMessage('Failed to save subscription.');
        } finally {
            setSubLoading(false);
        }
    }

    async function handleUnsubscribe() {
        setSubLoading(true);
        try {
            await cancelDigestSubscription();
            setSub(null);
            setSubMessage('Unsubscribed!');            
        } catch {
            setSubMessage('Failed to unsubscribe.');
        } finally {
            setSubLoading(false);
        }
    }

    // Save feedback
    const [saved, setSaved] = useState(false);
    
    useEffect(() => {
        const saved = loadSettings();
        if (saved) {
            setName(saved.name || user?.username || '');
            setEmail(saved.email || '');
            setNotifyAnomalies(saved.notifyAnomalies ?? true);
            setNotifyPQEvents(saved.notifyPQEvents ?? true);
            setNotifyReports(saved.notifyReports ?? false);
            setAiModel(saved.aiModel || 'openai');        
        }
    }, []);

    function handleSave() {
        // placeholder - wire to backend later
        saveSettings({
            name,
            email, 
            notifyAnomalies,
            notifyPQEvents,
            notifyReports,
            aiModel,
            theme,
        });
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
    }

    function handleLogout() {
        logout();
        navigate('/login');
    }


    return (
        <div className="max-w-2xl mx-auto px-6 py-8 space-y-6 stagger">
            <h1 className="text-2xl font-semibold text-white">Settings</h1>

            {/* User Profile */}
            <section className="bg-gray-800 border border-gray-700 rounded-xl p-6 space-y-4">
                <h2 className="text-white font-medium text-lg">User Profile</h2>
                <div>
                    <label className="block text-gray-400 text-sm mb-1">Username</label>
                    <input
                        type="text"
                        value={name}
                        onChange={e => setName(e.target.value)}
                        className="w-full bg-gray-700 text-white rounded-lg px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                </div>
                <div>
                    <label className="block text-gray-400 text-sm mb-1">Email</label>
                    <input
                        type="email"
                        value={email}
                        onChange={e => setEmail(e.target.value)}
                        placeholder="your@email.com"
                        className="w-full bg-gray-700 text-white rounded-lg px-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                </div>
            </section>


            {/* Notifications */}
            <section className="bg-gray-800 border border-gray-700 rounded-xl p-6 space-y-4">
                <h2 className="text-white font-medium text-lg">Notifications</h2>
                {[
                    { label: 'Anomaly alerts', desc: 'Notify when voltage or power factor anomalies are detected', value: notifyAnomalies, set: setNotifyAnomalies },
                    { label: 'Power quality events', desc: 'Notify on sags, swells, and interruptions', value: notifyPQEvents, set: setNotifyPQEvents },
                    { label: 'Report ready', desc: 'Notify when a generated report is available', value: notifyReports, set: setNotifyReports },
                ].map(({ label, desc, value, set }) => (
                    <div key={label} className="flex items-center justify-between">
                        <div>
                            <p className="text-white text-sm">{label}</p>
                            <p className="text-gray-500 text-xs mt-0.5">{desc}</p>
                        </div>
                        <button
                            onClick={() => set(!value)}
                            className={`w-11 h-6 rounded-full transition-colors relative ${value ? 'bg-blue-600' : 'bg-gray-600'}`}
                        >
                            <span className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${value ? 'left-6' : 'left-1'}`} />
                        </button>
                    </div>
                ))}
            </section>     


            {/* AI Model */}
            <section className="bg-gray-800 border border-gray-700 rounded-xl p-6 space-y-4">
                <h2 className="text-white font-medium text-lg">AI Model</h2>
                <p className="text-gray-500 text-xs">Select which model powers the chat assistant</p>
                <div className="grid grid-cols-2 gap-3">
                    {([
                        { value: 'openai', label: 'OpenAI', desc: 'GPT-4o-mini — fast, accurate' },
                        { value: 'ollama', label: 'Ollama', desc: 'Local model — private, offline' },
                    ] as { value: AIModel; label: string; desc: string }[]).map(opt => (
                        <button
                            key={opt.value}
                            onClick={() => setAiModel(opt.value)}
                            className={`p-4 rounded-lg border text-left transition-colors ${
                                aiModel === opt.value
                                    ? 'border-blue-500 bg-blue-600/10 text-white'
                                    : 'border-gray-600 text-gray-400 hover:border-gray-500'
                            }`}
                        >
                            <p className="font-medium text-sm">{opt.label}</p>
                            <p className="text-xs mt-1 text-gray-500">{opt.desc}</p>
                        </button>
                    ))}
                </div>
            </section>

            {/* Theme */}
            <section className="bg-gray-800 border border-gray-700 rounded-xl p-6 space-y-4">
                <h2 className="text-white font-medium text-lg">Appearance</h2>
                <p className="text-gray-500 text-xs">Themes update instantly across the app.</p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                    {([
                        { value: 'dark', label: 'Dark', swatch: '#0f172a' },
                        { value: 'darker', label: 'Darker', swatch: '#05070d' },
                        { value: 'slate', label: 'Slate', swatch: '#1f2937' },
                        { value: 'light', label: 'Light', swatch: '#f5f7fb' },
                        { value: 'oceanic', label: 'Oceanic', swatch: '#0b2a3a' },
                        { value: 'pastel', label: 'Pastel', swatch: '#f6f1f7' },
                        { value: 'contrast', label: 'High Contrast', swatch: '#000000' },
                        { value: 'hubbell', label: 'Hubbell', swatch: '#000001' },
                    ] as { value: Theme; label: string; swatch: string }[]).map(opt => (
                        <button
                            key={opt.value}
                            onClick={() => setTheme(opt.value)}
                            className={`flex items-center gap-2 px-4 py-2 rounded-lg border text-sm transition-colors ${
                                theme === opt.value
                                    ? 'border-blue-500 text-white'
                                    : 'border-gray-600 text-gray-400 hover:border-gray-500'
                            }`}
                        >
                            <span
                                className="w-4 h-4 rounded-full border border-gray-600"
                                style={{ backgroundColor: opt.swatch }}
                            />
                            {opt.label}
                        </button>
                    ))}
                </div>
            </section>  

            
            {/* Email Digest */}  
            <section className="bg-gray-800 border border-gray-700 rounded-xl p-6 space-y-4">
                
                <h2 className="text-sm font-semibold text-white">Email Digest</h2>

                {sub && (
                    <div className="bg-indigo-600/10 border border-indigo-500/30 rounded-lg px-4 py-3 text-sm text-indigo-300">
                    ✅ Active — sending {sub.frequency === 'daily' ? 'daily' : `every ${DAYS[sub.dayOfWeek]}`} at {sub.sendTime} to {sub.email}
                    </div>
                )}

                <div className="space-y-3">
                    <div>
                    <label className="block text-xs text-gray-400 mb-1">Email address</label>
                    <input
                        type="email"
                        value={subForm.email}
                        onChange={(e) => setSubForm(prev => ({ ...prev, email: e.target.value }))}
                        className="w-full bg-gray-700 text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        placeholder="you@example.com"
                    />
                    </div>

                    <div>
                    <label className="block text-xs text-gray-400 mb-1">Frequency</label>
                    <div className="flex gap-2">
                        {(['daily', 'weekly'] as const).map((f) => (
                        <button
                            key={f}
                            onClick={() => setSubForm(prev => ({ ...prev, frequency: f }))}
                            className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors capitalize ${
                            subForm.frequency === f
                                ? 'bg-indigo-600 text-white'
                                : 'bg-gray-700 text-gray-300 hover:bg-gray-600'
                            }`}
                        >
                            {f}
                        </button>
                        ))}
                    </div>
                    </div>

                    {subForm.frequency === 'weekly' && (
                    <div>
                        <label className="block text-xs text-gray-400 mb-1">Day of week</label>
                        <select
                        value={subForm.dayOfWeek}
                        onChange={(e) => setSubForm(prev => ({ ...prev, dayOfWeek: parseInt(e.target.value) }))}
                        className="bg-gray-700 text-white rounded-lg px-3 py-2 text-sm"
                        >
                        {DAYS.map((day, i) => (
                            <option key={i} value={i}>{day}</option>
                        ))}
                        </select>
                    </div>
                    )}

                    <div>
                    <label className="block text-xs text-gray-400 mb-1">Send time</label>
                    <input
                        type="time"
                        value={subForm.sendTime}
                        onChange={(e) => setSubForm(prev => ({ ...prev, sendTime: e.target.value }))}
                        className="bg-gray-700 text-white rounded-lg px-3 py-2 text-sm"
                    />
                    </div>
                </div>

                {subMessage && (
                    <p className={`text-sm ${subMessage.includes('Failed') ? 'text-red-400' : 'text-green-400'}`}>
                    {subMessage}
                    </p>
                )}

                <div className="flex gap-2">
                    <button
                    onClick={handleSubscribe}
                    disabled={subLoading}
                    className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
                    >
                    {sub ? 'Update' : 'Subscribe'}
                    </button>
                    {sub && (
                    <button
                        onClick={handleUnsubscribe}
                        disabled={subLoading}
                        className="bg-gray-700 hover:bg-gray-600 disabled:opacity-50 text-gray-300 px-4 py-2 rounded-lg text-sm font-medium transition-colors"
                    >
                        Unsubscribe
                    </button>
                    )}
                </div>                
            </section>




            {/* Account */}
            <section className="bg-gray-800 border border-gray-700 rounded-xl p-6 space-y-4">
                <h2 className="text-white font-medium text-lg">Account</h2>
                <div className="flex items-center justify-between">
                    <div>
                        <p className="text-white text-sm">Signed in as</p>
                        <p className="text-gray-400 text-xs mt-0.5">{user?.username}</p>
                    </div>
                    <button
                        onClick={handleLogout}
                        className="px-4 py-2 rounded-lg border border-red-500/50 text-red-400 hover:bg-red-500/10 text-sm transition-colors"
                    >
                        Sign Out
                    </button>
                </div>
            </section>

            {/* Save */}
            <div className="flex justify-end">
                <button
                    onClick={handleSave}
                    className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-2 rounded-lg text-sm font-medium transition-colors"
                >
                    {saved ? '✓ Saved' : 'Save Changes'}
                </button>
            </div>

            {/* Chat Window */}
            <ChatWindow context= { undefined } />                
        </div>
    );
}