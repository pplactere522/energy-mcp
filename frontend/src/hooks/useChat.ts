import { useState } from 'react';
import { streamChat } from '../api';
import { addChatSession, updateChatSessionResponse } from './useChatHistory';

export interface Message {
    role: 'user' | 'assistant';
    content: string;
}

interface FacilityContext {
    page: 'facility';
    name: string;
    devices: Array<{ device_id: string; device_name?: string; status: string; }>;
}

interface DeviceContext {
    page: 'device';
    device_id: string;
    device_name?: string;
    status: string;
}

interface SettingsContext {
    page: 'settings';
    device_id: string;
    device_name?: string;
    status: string;
}

interface CompareContext {
    page: 'compare';
}

export type ChatContext = FacilityContext | DeviceContext | CompareContext | SettingsContext;

export function useChat(context?: ChatContext) {
    const [messages, setMessages] = useState<Message[]>([]);
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);

    async function handleSend(e: React.FormEvent) {
        e.preventDefault();
        if (!input.trim() || loading) return;

        const userMessage = input.trim();
        const session = addChatSession(userMessage);
        setInput('');
        setLoading(true);

        const newMessages: Message[] = [
            ...messages,
            { role: 'user', content: userMessage }
        ];
        setMessages(newMessages);
        setMessages(prev => [...prev, { role: 'assistant', content: '' }]);

        try {
            const history = newMessages.map(m => ({
                role: m.role,
                content: m.content
            }));

            let fullResponse = '';
            for await (const chunk of streamChat(userMessage, history, context)) {
                fullResponse = chunk;
                setMessages(prev => {
                    const updated = [...prev];
                    updated[updated.length - 1] = { role: 'assistant', content: fullResponse };
                    return updated;
                });
            }
            updateChatSessionResponse(session.id, fullResponse);
        } catch (err) {
            console.error('Chat error:', err);
            updateChatSessionResponse(session.id, 'Sorry, something went wrong. Please try again.');
            setMessages(prev => {
                const updated = [...prev];
                updated[updated.length - 1] = {
                    role: 'assistant',
                    content: 'Sorry, something went wrong. Please try again.'
                };
                return updated;
            });
        } finally {
            setLoading(false);
        }
    }

    return { messages, input, setInput, loading, handleSend };
}