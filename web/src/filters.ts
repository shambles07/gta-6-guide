import type { AttributeValue, Catalog, Vehicle } from "./types";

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
}

export const modificationKey = (type: string) => MODIFICATION_PREFIX + type;

/** Lists everything that can be filtered, in display order. */
export function filterTargets(catalog: Catalog): FilterTarget[] {
    const kinds = { number: "range", text: "text", category: "choice", boolean: "choice" } as const;
    return [
        ...catalog.fields.map(({ key, label, group, type }) => ({ key, label, group, kind: kinds[type] })),
        { key: "spawnArea", label: "Spawn area", group: "Location", kind: "choice" as const },
        ...catalog.modificationTypes.map(({ key, label, category }) => ({
            key: modificationKey(key),
            label,
            group: `Modifications: ${category}`,
            kind: "choice" as const,
        })),
    ];
}

/** Reads an attribute, swapping in the upgraded figure when asked to. */
export function readAttribute(
    vehicle: Vehicle,
    key: string,
    upgradable: boolean,
    showUpgraded: boolean,
): AttributeValue | undefined {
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
    const value = vehicle.attributes[key];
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
        const text = String(vehicle.attributes[filter.key] ?? "").toLowerCase();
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
