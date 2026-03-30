import { NavLink } from "react-router-dom";
import type { ReactNode } from "react";

interface SidebarNavLinkProps {
    to: string;
    label: ReactNode;
}

export default function SidebarNavLink({ to, label }: SidebarNavLinkProps) {
    return (
        <NavLink
            to={to}
            className={({ isActive }) =>
                `flex items-center gap-2 px-3 h-12 rounded-lg text-sm transition-colors ${
                    isActive
                        ? 'bg-blue-600 text-white'
                        : 'text-gray-400 hover:text-white hover:bg-gray-800'
                }`
            }
        >
            {label}
        </NavLink>
    );
}
