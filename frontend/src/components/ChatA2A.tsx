
import { useA2AChat } from '../hooks/useA2AChat';
import ChatMessages from './ChatMessagesA2A';

export default function ChatA2A() {
    const { messages, input, setInput, loading, handleSend, sendTemplate } = useA2AChat();

    return (
        <div className="min-h-screen bg-gray-900 flex flex-col">
            <ChatMessages messages={messages} loading={loading} compact={false} onExampleClick={setInput} />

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