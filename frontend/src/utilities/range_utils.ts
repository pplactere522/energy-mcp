export type RangeReadingsResponse = {
    device_id: string;
    fields: string[];
    start: string;
    end: string;
    readings: { field: string; timestamp: string; value: number }[];
};

export function toLocalDateTimeString(date: Date) {
    const pad = (value: number) => value.toString().padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function parseToIsoString(localDateTime: string) {
    const parsed = new Date(localDateTime);
    return parsed.toISOString();
}