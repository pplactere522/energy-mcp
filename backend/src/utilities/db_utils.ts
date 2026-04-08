export interface User {
    id: number;
    uid: string;
    username: string;
    email: string;
    password_hash: string;
    role: 'admin' | 'customer';
    created_at: string;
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