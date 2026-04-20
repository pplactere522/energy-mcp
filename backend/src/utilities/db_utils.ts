export type UserRole = 'super_admin' | 'operations_admin' | 'analyst' | 'viewer';

export interface User {
    id: number;
    uid: string;
    username: string;
    email: string;
    password_hash: string;
    role: UserRole;
    main_facility_id?: string | null;
    active: number;
    created_at: string;
    oauth_provider?: string | null;
    oauth_provider_id?: string | null;
    email_verified?: number;
}

export interface Role {
    id: number;
    name: UserRole;
}

export interface MeterInfo {
    name: string;
    serial: string;
    location: string;
}

export interface DigestSubscription {
  id: number;
  uid: string;
  email: string;
  frequency: 'daily' | 'weekly';
  day_of_week: number;
  send_time: string;
  active: number;
}

export interface Alert {
    id: number;
    uid: string;
    device_id: string;
    alert_type: string;
    threshold: number | null;
    email: string;
    active: number;
}

export interface ScheduledReport {
    id: number;
    uid: string;
    report_type: string;
    frequency: 'daily' | 'weekly';
    day_of_week: number;
    send_time: string;
    email: string;
    active: number;
}

export interface SmartAlert {
    id: number;
    uid: string;
    device_id: string;
    alert_type: string;
    threshold: number | null;
    email: string;
    active: number;
    created_at: string;
}

export interface Facility {
    id: number;
    facility_id: string;
    uid: string;
    name: string;
    /** Configured electricity rate for this facility. */
    rate_per_kwh: number;
    created_at: string;
}

export interface DashboardLayout {
    id: number;
    uid: string;
    layout_json: string;
    updated_at: string;
}

export interface RecentSummaryCounts {
    pqEvents: number;
    waveforms: number;
    alerts: number;
    smartAlerts: number;
    scheduledReports: number;
    adminActions: number;
}