import { WIDGET_TEMPLATES } from './widgetRegistry';
import type { WidgetTemplate } from './widgetRegistry';

interface AddWidgetModalProps {
    onAdd: (template: WidgetTemplate) => void;
    onClose: () => void;
    existing: string[]; // types already on the dashboard (to mark as added)
}

export default function AddWidgetModal({ onAdd, onClose, existing }: AddWidgetModalProps) {
    
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
            <div className="bg-gray-800 rounded-xl shadow-2xl w-full max-w-lg mx-4 overflow-hidden">
                <div className="px-5 py-4 border-b border-gray-700 flex items-center justify-between">
                    <h2 className="text-base font-semibold text-white">Add Widget</h2>
                    <button
                        onClick={onClose}
                        className="text-gray-400 hover:text-white transition-colors text-xl leading-none"
                    >
                        ×
                    </button>
                </div>
                <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-96 overflow-y-auto">
                    {WIDGET_TEMPLATES.map(t => {
                        const allowMultiple = new Set(['welcome', 'device', 'facility_summary', "readings_chart"]);
                        const alreadyAdded = existing.includes(t.type) && !allowMultiple.has(t.type);
                        return (
                            <div
                                key={t.type}
                                className="bg-gray-700 rounded-lg p-3 flex flex-col gap-1"
                            >
                                <div className="flex items-center gap-2">
                                    <span className="text-xl">{t.icon}</span>
                                    <span className="text-sm font-medium text-white">{t.label}</span>
                                </div>
                                <p className="text-xs text-gray-400">{t.description}</p>
                                <button
                                    onClick={() => !alreadyAdded && onAdd(t)}
                                    disabled={alreadyAdded}
                                    className={`mt-2 px-3 py-1.5 rounded text-xs font-medium transition-colors ${
                                        alreadyAdded
                                            ? 'bg-gray-600 text-gray-500 cursor-default'
                                            : 'bg-blue-600 hover:bg-blue-500 text-white'
                                    }`}
                                >
                                    {alreadyAdded ? 'Already added' : 'Add'}
                                </button>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
}
