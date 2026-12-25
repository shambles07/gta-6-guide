import type { Catalog, Vehicle } from "./types";

/** Parts that the game files list and price without saying which vehicles take them. */
const SHOP_ONLY_PARTS = [
    "engine", "transmission", "turbo", "nitrous", "brakes", "suspension", "tires", "armor", "wheels", "livery",
];

/** Sources that read the game files rather than check in the game. */
const GAME_FILE_SOURCES = ["leonidapedia", "leonidapedia-models"];

export interface Check {
    fact: string;
    inExport: "Missing" | "Partly" | "Only a hint";
    detail: string;
    how: string;
    isDone: (vehicle: Vehicle) => boolean;
}

/** The facts that someone has to check in the game, most useful first. */
export const CHECKS: Check[] = [
    {
        fact: "Tracker and key type",
        inExport: "Only a hint",
        detail: "Descriptions mention “modern” or “advanced” security, but not the tracker, alarm, or keyless entry.",
        how: "Scan the parked car with WAiNK and copy what it shows.",
        isDone: ({ attributes }) => attributes.tracker !== undefined && attributes.entry !== undefined,
    },
    {
        fact: "Which engines, tires, lift kits, wheels, and liveries fit",
        inExport: "Partly",
        detail: "Every part and price is listed, but not which vehicles take it.",
        how: "Drive it to a mod shop, open each menu, and answer yes or no for each type.",
        isDone: ({ modifications }) => SHOP_ONLY_PARTS.every((key) => modifications[key]),
    },
    {
        fact: "Stats after upgrades",
        inExport: "Missing",
        detail: "Only the stock ratings are in the files.",
        how: "Fit the best parts, then copy the five stat bars or attach a screenshot.",
        isDone: ({ upgraded }) => upgraded.speed !== undefined,
    },
    {
        fact: "Real top speed and 0–60",
        inExport: "Missing",
        detail: "The files hold the gearing limit and power, not measured results.",
        how: "Time it on a long, flat road.",
        isDone: ({ attributes }) => attributes.topSpeedMph !== undefined && attributes.zeroToSixtySeconds !== undefined,
    },
    {
        fact: "What it really sells for",
        inExport: "Partly",
        detail: "The base price is listed. The 10% bonus is worked out from published prices.",
        how: "Sell one in good condition and note the amount.",
        isDone: ({ observations }) =>
            (observations.sellValue ?? []).some(({ sourceId }) => !GAME_FILE_SOURCES.includes(sourceId)),
    },
    {
        fact: "Exact places and times it appears",
        inExport: "Partly",
        detail: "The files give the areas where traffic is likely to include it.",
        how: "When you find one parked, note the spot and the time of day.",
        isDone: ({ spawns }) => spawns.some(({ detail }) => detail),
    },
];

/** Lists the vehicles worth checking, most valuable first. Standouts repeat their base vehicle, so they are left out. */
export function vehiclesToCheck({ vehicles, progression }: Catalog): Vehicle[] {
    const value = ({ attributes }: Vehicle) => Number(attributes.sellValue ?? 0);
    return vehicles
        .filter(
            ({ attributes }) =>
                attributes.standoutSet === undefined && progression.sellableClasses.includes(String(attributes.class)),
        )
        .toSorted((a, b) => value(b) - value(a) || a.name.localeCompare(b.name));
}

export const missingChecks = (vehicle: Vehicle) => CHECKS.filter(({ isDone }) => !isDone(vehicle));
