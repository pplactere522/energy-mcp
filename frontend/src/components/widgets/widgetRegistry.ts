// Widget registry — add new widget templates here to make them available in the dashboard

export type WidgetSize = { w: number; h: number; minW?: number; minH?: number; maxW?: number; maxH?: number };

export interface WidgetTemplate {
    type: string;
    label: string;
    description: string;
    defaultSize: WidgetSize;
    defaultConfig?: Record<string, unknown>;
    icon: string; // Tailwind icon char or emoji for the picker
}

export const WIDGET_TEMPLATES: WidgetTemplate[] = [
    {
        type: 'welcome',
        label: 'Welcome',
        description: 'A welcome message and quick system overview.',
        defaultSize: { w: 4, h: 3, minW: 2, minH: 2 },
        icon: '👋',
    },
    {
        type: 'facility_summary',
        label: 'Facility Summary',
        description: 'Key facility stats: anomalies, PQ events, and device count.',
        defaultSize: { w: 4, h: 3, minW: 3, minH: 3 },
        icon: '🏭',
    },
    {
        type: 'device',
        label: 'Device',
        description: 'A single device card (stats + trends) you can pin to the dashboard.',
        defaultSize: { w: 4, h: 5, minW: 3, minH: 4, maxW: 6 },
        defaultConfig: { deviceId: undefined },
        icon: '📟',
    },
    {
        type: 'device_health',
        label: 'Device Health',
        description: 'Health overview bar for all monitored devices.',
        defaultSize: { w: 6, h: 4, minW: 4, minH: 3 },
        icon: '❤️',
    },
    {
        type: 'quick_links',
        label: 'Quick Links',
        description: 'Shortcut navigation links to frequently used pages.',
        defaultSize: { w: 3, h: 3, minW: 2, minH: 2 },
        icon: '🔗',
    },
    {
        type: 'chat',
        label: 'Chat',
        description: 'Chat interface for real-time communication.',
        defaultSize: { w: 4, h: 3, minW: 3, minH: 2 },
        icon: '💬',
    },
    {
        type: 'chat_a2a',
        label: 'A2A Chat',
        description: 'Agent-to-Agent chat interface for energy analysis and advice.',
        defaultSize: { w: 5, h: 4, minW: 4, minH: 3 },
        icon: '🤖',
    },
    {
        type: 'clock',
        label: 'Clock & Date',
        description: 'Live clock and current date.',
        defaultSize: { w: 2, h: 2, minW: 2, minH: 2, maxW: 3 },
        icon: '🕐',
    },
    {
        type: 'map',
        label: 'Map',
        description: 'Pin a location onto a map.',
        defaultSize: { w: 6, h: 4, minW: 4, minH: 4 },
        icon: '🗺️',        
    },
    {
        type: 'readings_chart',
        label: 'Readings Chart',
        description: 'Line chart showing readings over time for one or more devices.',
        defaultSize: { w: 6, h: 5, minW: 4, minH: 4 },
        defaultConfig: { deviceIds: [], field: 'readings.voltage.a' },
        icon: '📈',
    },
];

export function getTemplate(type: string): WidgetTemplate | undefined {
    return WIDGET_TEMPLATES.find(t => t.type === type);
}

// ─────────────────────────────────────────────
// Widget instance (stored in DB per user)
// ─────────────────────────────────────────────
export interface WidgetInstance {
    id: string;            // unique instance id (uuid)
    type: string;          // matches WidgetTemplate.type
    title?: string;        // optional user-defined title override
    config: Record<string, unknown>;
    // react-grid-layout position
    x: number;
    y: number;
    w: number;
    h: number;
}

// Default layout shown to new users (no saved layout in DB)
export const DEFAULT_WIDGETS: WidgetInstance[] = [
    { id: 'default-welcome',          type: 'welcome',          config: {}, x: 0, y: 0,  w: 4, h: 3 },
    { id: 'default-facility-summary', type: 'facility_summary', config: {}, x: 4, y: 0,  w: 4, h: 3 },
    { id: 'default-device-health',    type: 'device_health',    config: {}, x: 0, y: 3,  w: 6, h: 4 },
    { id: 'default-quick-links',      type: 'quick_links',      config: {}, x: 6, y: 0,  w: 2, h: 3 },
    { id: 'default-clock',            type: 'clock',            config: {}, x: 8, y: 0,  w: 2, h: 3 },
];
