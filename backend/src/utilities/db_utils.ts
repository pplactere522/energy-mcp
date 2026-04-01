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