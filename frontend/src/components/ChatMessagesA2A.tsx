import { useEffect, useRef } from 'react';
import type { Message } from '../hooks/useChat';

interface ChatMessagesA2AProps {
    messages: Message[];
    loading: boolean;
    compact?: boolean; // true = ChatWindow, false = full Chat page
    onExampleClick?: (text: string) => void;
}

const A2A_EXAMPLE_PROMPTS = [
    "How can I reduce my energy bill by 10%?",
    "What are my peak usage hours this month?",
    "Analyze my energy consumption patterns for the last 30 days",
    "How does my current usage compare to last month?",
    "What cost-saving strategies would you recommend?",
    "Show me trends in my energy usage over the past 90 days"
];

export default function ChatMessagesA2A({ messages, loading, compact = false, onExampleClick }: ChatMessagesA2AProps) {
    const bottomRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages]);

    return (
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
            {messages.length === 0 && (
                <div className="text-center text-gray-500 mt-20">
                    <p className="text-lg">Ask me about your energy usage and costs</p>
                    <div className="mt-4 space-y-2">
                        {A2A_EXAMPLE_PROMPTS.map(example => (
                            <button
                                key={example}
                                onClick={() => onExampleClick?.(example)}
                                className="block mx-auto text-sm text-blue-400 hover:text-blue-300 transition-colors"
                            >
                                {example}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            {messages.map((msg, i) => (
                <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div className={`rounded-2xl px-4 py-3 max-w-2xl ${
                        msg.role === 'user'
                            ? 'bg-blue-600 text-white'
                            : 'bg-gray-700 text-gray-100'
                    }`}>
                        <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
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
