import { NavLink, useNavigate } from "react-router-dom";
import { useState, type JSX } from "react";
import { clearToken } from "../api";
import { useAuth } from "../AuthContext";

interface LayoutProps {
    children: React.ReactNode;
}

interface ChatSession {
    id: string;
    title: string;
    date: string;
}

export default function Layout({ children }: LayoutProps): JSX.Element {
    const navigate = useNavigate();
    const { user }  = useAuth();
    
    // [TODO] placeholder chat history - wire up to real data later
    const chatHistory: ChatSession[] = [
        { id: '1', title: 'Peak voltage March 2', date: 'Today' },
        { id: '2', title: 'Anomaly count this month', date: 'Yesterday' },
        { id: '3', title: 'Power factor analysis', date: 'Mar 25' },
    ];

    function handleLogout() {
        clearToken();
        navigate('/login');
    }

    return (
        <div className="flex h-screen bg-gray-950 overflow-hidden">
            {/* Sidebar */}
            <div className="w-64 flex flex-col bg-gray-900 border-r border-gray-800 flex-shrink-0">
                
                {/* Logo / App name */}
                <div className="p-4 border-b border-gray-800">
                    <h1 className="text-white font-semibold text-lg">Energy Portal</h1>
                    <p className="text-gray-500 text-xs mt-0.5">Management Console</p>
                </div>

                {/* Nav links */}
                <div className="p-3 border-b border-gray-800">
                    <NavLink
                        to="/facility"
                        className={({ isActive }) =>
                            `flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${
                                isActive
                                    ? 'bg-blue-600 text-white'
                                    : 'text-gray-400 hover:text-white hover:bg-gray-800'
                            }`
                        }
                    >
                        🏭 Facility
                    </NavLink>

                    <NavLink
                        to="/Chat"
                        className={({ isActive }) =>
                            `flex items-center gap-2 px-3 py-2 rounded-lg text-sm transition-colors ${
                                isActive
                                    ? 'bg-blue-600 text-white'
                                    : 'text-gray-400 hover:text-white hover:bg-gray-800'
                            }`
                        }
                    >
                        💬 Chat
                    </NavLink>                    
                </div>

                {/* Chat history */}
                <div className="flex-1 overflow-y-auto p-3">
                    <p className="text-gray-500 text-xs uppercase tracking-wider mb-2 px-2">
                        Chat History
                    </p>
                    <div className="space-y-1">
                        {chatHistory.map(session => (
                        <button
                            key={session.id}
                            className="w-full text-left px-3 py-2 rounded-lg text-sm text-gray-400 hover:text-white hover:bg-gray-800 transition-colors"
                        >
                            <div className="truncate">{session.title}</div>
                            <div className="text-xs text-gray-600 mt-0.5">{session.date}</div>
                        </button>
                        ))}
                    </div>
                </div>

                {/* Bottom - settings + logout */}
                <div className="p-3 border-t border-gray-800 space-y-1">
                    <button className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-gray-400 hover:text-white hover:bg-gray-800 transition-colors">
                        ⚙️ Settings
                    </button>
                    <button
                        onClick={handleLogout}
                        className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-gray-400 hover:text-red-400 hover:bg-gray-800 transition-colors"
                    >
                        🚪 Logout
                    </button>
                </div>
            </div>

        {/* Right side — header + content */}
        <div className="flex-1 flex flex-col overflow-hidden">
            
                {/* Header bar */}
                <div className="h-14 bg-gray-900 border-b border-gray-800 flex items-center justify-between px-6 flex-shrink-0">
                    <h2 className="text-white text-sm font-medium">Welcome, {user?.username}</h2>
                    <div className="flex items-center gap-3">
                        <button className="text-gray-400 hover:text-white transition-colors">
                            ⚙️
                        </button>
                        <button
                            onClick={handleLogout}
                            className="text-gray-400 hover:text-red-400 transition-colors text-sm"
                        >
                            Sign Out
                        </button>
                    </div>
                </div>            

                {/* Main content */}
                <div className="flex-1 overflow-y-auto">
                    {children}
                </div>
            </div>
        </div>
    );
}
