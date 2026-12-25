import type { Filter } from "./filters";

const VIEWS = ["best", "table", "mods", "notes"] as const;

export type View = (typeof VIEWS)[number];

export interface UrlState {
    view: View;
    search: string;
    showUpgraded: boolean;
    sort: { id: string; desc: boolean } | null;
    filters: Filter[];
    /** The vehicle type chosen on the modifications page. */
    vehicleType: string;
}

const FILTER_PREFIXES = { choice: "is.", range: "in.", text: "has." } as const;
const VALUE_SEPARATOR = "|";
const RANGE_SEPARATOR = "~";

function parseLimit(text: string | undefined): number | undefined {
    const value = text ? Number(text) : NaN;
    return Number.isFinite(value) ? value : undefined;
}

function parseFilter(name: string, value: string): Filter | null {
    if (name.startsWith(FILTER_PREFIXES.choice)) {
        const key = name.slice(FILTER_PREFIXES.choice.length);
        return { kind: "choice", key, values: value.split(VALUE_SEPARATOR).filter(Boolean) };
    }
    if (name.startsWith(FILTER_PREFIXES.range)) {
        const [min, max] = value.split(RANGE_SEPARATOR);
        return {
            kind: "range",
            key: name.slice(FILTER_PREFIXES.range.length),
            min: parseLimit(min),
            max: parseLimit(max),
        };
    }
    if (name.startsWith(FILTER_PREFIXES.text)) {
        return { kind: "text", key: name.slice(FILTER_PREFIXES.text.length), query: value };
    }
    return null;
}

function filterValue(filter: Filter): string {
    switch (filter.kind) {
        case "choice":
            return filter.values.join(VALUE_SEPARATOR);
        case "range":
            return `${filter.min ?? ""}${RANGE_SEPARATOR}${filter.max ?? ""}`;
        case "text":
            return filter.query;
    }
}

export function parseUrl(query: string): UrlState {
    const parameters = new URLSearchParams(query);
    const sort = parameters.get("sort");
    return {
        view: VIEWS.find((view) => view === parameters.get("view")) ?? "best",
        search: parameters.get("q") ?? "",
        showUpgraded: parameters.get("stats") === "upgraded",
        sort: sort ? { id: sort.replace(/^-/, ""), desc: sort.startsWith("-") } : null,
        vehicleType: parameters.get("type") ?? "",
        filters: [...parameters].flatMap(([name, value]) => parseFilter(name, value) ?? []),
    };
}

export function buildUrl(state: UrlState): string {
    const parameters = new URLSearchParams();
    if (state.view !== "best") {
        parameters.set("view", state.view);
    }
    if (state.vehicleType) {
        parameters.set("type", state.vehicleType);
    }
    if (state.search) {
        parameters.set("q", state.search);
    }
    if (state.showUpgraded) {
        parameters.set("stats", "upgraded");
    }
    if (state.sort) {
        parameters.set("sort", (state.sort.desc ? "-" : "") + state.sort.id);
    }
    for (const filter of state.filters) {
        parameters.set(FILTER_PREFIXES[filter.kind] + filter.key, filterValue(filter));
    }
    const query = parameters.toString();
    return query ? `?${query}` : "";
}
