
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
