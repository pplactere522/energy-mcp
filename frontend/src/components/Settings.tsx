import { useEffect, useState } from 'react';
import { useAuth } from '../AuthContext';
import { useNavigate } from 'react-router-dom';
import ChatWindow from './ChatWindow.tsx';
import { saveSettings, loadSettings } from '../api';

type Theme = 'dark' | 'darker' | 'slate';
type AIModel = 'openai' | 'ollama'

export default function Settings() {
    const { user, logout } = useAuth();
    const navigate = useNavigate();

    //Profile
    const [name, setName] = useState(user?.username || '');
    const [email, setEmail] = useState('');

    // Notifications
    const [notifyAnomalies, setNotifyAnomalies] = useState(true);
    const [notifyPQEvents, setNotifyPQEvents] = useState(true);
    const [notifyReports, setNotifyReports] = useState(false);
    
    // AI Model
    const [aiModel, setAiModel] = useState<AIModel>('openai');

    // Theme
    const [theme, setTheme] = useState<Theme>('dark');
    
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
            aiModel,
        });
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
    }

    function handleLogout() {
        logout();
        navigate('/login');
    }


    return (
        <div className="max-w-2xl mx-auto px-6 py-8 space-y-6">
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
                <div className="flex gap-3">
                    {([
                        { value: 'dark', label: 'Dark', color: 'bg-gray-800' },
                        { value: 'darker', label: 'Darker', color: 'bg-gray-950' },
                        { value: 'slate', label: 'Slate', color: 'bg-slate-800' },
                    ] as { value: Theme; label: string; color: string }[]).map(opt => (
                        <button
                            key={opt.value}
                            onClick={() => setTheme(opt.value)}
                            className={`flex items-center gap-2 px-4 py-2 rounded-lg border text-sm transition-colors ${
                                theme === opt.value
                                    ? 'border-blue-500 text-white'
                                    : 'border-gray-600 text-gray-400 hover:border-gray-500'
                            }`}
                        >
                            <span className={`w-4 h-4 rounded-full ${opt.color} border border-gray-600`} />
                            {opt.label}
                        </button>
                    ))}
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