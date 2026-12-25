export type AttributeValue = string | number | boolean;

export interface Field {
    key: string;
    label: string;
    type: "number" | "category" | "text" | "boolean";
    group: string;
    format?:
        | "money"
        | "rating"
        | "year"
        | "kg"
        | "litres"
        | "mph"
        | "hp"
        | "rpm"
        | "newtonMetres"
        | "degrees"
        | "metres"
        | "seconds"
        | "lap";
    values?: string[];
    upgradable?: boolean;
    lowerIsBetter?: boolean;
}

export interface ModificationType {
    key: string;
    label: string;
    category: string;
}

export interface Source {
    id: string;
    name: string;
    url?: string;
    licence?: string;
}

export interface Observation {
    value: AttributeValue;
    sourceId: string;
    url?: string;
    checkedOn: string;
}

export interface Part {
    name: string;
    price?: number;
}

export interface Modification {
    supported: boolean;
    /** How many parts of this type fit. The prices are the cheapest and dearest. */
    options?: number;
    price?: number;
    maxPrice?: number;
    /** The parts whose names are known, cheapest first. */
    parts?: Part[];
    shop?: string;
    upgraded?: Record<string, number>;
}

export interface Spawn {
    area: string;
    detail?: string;
}

export interface MapLink {
    label: string;
    url: string;
}

export interface Vehicle {
    id: string;
    name: string;
    /** Where the picture comes from. The server keeps a copy at /api/photos. */
    photo?: string;
    attributes: Record<string, AttributeValue>;
    observations: Record<string, Observation[]>;
    conflicts: string[];
    upgraded: Record<string, number>;
    modifications: Record<string, Modification & { sourceId: string; checkedOn: string }>;
    spawns: (Spawn & { sourceId: string })[];
    mapLinks: MapLink[];
}

export type UnlockKey = "sellUntracked" | "sellStandard" | "keyCloner" | "sellAdvanced";

export interface Unlock {
    key: UnlockKey;
    label: string;
    shortLabel: string;
    chapter: number;
    /** First chapter where this is certain to be unlocked, or null if optional. */
    completeBy: number | null;
    requirement: string;
}

export interface Progression {
    source: { name: string; url: string; checkedOn: string };
    chapters: { number: number; name: string }[];
    unlocks: Unlock[];
    sellableClasses: string[];
}

export interface ModShop {
    name: string;
    area: string;
    county: string;
    vehicles: "cars" | "motorcycles";
    speciality: string;
    bestFor: string;
}

/** An upgrade that is on sale but not tied to a vehicle in the game files. */
export interface SharedUpgrade {
    name: string;
    category: string;
    options: number;
    price?: number;
    maxPrice?: number;
    note?: string;
}

export interface Workshops {
    source: { name: string; url: string; checkedOn: string };
    shops: ModShop[];
    sharedUpgrades: SharedUpgrade[];
}

export interface Catalog {
    fields: Field[];
    modificationTypes: ModificationType[];
    progression: Progression;
    mapProviders: { name: string; url: string }[];
    workshops: Workshops;
    sources: Source[];
    vehicles: Vehicle[];
}

export interface NoteRecord {
    name: string;
    checkedOn?: string;
    attributes?: Record<string, AttributeValue>;
    upgraded?: Record<string, number>;
    modifications?: Record<string, Modification>;
    spawns?: Spawn[];
    mapLinks?: MapLink[];
}

export interface FieldNote {
    id: string;
    createdAt: string;
    gameVersion?: string;
    comment?: string;
    screenshot?: string;
    record: NoteRecord;
}
