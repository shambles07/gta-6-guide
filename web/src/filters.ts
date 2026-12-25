import { likelyTracker } from "./eligibility";
import { formatMoney, formatValue } from "./format";
import type { AttributeValue, Catalog, Field, Vehicle } from "./types";

/** Stands for a missing value in choice filters. */
export const UNKNOWN_CHOICE = "unknown";

const MODIFICATION_PREFIX = "mod:";

export type Filter =
    | { kind: "choice"; key: string; values: string[] }
    | { kind: "range"; key: string; min?: number; max?: number }
    | { kind: "text"; key: string; query: string };

export interface FilterTarget {
    key: string;
    label: string;
    group: string;
    kind: Filter["kind"];
    field?: Field;
}

const CHOICE_LABELS: Record<string, string> = { yes: "Yes", no: "No", [UNKNOWN_CHOICE]: "Unknown" };

export const choiceLabel = (choice: string) => CHOICE_LABELS[choice] ?? choice;

export const modificationKey = (type: string) => MODIFICATION_PREFIX + type;

/** Lists everything that can be filtered, in display order. */
export function filterTargets(catalog: Catalog): FilterTarget[] {
    const kinds = { number: "range", text: "text", category: "choice", boolean: "choice" } as const;
    return [
        { key: "name", label: "Vehicle", group: "Identity", kind: "text" as const },
        ...catalog.fields.map((field) => ({
            key: field.key,
            label: field.label,
            group: field.group,
            kind: kinds[field.type],
            field,
        })),
        { key: "spawnArea", label: "Spawn area", group: "Location", kind: "choice" as const },
        ...catalog.modificationTypes.map(({ key, label, category }) => ({
            key: modificationKey(key),
            label,
            group: `Modifications: ${category}`,
            kind: "choice" as const,
        })),
    ];
}

export function isEmptyFilter(filter: Filter): boolean {
    switch (filter.kind) {
        case "choice":
            return filter.values.length === 0;
        case "range":
            return filter.min === undefined && filter.max === undefined;
        case "text":
            return filter.query.trim() === "";
    }
}

/** Swaps in a new version of one filter, dropping it when it no longer does anything. */
export function replaceFilter(filters: Filter[], next: Filter): Filter[] {
    const exists = filters.some(({ key }) => key === next.key);
    const updated = exists ? filters.map((filter) => (filter.key === next.key ? next : filter)) : [...filters, next];
    return updated.filter((filter) => !isEmptyFilter(filter));
}

/** Describes an active filter in a few words, such as "Acceleration: 7 or more". */
export function describeFilter(filter: Filter, { label, field }: FilterTarget): string {
    if (filter.kind === "text") {
        return `${label}: contains “${filter.query.trim()}”`;
    }
    if (filter.kind === "choice") {
        const chosen = filter.values.map(choiceLabel);
        return `${label}: ${chosen.length > 3 ? `${chosen.length} chosen` : chosen.join(", ")}`;
    }
    const write = (value: number) => (field && field.format !== "rating" ? formatValue(field, value) : String(value));
    const { min, max } = filter;
    if (min !== undefined && max !== undefined) {
        return `${label}: ${write(min)} to ${write(max)}`;
    }
    return min !== undefined ? `${label}: ${write(min)} or more` : `${label}: ${write(max ?? 0)} or less`;
}

export interface Bin {
    from: number;
    to: number;
    count: number;
}

/** Splits numbers into equal steps to show how they are spread. */
export function histogram(values: number[], binCount: number): Bin[] {
    const lowest = Math.min(...values);
    const highest = Math.max(...values);
    if (values.length === 0 || lowest === highest) {
        return [];
    }
    const step = (highest - lowest) / binCount;
    const bins = Array.from({ length: binCount }, (_, index) => ({
        from: lowest + index * step,
        to: lowest + (index + 1) * step,
        count: 0,
    }));
    for (const value of values) {
        const bin = bins[Math.min(binCount - 1, Math.floor((value - lowest) / step))];
        if (bin) {
            bin.count += 1;
        }
    }
    return bins;
}

const RATING_SHORTCUTS = [6, 7, 8];
const SHORTCUT_SHARES = [0.5, 0.75, 0.9];

/** Suggests useful minimums: round numbers that half, a quarter, and a tenth of vehicles reach. */
export function suggestMinimums(field: Field, values: number[]): number[] {
    if (field.format === "rating") {
        return RATING_SHORTCUTS;
    }
    if (field.format === "lap" || field.lowerIsBetter || values.length < 10) {
        return [];
    }
    const sorted = values.toSorted((a, b) => a - b);
    const rounded = SHORTCUT_SHARES.map((share) => {
        const value = sorted[Math.floor(share * (sorted.length - 1))] ?? 0;
        return field.format === "year" ? value : Number(value.toPrecision(value >= 1000 ? 1 : 2));
    });
    return [...new Set(rounded)].filter((value) => value > (sorted[0] ?? 0));
}

export function shortcutLabel(field: Field, minimum: number): string {
    if (field.format === "money" && minimum >= 1000) {
        return `${formatMoney(minimum / 1000)}k+`;
    }
    return field.format === "rating" ? `${minimum}+` : `${formatValue(field, minimum)}+`;
}

function readTracker(vehicle: Vehicle): AttributeValue | undefined {
    const likely = likelyTracker(vehicle);
    return vehicle.attributes.tracker ?? (likely && `${likely} (likely)`);
}

/** Reads an attribute, swapping in the upgraded figure when asked to. */
export function readAttribute(
    vehicle: Vehicle,
    key: string,
    upgradable: boolean,
    showUpgraded: boolean,
): AttributeValue | undefined {
    if (key === "tracker") {
        return readTracker(vehicle);
    }
    return upgradable && showUpgraded ? vehicle.upgraded[key] : vehicle.attributes[key];
}

export function modificationAnswer(vehicle: Vehicle, type: string): "yes" | "no" | undefined {
    const modification = vehicle.modifications[type];
    return modification && (modification.supported ? "yes" : "no");
}

function choicesFor(vehicle: Vehicle, key: string): string[] {
    if (key.startsWith(MODIFICATION_PREFIX)) {
        return [modificationAnswer(vehicle, key.slice(MODIFICATION_PREFIX.length)) ?? UNKNOWN_CHOICE];
    }
    if (key === "spawnArea") {
        const areas = [...new Set(vehicle.spawns.map((spawn) => spawn.area))];
        return areas.length > 0 ? areas : [UNKNOWN_CHOICE];
    }
    const value = key === "tracker" ? readTracker(vehicle) : vehicle.attributes[key];
    if (typeof value === "boolean") {
        return [value ? "yes" : "no"];
    }
    return [value === undefined ? UNKNOWN_CHOICE : String(value)];
}

/** Lists the choices for a filter with how many vehicles have each one. */
export function countChoices(vehicles: Vehicle[], key: string): [choice: string, count: number][] {
    const counts = new Map<string, number>();
    for (const vehicle of vehicles) {
        for (const choice of choicesFor(vehicle, key)) {
            counts.set(choice, (counts.get(choice) ?? 0) + 1);
        }
    }
    if (key.startsWith(MODIFICATION_PREFIX)) {
        return ["yes", "no", UNKNOWN_CHOICE].map((choice) => [choice, counts.get(choice) ?? 0]);
    }
    return [...counts].sort(([a], [b]) => {
        const unknownLast = Number(a === UNKNOWN_CHOICE) - Number(b === UNKNOWN_CHOICE);
        return unknownLast || a.localeCompare(b);
    });
}

export function matchesFilter(vehicle: Vehicle, filter: Filter, catalog: Catalog, showUpgraded: boolean): boolean {
    if (filter.kind === "choice") {
        return (
            filter.values.length === 0 ||
            choicesFor(vehicle, filter.key).some((choice) => filter.values.includes(choice))
        );
    }
    if (filter.kind === "text") {
        const text = String((filter.key === "name" ? vehicle.name : vehicle.attributes[filter.key]) ?? "").toLowerCase();
        return text.includes(filter.query.trim().toLowerCase());
    }
    if (filter.min === undefined && filter.max === undefined) {
        return true;
    }
    const upgradable = catalog.fields.find((field) => field.key === filter.key)?.upgradable ?? false;
    const value = readAttribute(vehicle, filter.key, upgradable, showUpgraded);
    return typeof value === "number" && value >= (filter.min ?? -Infinity) && value <= (filter.max ?? Infinity);
}

/** Keeps vehicles that contain every search word and pass every filter. */
export function applyFilters(catalog: Catalog, filters: Filter[], search: string, showUpgraded: boolean): Vehicle[] {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean);
    return catalog.vehicles.filter((vehicle) => {
        const text = `${vehicle.name} ${vehicle.attributes.basedOn ?? ""}`.toLowerCase();
        return (
            words.every((word) => text.includes(word)) &&
            filters.every((filter) => matchesFilter(vehicle, filter, catalog, showUpgraded))
        );
    });
}
