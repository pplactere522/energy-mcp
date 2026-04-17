import { useState, useEffect, useCallback, useRef } from 'react';
import { v4 as uuidv4 } from 'uuid';
import 'react-grid-layout/css/styles.css';
import 'react-resizable/css/styles.css';
// Robust fallback for CJS/ESM interop
import { Responsive, WidthProvider } from 'react-grid-layout/legacy';

const ResponsiveGridLayout = WidthProvider(Responsive);    

import {
    WelcomeWidget, FacilitySummaryWidget, DeviceHealthWidget,
    QuickLinksWidget, ClockWidget, MapWidget, ChatWidget, ChatA2AWidget, DeviceWidget,
    ReadingsChartWidget,
} from './widgets/WidgetComponents';
import AddWidgetModal from './widgets/AddWidgetModal';
import {
    DEFAULT_WIDGETS, getTemplate,
    type WidgetInstance, type WidgetTemplate,
} from './widgets/widgetRegistry';
import { fetchDashboardLayout, saveDashboardLayout } from '../api';
import ChatWindow from './ChatWindow';

// ─────────────────────────────────────────────
// Render a widget by type
// ─────────────────────────────────────────────
function renderWidget(
    widget: WidgetInstance,
    configOpen: boolean,
    onConfigChange: (cfg: Record<string, unknown>) => void
) {
    const cfg = widget.config as any;
    switch (widget.type) {
        case 'welcome':          return <WelcomeWidget />;
        case 'facility_summary': return <FacilitySummaryWidget config={cfg} editOpen={configOpen} onConfigChange={onConfigChange} />;
        case 'device':           return <DeviceWidget config={cfg} editOpen={configOpen} onConfigChange={onConfigChange} />;
        case 'device_health':    return <DeviceHealthWidget config={cfg} editOpen={configOpen} onConfigChange={onConfigChange} />;
        case 'quick_links':      return <QuickLinksWidget config={cfg} editOpen={configOpen} onConfigChange={onConfigChange} />;
        case 'chat':             return <ChatWidget />;
        case 'chat_a2a':          return <ChatA2AWidget />;
        case 'clock':            return <ClockWidget />;
        case 'map':              return <MapWidget config={cfg} onConfigChange={onConfigChange} />;
        case 'readings_chart':   return <ReadingsChartWidget config={cfg} editOpen={configOpen} onConfigChange={onConfigChange} />;
        default:                 return <div className="text-gray-400 text-sm">Unknown widget: {widget.type}</div>;
    }
}

// ─────────────────────────────────────────────
// Widget card wrapper
// ─────────────────────────────────────────────
const CONFIGURABLE_WIDGET_TYPES = new Set(['facility_summary', 'device', 'device_health', 'quick_links', 'map', 'readings_chart']);

interface WidgetCardProps {
    widget: WidgetInstance;
    editMode: boolean;
    onRemove: (id: string) => void;
    onConfigChange: (cfg: Record<string, unknown>) => void;
}

function WidgetCard({ widget, editMode, onRemove, onConfigChange }: WidgetCardProps) {
    const template = getTemplate(widget.type);
    const title = widget.title ?? template?.label ?? widget.type;
    const [configOpen, setConfigOpen] = useState(false);
    const isConfigurable = CONFIGURABLE_WIDGET_TYPES.has(widget.type);

    useEffect(() => {
        if (!editMode) setConfigOpen(false);
    }, [editMode]);

    return (
        <div className="flex flex-col h-full rounded-xl border border-gray-700 overflow-hidden bg-gray-800" style={{ minHeight: 0 }}>
            {/* Header */}
            <div className={`flex items-center justify-between px-3 py-2 border-b border-gray-700 flex-shrink-0 ${editMode ? 'bg-gray-750' : ''}`}>
                <div className="flex items-center gap-2">
                    {template && <span className="text-sm">{template.icon}</span>}
                    <span className="text-xs font-semibold text-gray-300 uppercase tracking-wide">{title}</span>
                </div>
                <div className="flex items-center gap-1">
                    {editMode && isConfigurable && (
                        <button
                            onClick={(e) => { e.stopPropagation(); setConfigOpen(o => !o); }}
                            className={`w-5 h-5 flex items-center justify-center rounded transition-colors text-xs ${
                                configOpen ? 'text-blue-400 bg-gray-700' : 'text-gray-500 hover:text-blue-400 hover:bg-gray-700'
                            }`}
                            title="Configure widget"
                        >
                            ⚙
                        </button>
                    )}
                    {editMode && (
                        <button
                            onClick={(e) => { e.stopPropagation(); onRemove(widget.id); }}
                            className="w-5 h-5 flex items-center justify-center rounded text-gray-500 hover:text-red-400 hover:bg-gray-700 transition-colors text-sm leading-none"
                            title="Remove widget"
                        >
                            ×
                        </button>
                    )}
                </div>
            </div>
            {/* Body */}
            <div className="flex-1 overflow-hidden h-0">
                <div className="h-full p-3">
                    {renderWidget(widget, configOpen, onConfigChange)}
                </div>
            </div>
        </div>
    );
}

// ─────────────────────────────────────────────
// Dashboard
// ─────────────────────────────────────────────
export default function Dashboard() {
    const [widgets, setWidgets] = useState<WidgetInstance[]>([]);
    const [editMode, setEditMode] = useState(false);
    const [showAddModal, setShowAddModal] = useState(false);
    const [loading, setLoading] = useState(true);
    const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Load saved layout from backend on mount
    useEffect(() => {
        fetchDashboardLayout()
            .then(({ layout }) => {
                setWidgets(layout && layout.length > 0 ? (layout as WidgetInstance[]) : DEFAULT_WIDGETS);
            })
            .catch(() => setWidgets(DEFAULT_WIDGETS))
            .finally(() => setLoading(false));
    }, []);

    // Debounced save to backend
    const scheduleSave = useCallback((updated: WidgetInstance[]) => {
        if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
        saveTimerRef.current = setTimeout(() => {
            saveDashboardLayout(updated).catch(console.error);
        }, 800);
    }, []);

    function getSizeConstraints(type: string) {
        const t = getTemplate(type);
        if (!t) return {};
        return {
            minW: t.defaultSize.minW,
            minH: t.defaultSize.minH,
            maxW: t.defaultSize.maxW,
            maxH: t.defaultSize.maxH,
        };
    }

    const layouts = {
        lg: widgets.map(w => ({ i: w.id, x: w.x, y: w.y, w: w.w, h: w.h, ...getSizeConstraints(w.type) })),
    };

    function handleLayoutChange(_layout: any, allLayouts: any) {
        if (!allLayouts.lg) return;
        const updated = widgets.map(w => {
            const pos = allLayouts.lg.find((l: any) => l.i === w.id);
            if (!pos) return w;
            return { ...w, x: pos.x, y: pos.y, w: pos.w, h: pos.h };
        });
        setWidgets(updated);
        scheduleSave(updated);
    }

    function addWidget(template: WidgetTemplate) {
        const newWidget: WidgetInstance = {
            id: uuidv4(),
            type: template.type,
            config: template.defaultConfig ?? {},
            x: 0,
            y: Infinity,
            w: template.defaultSize.w,
            h: template.defaultSize.h,
        };
        const updated = [...widgets, newWidget];
        setWidgets(updated);
        scheduleSave(updated);
        setShowAddModal(false);
    }

    function removeWidget(id: string) {
        const updated = widgets.filter(w => w.id !== id);
        setWidgets(updated);
        scheduleSave(updated);
    }

    function handleConfigChange(id: string, config: Record<string, unknown>) {
        setWidgets(prev => {
            const updated = prev.map(w => w.id === id ? { ...w, config } : w);
            scheduleSave(updated);
            return updated;
        });
    }

    function resetToDefaults() {
        const fresh = DEFAULT_WIDGETS.map(w => ({ ...w, id: uuidv4() }));
        setWidgets(fresh);
        scheduleSave(fresh);
    }

    if (loading) {
        return (
            <div className="flex items-center justify-center" style={{ minHeight: 200 }}>
                <p className="text-gray-500 animate-pulse">Loading dashboard…</p>
            </div>
        );
    }

    return (
        <div>
            {/* Header bar */}
            <div className="max-w-4xl mx-auto px-6 py-8 stagger">
                <div className="flex items-baseline justify-between gap-4">
                    <div>
                        <h1 className="text-xl font-semibold">Dashboard</h1>
                        <p className="text-xs text-gray-500 mt-0.5">
                            {editMode ? 'Drag to rearrange, resize corners, or remove widgets.' : 'Your customizable home view.'}
                        </p>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                        {editMode && (
                            <>
                                <button
                                    onClick={() => setShowAddModal(true)}
                                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 rounded text-xs font-medium transition-colors"
                                >
                                    + Add Widget
                                </button>
                                <button
                                    onClick={resetToDefaults}
                                    className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 rounded text-xs font-medium transition-colors text-gray-300"
                                >
                                    Reset to Defaults
                                </button>
                            </>
                        )}
                        <button
                            onClick={() => setEditMode(e => !e)}
                            className={`px-3 py-1.5 rounded text-xs font-medium transition-colors ${
                                editMode
                                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                                    : 'bg-gray-700 hover:bg-gray-600 text-gray-300'
                            }`}
                        >
                            {editMode ? '✓ Done' : '⚙ Customize'}
                        </button>
                    </div>
                </div>
            </div>

            {/* Grid */}
            <div className="px-4 pb-8">
                <ResponsiveGridLayout
                    className="layout"
                    layouts={layouts}
                    breakpoints={{ lg: 1200, md: 996, sm: 768, xs: 480, xxs: 0 }}
                    cols={{ lg: 12, md: 10, sm: 6, xs: 4, xxs: 2 }}
                    rowHeight={60}
                    isDraggable={editMode}
                    isResizable={editMode}
                    draggableHandle=".widget-drag-handle"
                    margin={[12, 12]}
                    containerPadding={[0, 0]}
                    onLayoutChange={handleLayoutChange}
                >
                    {widgets.map(widget => (
                        <div key={widget.id} className={editMode ? 'widget-drag-handle' : ''}>
                            <WidgetCard
                                widget={widget}
                                editMode={editMode}
                                onRemove={removeWidget}
                                onConfigChange={(cfg) => handleConfigChange(widget.id, cfg)}
                            />
                        </div>
                    ))}
                </ResponsiveGridLayout>

                {widgets.length === 0 && (
                    <div className="flex flex-col items-center justify-center py-24 text-center">
                        <p className="text-4xl mb-3">📊</p>
                        <p className="text-gray-400">Your dashboard is empty.</p>
                        <button
                            onClick={() => { setEditMode(true); setShowAddModal(true); }}
                            className="mt-4 px-4 py-2 bg-blue-600 hover:bg-blue-500 rounded text-sm font-medium transition-colors"
                        >
                            + Add Your First Widget
                        </button>
                    </div>
                )}
            </div>

            {/* Add widget modal */}
            {showAddModal && (
                <AddWidgetModal
                    onAdd={addWidget}
                    onClose={() => setShowAddModal(false)}
                    existing={widgets.map(w => w.type)}
                />
            )}

            {/* Chat Window */}
            <ChatWindow context={undefined} />
        </div>
    );
}

