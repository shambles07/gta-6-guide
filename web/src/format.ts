import type { AttributeValue, Field } from "./types";

export const UNKNOWN = "—";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const plain = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export const formatMoney = (value: number) => money.format(value);

function formatLap(totalSeconds: number): string {
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = (totalSeconds % 60).toFixed(3).padStart(6, "0");
    return `${minutes}:${seconds}`;
}

export function formatValue(field: Field, value: AttributeValue | undefined): string {
    if (value === undefined) {
        return UNKNOWN;
    }
    if (typeof value === "boolean") {
        return value ? "Yes" : "No";
    }
    if (typeof value === "string") {
        return value;
    }
    switch (field.format) {
        case "money":
            return formatMoney(value);
        case "rating":
            return value.toFixed(1);
        case "year":
            return String(value);
        case "kg":
            return `${plain.format(value)} kg`;
        case "litres":
            return `${plain.format(value)} L`;
        case "mph":
            return `${plain.format(value)} mph`;
        case "hp":
            return `${plain.format(value)} hp`;
        case "seconds":
            return `${plain.format(value)} s`;
        case "lap":
            return formatLap(value);
        default:
            return plain.format(value);
    }
}
