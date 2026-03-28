function formatReading(value: number | null | undefined, fractionDigits: number = 1): string {
    if (value === null || value === undefined || Number.isNaN(value)) return 'N/A';
    return value.toFixed(fractionDigits);
}

function formatReadingWithUnit(
    value: number | null | undefined,
    unit: string,
    fractionDigits: number = 1
): string {
    const formatted = formatReading(value, fractionDigits);
    return formatted === 'N/A' ? formatted : `${formatted} ${unit}`;
}


export { formatReadingWithUnit, formatReading };