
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