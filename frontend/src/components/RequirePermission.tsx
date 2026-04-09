import { Navigate } from 'react-router-dom';
import { useAuth } from '../AuthContext';

interface RequirePermissionProps {
    permission: string;
    children: React.ReactNode;
    /** Where to redirect when access is denied. Defaults to /facility */
    redirectTo?: string;
}

/**
 * Wrap a route element to enforce a permission gate.
 * Redirects to /facility (or redirectTo) if the current user
 * does not hold the required permission.
 *
 * Usage in App.tsx:
 *   <RequirePermission permission="run:chat">
 *     <Chat />
 *   </RequirePermission>
 */
export default function RequirePermission({ permission, children, redirectTo = '/facility' }: RequirePermissionProps) {
    const { hasPermission, loading } = useAuth();
    if (loading) {
        // Optionally, render a spinner or null while loading
        return null;
    }
    if (!hasPermission(permission)) {
        return <Navigate to={redirectTo} replace />;
    }
    return <>{children}</>;
}
