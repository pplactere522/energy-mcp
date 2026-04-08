import ChatWindow from './ChatWindow.tsx';

export default function Report() {

    return (
        <div className="min-h-screen bg-gray-900 text-gray-100">
            <div className="max-w-4xl mx-auto px-6 py-8 stagger">
                <div className="flex items-baseline justify-between gap-4">
                    <div>
                    </div>
                        <h1 className="text-xl font-semibold">Report</h1>
                </div>
            </div>

            {/* Chat Window */}
            <ChatWindow context= { undefined } />   			
        </div>
    );
}
