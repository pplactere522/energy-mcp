export const CHART_FIELDS = [
  { label: 'Voltage AN', value: 'readings.voltage.a' },
  { label: 'Voltage BN', value: 'readings.voltage.b' },
  { label: 'Voltage CN', value: 'readings.voltage.c' },
  { label: 'Current A',  value: 'readings.current.a' },
  { label: 'Current B',  value: 'readings.current.b' },
  { label: 'Current C',  value: 'readings.current.c' },
  { label: 'Power Factor', value: 'readings.powerfactor.total' },
  { label: 'Frequency', value: 'readings.frequency' },
  { label: 'Watts',      value: 'readings.watts.total' },
  { label: 'Wh Q14',     value: 'energy.wh.q14' },
  { label: 'Wh Q23',     value: 'energy.wh.q23' },
];

export const CHART_HOURS_OPTIONS = [
  { label: '6h',  value: 6 },
  { label: '24h', value: 24 },
  { label: '48h', value: 48 },
  { label: '7d',  value: 168 },
];

export const CHART_LINE_COLORS = [
  '#6366f1', '#f59e0b', '#10b981', '#ef4444',
  '#3b82f6', '#ec4899', '#14b8a6', '#f97316',
  '#8b5cf6', '#84cc16',
];