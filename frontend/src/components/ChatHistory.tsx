import { useChatHistory } from '../hooks/useChatHistory';
import ChatWindow from './ChatWindow.tsx';

export default function ChatHistory() {
	const history = useChatHistory();

	return (
		<div className="min-h-screen bg-gray-900 text-gray-100">
			<div className="max-w-4xl mx-auto px-6 py-8 stagger">
				<div className="flex items-baseline justify-between gap-4">
					<div>
						<h1 className="text-xl font-semibold">Chat History</h1>
						<p className="text-sm text-gray-400">Questions and answers from recent sessions.</p>
					</div>
					<span className="text-xs text-gray-500">{history.length} total</span>
				</div>

				{history.length === 0 ? (
					<div className="mt-10 rounded-xl border border-gray-800 bg-gray-900/60 p-6 text-center">
						<p className="text-gray-400">No chat history yet.</p>
						<p className="text-xs text-gray-500 mt-2">Ask a question to start tracking responses.</p>
					</div>
				) : (
					<div className="mt-6 space-y-4">
						{history.map(session => (
							<div
								key={session.id}
								className="rounded-xl border border-gray-800 bg-gray-900/60 p-4"
							>
								<div className="flex items-start justify-between gap-4">
									<div>
										<p className="text-xs uppercase tracking-wider text-gray-500">Question</p>
										<p className="mt-2 text-sm text-gray-200">{session.title}</p>
									</div>
									<span className="text-xs text-gray-500 whitespace-nowrap">{session.date}</span>
								</div>
								<div className="mt-4">
									<p className="text-xs uppercase tracking-wider text-gray-500">Answer</p>
									{session.response ? (
										<p className="mt-2 text-sm text-gray-300 whitespace-pre-wrap">
											{session.response}
										</p>
									) : (
										<p className="mt-2 text-sm text-gray-500 italic">Response pending.</p>
									)}
								</div>
							</div>
						))}
					</div>
				)}
			</div>

			{/* Chat Window */}
			<ChatWindow context= { undefined } />   			
		</div>
	);
}
