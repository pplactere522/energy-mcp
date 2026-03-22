import { useState } from 'react';
import Login from './components/Login';
import Chat from './components/Chat';
import { getToken } from './api';

interface User {
    name: string;
    uid: string;
    devices: string[];
}

export default function App() {
    const [user, setUser] = useState<User | null>(null);

    // check if already logged in
    const hasToken = !!getToken();

    if (!user && !hasToken) {
        return <Login onLogin={setUser}/>;
    }

    if (!user) {
         // token exists but no user state — redirect to login
         return <Login onLogin={setUser}/>;
    }

    return <Chat user={user} onLogout={() => setUser(null)} />;
}