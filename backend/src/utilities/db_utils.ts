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