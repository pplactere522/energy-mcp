import { useState } from 'react';
import SidebarNavLink from './SidebarNavLink';

interface Props {
    label: string;
    icon?: string;
    children: { to: string; label: string, icon?: string}[];
}

export default function SidebarNavGroup({ label, icon, children }: Props) {
    const [open, setOpen] = useState(false);

    return (
        <div>
        <button
            onClick={() => setOpen(prev => !prev)}
            className="flex items-center gap-2 px-3 h-12 rounded-lg text-sm transition-colors"
        >
            <span>{icon} {label}</span>
            <span className="text-xs">{open ? '▾' : '▸'}</span>
        </button>

        {open && (
            <div className="ml-4 mt-1 space-y-1 border-l border-gray-700 pl-3">
            {children.map((child) => (
                <SidebarNavLink key={child.to} to={child.to} label={<><span>{child.icon}</span>{child.label}</>} />
            ))}
            </div>
        )}
        </div>
    );
}