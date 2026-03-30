import { useEffect, useState } from 'react';

export interface ChatSession {
    id: string;
    title: string;
    date: string;
    response?: string;
}

interface StoredChatSession {
    id: string;
    title: string;
    createdAt: number;
    response?: string;
}

const STORAGE_KEY = 'chatHistory';
const UPDATE_EVENT = 'chat-history-updated';

function formatDateLabel(timestamp: number): string {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfYesterday = startOfToday - 24 * 60 * 60 * 1000;

    if (timestamp >= startOfToday) return 'Today';
    if (timestamp >= startOfYesterday) return 'Yesterday';

    return new Date(timestamp).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric'
    });
}

function normalizeHistory(items: unknown[]): StoredChatSession[] {
    return items
        .filter(item => item && typeof item === 'object')
        .map((item, index) => {
            const record = item as Partial<StoredChatSession> & { date?: string };
            const createdAt = typeof record.createdAt === 'number' ? record.createdAt : Date.now();
            const id = typeof record.id === 'string' ? record.id : String(index + 1);
            const title = typeof record.title === 'string' ? record.title : 'Untitled chat';
            const response = typeof record.response === 'string' ? record.response : undefined;
            return { id, title, createdAt, response };
        });
}

function loadHistory(): StoredChatSession[] {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) return [];
        return normalizeHistory(parsed);
    } catch {
        return [];
    }
}

function saveHistory(history: StoredChatSession[]): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
}

function notifyHistoryUpdate(): void {
    window.dispatchEvent(new Event(UPDATE_EVENT));
}

export function addChatSession(title: string): ChatSession {
    const history = loadHistory();
    const maxId = history.reduce((max, session) => {
        const idNumber = Number(session.id);
        return Number.isFinite(idNumber) ? Math.max(max, idNumber) : max;
    }, 0);

    const createdAt = Date.now();
    const session: StoredChatSession = {
        id: String(maxId + 1),
        title,
        createdAt
    };

    const updated = [session, ...history];
    saveHistory(updated);
    notifyHistoryUpdate();

    return {
        id: session.id,
        title: session.title,
        date: formatDateLabel(session.createdAt),
        response: session.response
    };
}

export function updateChatSessionResponse(id: string, response: string): void {
    const history = loadHistory();
    const updated = history.map(session =>
        session.id === id ? { ...session, response } : session
    );
    saveHistory(updated);
    notifyHistoryUpdate();
}

export function useChatHistory(): ChatSession[] {
    const [history, setHistory] = useState<StoredChatSession[]>(() => loadHistory());

    useEffect(() => {
        function handleUpdate() {
            setHistory(loadHistory());
        }

        function handleStorage(event: StorageEvent) {
            if (event.key === STORAGE_KEY) {
                setHistory(loadHistory());
            }
        }

        window.addEventListener(UPDATE_EVENT, handleUpdate);
        window.addEventListener('storage', handleStorage);
        return () => {
            window.removeEventListener(UPDATE_EVENT, handleUpdate);
            window.removeEventListener('storage', handleStorage);
        };
    }, []);

    return history.map(session => ({
        id: session.id,
        title: session.title,
        date: formatDateLabel(session.createdAt),
        response: session.response
    }));
}
