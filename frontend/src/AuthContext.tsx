import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { getToken, clearToken, setRefreshToken, clearRefreshToken, getRefreshTokenValue, logoutrequest } from './api';
import { setLogoutHandler } from './api';

export type UserRole = 'super_admin' | 'operations_admin' | 'analyst' | 'viewer';

interface User {
    username: string;
    uid: string;
    role: UserRole;
    permissions: string[];
}

interface AuthContextType {
    user: User | null;
    login: (token: string, username: string, uid: string, role: UserRole, permissions: string[], refreshToken?: string) => void;
    logout: () => void;
    hasPermission: (permission: string) => boolean;
    loading: boolean;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        // restore user from localStorage on page refresh
        const username = localStorage.getItem('username');
        const uid = localStorage.getItem('uid');
        const role = localStorage.getItem('role') as UserRole | null;
        const permissions = JSON.parse(localStorage.getItem('permissions') ?? '[]') as string[];
        if (username && uid && role && getToken()) {
            setUser({ username, uid, role, permissions });
        }
        setLoading(false);
    }, []);

    function login(token: string, username: string, uid: string, role: UserRole, permissions: string[], refreshToken?: string) {
        localStorage.setItem('token', token);
        localStorage.setItem('username', username);
        localStorage.setItem('uid', uid);
        localStorage.setItem('role', role);
        localStorage.setItem('permissions', JSON.stringify(permissions));
        if (refreshToken) setRefreshToken(refreshToken);
        setUser({ username, uid, role, permissions });
    }

    useEffect(() => {
        setLogoutHandler(logout);
    }, []);


    function logout() {
        console.log('Logging out user');
        const refreshToken = getRefreshTokenValue();
        logoutrequest(refreshToken).catch(() => {});
        if (user?.uid) {
            localStorage.setItem(`lastVisitAt:${user.uid}`, new Date().toISOString());
        }
        clearToken();
        clearRefreshToken();
        localStorage.removeItem('username');
        localStorage.removeItem('uid');
        localStorage.removeItem('role');
        localStorage.removeItem('permissions');
        setUser(null);
    }

    // Save lastVisitAt when user closes or navigates away
    const saveLastVisit = useCallback(() => {
        if (user?.uid) {
            localStorage.setItem(`lastVisitAt:${user.uid}`, new Date().toISOString());
        }
    }, [user]);

    useEffect(() => {
        window.addEventListener('beforeunload', saveLastVisit);
        return () => window.removeEventListener('beforeunload', saveLastVisit);
    }, [saveLastVisit]);

    function hasPermission(permission: string): boolean {
        return user?.permissions.includes(permission) ?? false;
    }

    return (
        <AuthContext.Provider value={{ user, login, logout, hasPermission, loading }}>
            {children}
        </AuthContext.Provider>
    );
}


// custom hook so any component can just call useAuth()
export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) throw new Error('useAuth must be used inside AuthProvider');
    return context;
}