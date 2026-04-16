import { useNavigate } from "react-router-dom";
import { type JSX } from "react";
import { clearToken } from "../api";
import { useAuth } from "../AuthContext";
import SidebarNavLink from "./SidebarNavLink";
import SizebarNavGroup from "./SidebarNavGroup";

interface LayoutProps {
    children: React.ReactNode;
}

export default function Layout({ children }: LayoutProps): JSX.Element {
    const navigate = useNavigate();
    const { user, hasPermission } = useAuth();

    function handleLogout() {
        clearToken();
        navigate('/login');
    }

    const canChat       = hasPermission('run:chat');
    const canBilling    = hasPermission('read:billing');
    const canReports    = hasPermission('run:reports');
    const canScheduler  = hasPermission('read:scheduler');

    // Build reports items only for permitted sub-sections
    const reportItems = [
        ...(canReports  ? [{ to: '/report',          label: 'Report',   icon: '📄' }] : []),
        ...(canReports  ? [{ to: '/reports/csuite',  label: 'C-Suite',  icon: '🏨' }] : []),
        ...(canBilling  ? [{ to: '/reports/billing', label: 'Billing',  icon: '💲' }] : []),
    ];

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
                    <SidebarNavLink to="/dashboard" label="🏠 Dashboard" />
                    <SidebarNavLink to="/facility" label="🏭 Facility" />
                    <SidebarNavLink to="/compare" label="⚖️ Compare" />
                    <SidebarNavLink to="/health" label="❤️ Health" />
                    {canBilling   && <SidebarNavLink to="/energycost" label="💰 Energy Cost" />}
                    {canScheduler && <SidebarNavLink to="/scheduler"  label="📅 Scheduler" />}
                    {canBilling   && <SidebarNavLink to="/billing"    label="💸 Billing" />}

                    {reportItems.length > 0 && (
                        <SizebarNavGroup label="Reports" icon="📊">
                            {reportItems}
                        </SizebarNavGroup>
                    )}

                    <SizebarNavGroup label="History" icon="📜">
                        {[
                            { to: '/chathistory',  label: 'Chat History',  icon: '📄' },
                            { to: '/emailhistory', label: 'Email History', icon: '📧' },
                        ]}
                    </SizebarNavGroup>                    
                </div>

                {/* Chat history */}
                <div className="flex-1 overflow-y-auto p-3">
                </div>

                {/* Bottom - settings + logout */}
                <div className="p-3 border-t border-gray-800 space-y-1">
                    {canChat && <SidebarNavLink to="/chat" label="💬 Chat" />}
                    {canChat && <SidebarNavLink to="/chat-a2a" label="🤖 ChatAgents" />}

                    <SidebarNavLink to="/settings" label="⚙️ Settings" />
                    {hasPermission('manage:users') && <SidebarNavLink to="/admin/users" label="👥 Users" />}
                    {hasPermission('manage:facilities') && <SidebarNavLink to="/admin/facilities" label="🏭 Facilities" />}
                    {hasPermission('manage:system') && <SidebarNavLink to="/admin/devices" label="📟 Devices" />}
                    <button
                        onClick={handleLogout}
                        className="w-full flex items-center gap-2 px-3 h-12 rounded-lg text-sm text-gray-400 hover:text-red-400 hover:bg-gray-800 transition-colors"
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
