import { useState, useRef, useEffect } from 'react';
import { streamChat, clearToken } from '../api';
import { getDownloadUrl } from '../api';

interface Message {
    role: 'user' | 'assistant';
    content: string;
}

interface ChatProps {
    user: { name: string; uid: string; devices: string[] };
    onLogout: () => void;
}

export default function Chat({ user, onLogout }: ChatProps) {
    const [messages, setMessages] = useState<Message[]>([]);
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);
    const bottomRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages]);
    
    function handleLogout() {
        clearToken();
        onLogout();
    }    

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
            // build history for API
            const history = newMessages.map(m => ({
                role: m.role,
                content: m.content
            }));

            let fullResponse = '';
            for await (const chunk of streamChat(userMessage, history)) {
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
    // 1. Define Regexes once (added 'i' flag for case-insensitivity)
    const imageRegex = /!\[chart\]\(([\s\S]+?)\)/i;
    const downloadRegex = /\[Download [cC]hart\]\((https?:\/\/[^)]+)\)/i;

    const imageMatch = content.match(imageRegex);
    const downloadMatch = content.match(downloadRegex);

    // 2. Strip markdown using the SAME regexes to ensure consistency
    let text = content
        .replace(imageRegex, '')
        .replace(downloadRegex, '')
        // This regex cleans up triple newlines left behind after stripping
        .replace(/\n{3,}/g, '\n\n') 
        .trim();
        
    return (
        <div className="flex flex-col gap-3">
            {text && <p className="whitespace-pre-wrap leading-relaxed">{text}</p>}
            
            {imageMatch && (
                <img 
                    src={imageMatch[1]} 
                    alt="chart" 
                    className="rounded-xl max-w-full border border-slate-600 block h-auto" 
                />
            )}

            {downloadMatch && (
                <div className="mt-1">
                    <a href={getDownloadUrl(downloadMatch[1])} download target="_blank" rel="noreferrer"
                        className="inline-flex items-center gap-2 text-sm text-blue-400 hover:text-blue-300 transition-colors underline decoration-blue-400/30 underline-offset-4">
                        📥 Download chart
                    </a>                    
                    <a 
                        href={downloadMatch[1]} 
                        download 
                        target="_blank" 
                        rel="noreferrer"
                        className="inline-flex items-center gap-2 text-sm text-blue-400 hover:text-blue-300 transition-colors underline decoration-blue-400/30 underline-offset-4"
                    >
                        📥 Download chart
                    </a>
                </div>
            )}
        </div>
    );
}


return (
    <div className="min-h-screen bg-gray-900 flex flex-col">
        {/* Header */}
        <div className="bg-gray-800 border-b border-gray-700 px-6 py-4 flex items-center justify-between">
            <div>
                <h1 className="text-white font-semibold">Energy Assistant</h1>
                <p className="text-gray-400 text-sm">Welcome, {user.name}</p>
            </div>
            <button
                onClick={handleLogout}
                className="text-gray-400 hover:text-white text-sm transition-colors"
            >
                Sign out
            </button>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-6 space-y-4">
            {messages.length === 0 && (
                <div className="text-center text-gray-500 mt-20">
                    <p className="text-lg">Ask me about your energy readings</p>
                    <div className="mt-4 space-y-2">
                        {[
                            "What was my max voltage last week?",
                            "Show me a chart of my voltage AN for January",
                            "Did I have any sag events this month?",
                            "Did I have any PF anomalies last month?",
                            "Tell me about the features supported with EnergyPQA.com?",
                            "Tell me about the features supported with CommunicatorPQA Suite?"
                        ].map(example => (
                            <button
                                key={example}
                                onClick={() => setInput(example)}
                                className="block mx-auto text-sm text-blue-400 hover:text-blue-300 transition-colors"
                            >
                                {example}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {messages.map((msg, i) => (
                <div
                    key={i}
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                    <div
                        className={`max-w-2xl rounded-2xl px-4 py-3 ${
                            msg.role === 'user'
                                ? 'bg-blue-600 text-white'
                                : 'bg-gray-800 text-gray-100'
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
        <div className="bg-gray-800 border-t border-gray-700 px-4 py-4">
            <form onSubmit={handleSend} className="flex gap-3 max-w-4xl mx-auto">
                <input
                    type="text"
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    disabled={loading}
                    placeholder="Ask about your energy readings..."
                    className="flex-1 bg-gray-700 text-white rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
                />
                <button
                    type="submit"
                    disabled={loading || !input.trim()}
                    className="bg-blue-600 hover:bg-blue-700 disabled:bg-gray-600 text-white rounded-xl px-6 py-3 font-medium transition-colors"
                >
                    {loading ? '...' : 'Send'}
                </button>
            </form>
        </div>
    </div>
);
}