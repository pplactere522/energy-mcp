
export interface SettingsData {
    name?: string;
    email?: string;
    notifyAnomalies?: boolean;
    notifyPQEvents?: boolean;
    notifyReports?: boolean;
    aiModel?: 'openai' | 'ollama';
    theme?: string;
}

export interface CompareData {
    field: string;
    hours: number;
    nameMap: Record<string, string>;
    data: Record<string, { timestamp: string; value: number }[]>;
}

export interface EnergyCostResult {
  reduction: number;
  hours: number;
  rate: number;
  facility_id?: string;
  totalCurrentCost: number;
  totalProjectedCost: number;
  totalSaving: number;
  narrative: string;
  devices: {
    device: string;
    avg_watts: number;
    current_kwh: number;
    current_cost: number;
    projected_kwh: number;
    projected_cost: number;
    saving: number;
  }[];
}

export interface DigestSubscription {
  email: string;
  frequency: 'daily' | 'weekly';
  dayOfWeek: number;
  sendTime: string;
}

export interface AlertConfig {
  id?: number;
  device_id: string;
  deviceIds?: string[];
  alert_type: string;
  threshold?: number;
  email: string;
}

export interface SmartAlertConfig {
  id?: number;
  device_id: string;
  deviceIds?: string[];
  alert_type: string;
  threshold?: number;
  email: string;
}

export interface ScheduledReportConfig {
  id?: number;
  report_type: string;
  frequency: 'daily' | 'weekly';
  day_of_week: number;
  send_time: string;
  email: string;
}

export interface AdminUser {
    id: number;
    uid: string;
    username: string;
    email: string;
    role: string;
    active: number;
    created_at: string;
}

export interface FacilityRecord {
    id: number;
    facility_id: string;
    uid: string;
    name: string;
    rate_per_kwh: number;
    created_at: string;
}

export interface AdminDevice {
    device_id: string;
    device_name: string | null;
    last_seen: string;
    facility_id: string | null;
}

/** Row from GET /devices (current user's meters) */
export interface MyDeviceListItem {
    device_id: string;
    device_name: string | null;
    last_seen: string;
    facility_id: string | null;
}

export interface SummaryRecentCounts {
    pqEvents: number;
    waveforms: number;
    alerts: number;
    smartAlerts: number;
    scheduledReports: number;
    adminActions: number;
}