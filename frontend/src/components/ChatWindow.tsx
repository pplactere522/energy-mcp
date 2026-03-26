import { useState, useRef, useEffect } from 'react';
import { streamChat } from '../api';

interface Message {
    role: 'user' | 'assistant';
    content: string;
}

interface ChatContext {
    page: 'facility' | 'device';
    facilityData?: {
        uid: string;
        name: string;
        devices: Array<{ device_id: string; status: string; anomalies: number; pq_events: number }>;
    };
    deviceData?: {
        device_id: string;
        status: string;
        anomaly_count: number;
        pq_event_count: number;
    };
}


interface ChatWindowProps {
    context?: ChatContext;
}

export default function ChatWindow({ context }: ChatWindowProps) {
    const [isOpen, setIsOpen] = useState(false);
    const [messages, setMessages] = useState<Message[]>([]);
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);
    const bottomRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (isOpen) {
            bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
        }
    }, [messages, isOpen]);

    async function handleSend(e: React.FormEvent) {
        e.preventDefault();
        if (!input.trim() || loading) return;

        const userMessage = input.trim();
        setInput('');
        setLoading(true);

        // add user message
        const newMessages: Message[] = [
            ...messages,
            { role: 'user', content: userMessage }
        ];
        setMessages(newMessages);

        // add empty assistant message for streaming
        setMessages(prev => [...prev, { role: 'assistant', content: '' }]);

        try {

            let fullResponse = '';
            
//WORK ON CONTEXT NEXT

            // Build context string for the assistant
            // let contextStr = '';
            // if (context) {
            //     contextStr = `\n\n[System Context: User is on ${context.page} page`;
            //     if (context.page === 'facility' && context.facilityData) {
            //         contextStr += ` - Facility: ${context.facilityData.name} (${context.facilityData.devices.length} devices)`;
            //     } else if (context.page === 'device' && context.deviceData) {
            //         contextStr += ` - Device: ${context.deviceData.device_id} (Status: ${context.deviceData.status})`;
            //     }
            //     contextStr += ']';
            // }
            
            // let fullResponse = '';
            for await (const chunk of streamChat(userMessage, newMessages, context)) {
                fullResponse = chunk;
                setMessages(prev => {
                    const updated = [...prev];
                    updated[updated.length - 1] = {
                        role: 'assistant',
                        content: fullResponse
                    };
                    return updated;
                });
            }
        } catch (err) {
            console.error('Chat error:', err);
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

    function renderContent(content: string) {
        // Strip markdown patterns
        const imageRegex = /!\[chart\]\(([\s\S]+?)\)/i;
        const downloadRegex = /\[([^\]]*[Dd]ownload[^\]]*)\]\s*\(\s*(https?:\/\/[^)]+)\s*\)/is;
        const imageMatch = content.match(imageRegex);

        let text = content
            .replace(imageRegex, '')
            .replace(downloadRegex, '')
            .replace(/\n{3,}/g, '\n\n')
            .trim();

        return (
            <div className="flex flex-col gap-2">
                {text && <p className="whitespace-pre-wrap leading-relaxed text-sm">{text}</p>}
                {imageMatch && (
                    <img
                        src={imageMatch[1]}
                        alt="chart"
                        className="rounded-lg max-w-full border border-slate-600 block h-auto max-h-60"
                    />
                )}
            </div>
        );
    }

    return (
        <div className="fixed bottom-0 right-6 z-40">
            {/* Chat Window */}
            {isOpen && (
                <div className="bg-gray-800 border border-gray-700 rounded-t-2xl shadow-2xl w-96 h-96 flex flex-col mb-0">
                    {/* Header */}
                    <div className="bg-gray-700 border-b border-gray-600 px-4 py-3 flex items-center justify-between rounded-t-2xl">
                        <h3 className="text-white font-semibold text-sm">Energy Assistant</h3>
                        <button
                            onClick={() => setIsOpen(false)}
                            className="text-gray-400 hover:text-white text-lg transition-colors"
                        >
                            ✕
                        </button>
                    </div>

                    {/* Messages */}
                    <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
                        {messages.length === 0 && (
                            <div className="text-center text-gray-500 text-xs">
                                <p>Ask me about your energy readings</p>
                            </div>
                        )}
                        {messages.map((msg, i) => (
                            <div
                                key={i}
                                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                            >
                                <div
                                    className={`max-w-xs rounded-lg px-3 py-2 text-sm ${
                                        msg.role === 'user'
                                            ? 'bg-blue-600 text-white'
                                            : 'bg-gray-700 text-gray-100'
                                    }`}
                                >
                                    {msg.role === 'assistant'
                                        ? renderContent(msg.content)
                                        : <p>{msg.content}</p>
                                    }
                                    {msg.role === 'assistant' && loading && i === messages.length - 1 && msg.content === '' && (
                                        <span className="inline-flex gap-1">
                                            <span className="animate-bounce">.</span>
                                            <span className="animate-bounce delay-100">.</span>
                                            <span className="animate-bounce delay-200">.</span>
                                        </span>
                                    )}
                                </div>
                            </div>
                        ))}
                        <div ref={bottomRef} />
                    </div>

                    {/* Input */}
                    <div className="bg-gray-700 border-t border-gray-600 px-3 py-3 rounded-b-2xl">
                        <form onSubmit={handleSend} className="flex gap-2">
                            <input
                                type="text"
                                value={input}
                                onChange={e => setInput(e.target.value)}
                                disabled={loading}
                                placeholder="Ask..."
                                className="flex-1 bg-gray-600 text-white rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
                            />
                            <button
                                type="submit"
                                disabled={loading || !input.trim()}
                                className="bg-blue-600 hover:bg-blue-700 disabled:bg-gray-600 text-white rounded-lg px-4 py-2 text-sm font-medium transition-colors"
                            >
                                Send
                            </button>
                        </form>
                    </div>
                </div>
            )}

            {/* Toggle Button */}
            <button
                onClick={() => setIsOpen(!isOpen)}
                className="bg-blue-600 hover:bg-blue-700 text-white rounded-full w-14 h-14 flex items-center justify-center shadow-lg transition-colors"
            >
                {isOpen ? '✕' : '💬'}
            </button>
        </div>
    );
}
