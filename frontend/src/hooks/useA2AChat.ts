import { useState } from 'react';
import { sendA2AChat } from '../api';
import type { Message } from './useChat';
import { addChatSession, updateChatSessionResponse } from './useChatHistory';

export function useA2AChat() {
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

        setMessages(prev => [...prev, { role: 'user', content: userMessage }]);
        setMessages(prev => [...prev, { role: 'assistant', content: '' }]);

        try {
            const data = await sendA2AChat(userMessage);
            const text = data?.result?.parts?.map(p => p.text).join('') ?? 'No response.';
            setMessages(prev => {
                const updated = [...prev];
                updated[updated.length - 1] = { role: 'assistant', content: text };
                return updated;
            });
            updateChatSessionResponse(session.id, text);
        } catch (err) {
            console.error('A2A Chat error:', err);
            updateChatSessionResponse(session.id, 'Sorry, something went wrong. Please try again.');

            setMessages(prev => {
                const updated = [...prev];
                updated[updated.length - 1] = {
                    role: 'assistant',
                    content: 'Sorry, something went wrong. Are the A2A agents running?',
                };
                return updated;
            });
        } finally {
            setLoading(false);
        }
    }

    async function sendTemplate(message: string) {
        if (loading) return;
        setLoading(true);
        setMessages(prev => [...prev, { role: 'user', content: message }]);
        setMessages(prev => [...prev, { role: 'assistant', content: '' }]);

        try {
            const data = await sendA2AChat(message);
            const text = data?.result?.parts?.map(p => p.text).join('') ?? 'No response.';
            setMessages(prev => {
                const updated = [...prev];
                updated[updated.length - 1] = { role: 'assistant', content: text };
                return updated;
            });
        } catch {
            setMessages(prev => {
                const updated = [...prev];
                updated[updated.length - 1] = {
                    role: 'assistant',
                    content: 'Sorry, something went wrong. Are the A2A agents running?',
                };
                return updated;
            });
        } finally {
            setLoading(false);
        }
    }

    return { messages, input, setInput, loading, handleSend, sendTemplate };
}
