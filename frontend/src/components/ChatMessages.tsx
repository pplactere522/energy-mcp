import { useEffect, useRef } from 'react';
import { getDownloadUrl } from '../api';
import type { Message } from '../hooks/useChat';

interface ChatMessagesProps {
    messages: Message[];
    loading: boolean;
    compact?: boolean; // true = ChatWindow, false = full Chat page
    onExampleClick?: (text: string) => void;
}

function renderContent(content: string, compact: boolean) {
    const imageRegex = /!\[chart\]\(([\s\S]+?)\)/i;
    const downloadRegex = /\[([^\]]*[Dd]ownload[^\]]*)\]\s*\(\s*(https?:\/\/[^)]+)\s*\)/is;
    const imageMatch = content.match(imageRegex);
    const downloadMatch = content.match(downloadRegex);

    let text = content
        .replace(imageRegex, '')
        .replace(downloadRegex, '')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

    return (
        <div className="flex flex-col gap-2">
            {text && (
                <p className={`whitespace-pre-wrap leading-relaxed ${compact ? 'text-sm' : ''}`}>
                    {text}
                </p>
            )}
            {imageMatch && (
                <img
                    src={imageMatch[1]}
                    alt="chart"
                    className={`rounded-xl max-w-full border border-slate-600 block h-auto ${compact ? 'max-h-60' : ''}`}
                />
            )}
            {!compact && downloadMatch && (
                <div className="mt-1">
                    
                        <a href={getDownloadUrl(downloadMatch[2])}
                        download
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-2 text-sm text-blue-400 hover:text-blue-300 transition-colors underline decoration-blue-400/30 underline-offset-4"
                    >
                        📥 {downloadMatch[1]}
                    </a>
                </div>
            )}
        </div>
    );
}

export default function ChatMessages({ messages, loading, compact = false, onExampleClick  }: ChatMessagesProps) {
    const bottomRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages]);

    const examplePrompts = [
        "What was my max voltage last week?",
        "Show me a chart of my voltage AN for January",
        "Did I have any sag events this month?",
        "Did I have any PF anomalies last month?",
        "Tell me about the features supported with EnergyPQA.com?",
        "Tell me about the features supported with CommunicatorPQA Suite?"
    ];

    return (
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
            {messages.length === 0 && (
                <div className={`text-center text-gray-500 ${compact ? 'text-xs' : 'mt-20'}`}>
                    <p className={compact ? '' : 'text-lg'}>Ask me about your energy readings</p>
                    {!compact && (
                        <div className="mt-4 space-y-2">
                            {examplePrompts.map(example => (
                                <button
                                    key={example}
                                    onClick={() => onExampleClick?.(example)}
                                    className="block mx-auto text-sm text-blue-400 hover:text-blue-300 transition-colors"
                                >
                                    {example}
                                </button>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {messages.map((msg, i) => (
                <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`rounded-2xl px-4 py-3 ${
                        compact ? 'max-w-xs rounded-lg px-3 py-2' : 'max-w-2xl'
                    } ${
                        msg.role === 'user'
                            ? 'bg-blue-600 text-white'
                            : 'bg-gray-700 text-gray-100'
                    }`}>
                        {msg.role === 'assistant'
                            ? renderContent(msg.content, compact)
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
    );
}