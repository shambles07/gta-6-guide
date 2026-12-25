import type { Catalog, ModificationType, Vehicle } from "./types";

export interface PartSummary {
    /** Vehicles that take this kind of part. */
    fits: number;
    /** Vehicles of this type whose parts could be matched in the game files. */
    checked: number;
    /** Vehicles where it is not known either way. */
    unknown: number;
    lowest?: number;
    highest?: number;
}

export interface TypeSummary {
    name: string;
    vehicleCount: number;
    /** Summaries of the parts that at least one vehicle takes, by modification key. */
    parts: Map<string, PartSummary>;
}

/** Combines a modification type's support and prices across several vehicles. */
export function summarizePart(vehicles: Vehicle[], key: string): PartSummary {
    const known = vehicles.flatMap(({ modifications }) => modifications[key] ?? []);
    const supported = known.filter((modification) => modification.supported);
    const prices = supported.flatMap(({ price, maxPrice }) => [price, maxPrice ?? price]).filter((price) => price !== undefined);
    return {
        fits: supported.length,
        checked: vehicles.length,
        unknown: vehicles.length - known.length,
        lowest: prices.length > 0 ? Math.min(...prices) : undefined,
        highest: prices.length > 0 ? Math.max(...prices) : undefined,
    };
}

/** Lists each vehicle type with the parts its vehicles can take. Standouts repeat their base vehicle, so they are left out. */
export function summarizeTypes({ vehicles, modificationTypes }: Catalog): TypeSummary[] {
    const withParts = vehicles.filter(
        ({ attributes, modifications }) =>
            attributes.standoutSet === undefined &&
            attributes.class !== undefined &&
            Object.keys(modifications).length > 0,
    );
    return [...Map.groupBy(withParts, ({ attributes }) => String(attributes.class))]
        .map(([name, members]) => ({
            name,
            vehicleCount: members.length,
            parts: new Map(
                modificationTypes
                    .map(({ key }) => [key, summarizePart(members, key)] as const)
                    .filter(([, { fits }]) => fits > 0),
            ),
        }))
        .filter(({ parts }) => parts.size > 0)
        .toSorted((a, b) => b.vehicleCount - a.vehicleCount || a.name.localeCompare(b.name));
}

/** Writes "7 of 22", or "at least 7 of 22" when some vehicles are unknown. */
export function describeFit({ fits, checked, unknown }: PartSummary): string {
    return `${unknown > 0 ? "at least " : ""}${fits} of ${checked}`;
}

/** Keeps the modification types that at least one vehicle type can take. */
export function usedTypes(types: ModificationType[], summaries: TypeSummary[]): ModificationType[] {
    return types.filter(({ key }) => summaries.some(({ parts }) => parts.has(key)));
}
