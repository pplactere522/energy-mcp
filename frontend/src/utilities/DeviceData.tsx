export interface DeviceData {
    device_id: string;
    device_name: string;
    uid: string;
    status: string;
    last_Seen: string;
    anomaly_count: number;
    pq_event_count: number;
    latest_readings: Reading[];
    key_readings: DeviceReadings;
    recent_waveforms: Waveform[];
}

export interface Device {
    device_id: string;
    device_name: string;
    status: string;
    last_seen: string;
    anomalies: number;
    pq_events: number;
    latest: DeviceReadings;
    facility_id: string | null;
}

interface DeviceReadings {
    voltage_a: number | null;
    voltage_b: number | null;
    voltage_c: number | null;
    current_a: number | null;
    current_b: number | null;
    current_c: number | null;
    frequency: number | null;
    power_factor: number | null;
    watts_total: number | null;
    energy_wh_q14: number | null;
    energy_wh_q23: number | null;
    energy_vah_q14: number | null;
    energy_vah_q23: number | null; 
    energy_interval_wh_q14: number | null;
    energy_interval_wh_q23: number | null;
    energy_interval_varh_q12: number | null;
    energy_interval_varh_q34: number | null;    
    demand_interval_wh_q14: number | null;
    demand_interval_wh_q23: number | null;
    demand_interval_varh_q12: number | null;
    demand_interval_varh_q34: number | null;
    demand_interval_vah_q1234: number | null;
    demand_watt_pos_total: number | null;
    demand_watt_neg_total: number | null;    
    demand_var_pos_total: number | null;    
    demand_var_neg_total: number | null;    
    demand_va_total: number | null;    
}

export interface ReadingsResponse {
    field: string;
    device_id: string;
    readings: ReadingPoint[];
}


interface ReadingPoint {
    timestamp: string;
    value: number;
}

export interface Reading {
    field: string;
    value: number;
    timestamp: string;
}


export interface Waveform {
    id: string;
    trigger_type: string;
    trigger_time: string;
    duration: number | null;
    rms_van: number | null;
    rms_vbn: number | null;
    rms_vcn: number | null;
}

export interface DeviceHealthScore {
    device: string;
    score: number;
    reason: string;
}