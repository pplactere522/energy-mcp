import { createContext, useContext, useState, useEffect } from 'react';
import { getToken, clearToken } from './api';

interface User {
    username: string;
    uid: string;
}

interface AuthContextType {
    user: User | null;
    login: (token: string, username: string, uid: string) => void;
    logout: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [user, setUser] = useState<User | null>(null);
    
    useEffect(() => {
        // restore user from localStorage on page refresh
        const username = localStorage.getItem('username');
        const uid = localStorage.getItem('uid');
        if (username && uid && getToken()) {
            setUser({ username, uid });
        }
    }, []);

    function login(token: string, username: string, uid: string) {
        localStorage.setItem('token', token);
        localStorage.setItem('username', username);
        localStorage.setItem('uid', uid);
        setUser({ username, uid });
    }

    function logout() {
        clearToken();
        localStorage.removeItem('username');
        localStorage.removeItem('uid');
        setUser(null);
    }

    return (
        <AuthContext.Provider value={{ user, login, logout }}>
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