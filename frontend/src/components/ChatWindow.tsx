import { useState } from 'react';
import { useChat } from '../hooks/useChat';
import ChatMessages from './ChatMessages';
import type { ChatContext } from '../hooks/useChat';

interface ChatWindowProps {
    context?: ChatContext;
}

export default function ChatWindow({ context }: ChatWindowProps) {
    const [isOpen, setIsOpen] = useState(false);
    const { messages, input, setInput, loading, handleSend } = useChat(context);

    return (
        <div className="fixed bottom-0 right-6 z-40">
            {isOpen && (
                <div className="bg-gray-800 border border-gray-700 rounded-t-2xl shadow-2xl w-96 h-96 flex flex-col">
                    <div className="bg-gray-700 border-b border-gray-600 px-4 py-3 flex items-center justify-between rounded-t-2xl">
                        <h3 className="text-white font-semibold text-sm">💬 Energy Assistant</h3>
                        <button onClick={() => setIsOpen(false)} className="text-gray-400 hover:text-white text-lg transition-colors">✕</button>
                    </div>

                    <ChatMessages messages={messages} loading={loading} compact={true} />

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

            <button
                onClick={() => setIsOpen(!isOpen)}
                className="bg-blue-600 hover:bg-blue-700 text-white rounded-full w-14 h-14 flex items-center justify-center shadow-lg transition-colors"
            >
                {isOpen ? '✕' : '💬'}
            </button>
        </div>
    );
}