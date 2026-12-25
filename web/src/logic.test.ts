import { describe, expect, it } from "vitest";
import { checkEligibility, progressForChapter } from "./eligibility";
import { applyFilters, countChoices, type Filter } from "./filters";
import { formatValue } from "./format";
import type { AttributeValue, Catalog, Progression, Vehicle } from "./types";
import { buildUrl, parseUrl, type UrlState } from "./url-state";
import progressionData from "../../data/progression.json";

const progression = progressionData as Progression;

function vehicle(name: string, attributes: Record<string, AttributeValue>, extra: Partial<Vehicle> = {}): Vehicle {
    return {
        id: name,
        name,
        attributes,
        observations: {},
        conflicts: [],
        upgraded: {},
        modifications: {},
        spawns: [],
        mapLinks: [],
        ...extra,
    };
}

const winch = { supported: true, sourceId: "field-notes", checkedOn: "2026-12-25" };
const bison = vehicle(
    "Bison",
    { class: "Pickups", speed: 5 },
    { upgraded: { speed: 7 }, modifications: { winch }, spawns: [{ area: "Hamlet", sourceId: "x" }] },
);
const thrax = vehicle("Thrax", { class: "Super", speed: 8.7 });
const catalog: Catalog = {
    fields: [
        { key: "class", label: "Class", type: "category", group: "Identity" },
        { key: "speed", label: "Speed", type: "number", group: "Performance", upgradable: true },
    ],
    modificationTypes: [{ key: "winch", label: "Winch", category: "Towing" }],
    progression,
    mapProviders: [],
    sources: [],
    vehicles: [bison, thrax],
};

const names = (filters: Filter[], search = "", upgraded = false) =>
    applyFilters(catalog, filters, search, upgraded).map(({ name }) => name);

describe("filters", () => {
    it("combines filters with search", () => {
        expect(names([])).toEqual(["Bison", "Thrax"]);
        expect(names([], "thr")).toEqual(["Thrax"]);
        expect(
            names([
                { kind: "range", key: "speed", min: 4 },
                { kind: "choice", key: "class", values: ["Pickups"] },
            ]),
        ).toEqual(["Bison"]);
    });

    it("filters on modification support, including unknown", () => {
        expect(names([{ kind: "choice", key: "mod:winch", values: ["yes"] }])).toEqual(["Bison"]);
        expect(names([{ kind: "choice", key: "mod:winch", values: ["unknown"] }])).toEqual(["Thrax"]);
        expect(countChoices(catalog.vehicles, "mod:winch")).toEqual([["yes", 1], ["no", 0], ["unknown", 1]]);
    });

    it("uses upgraded stats when they are shown", () => {
        const fast: Filter[] = [{ kind: "range", key: "speed", min: 6 }];
        expect(names(fast)).toEqual(["Thrax"]);
        expect(names(fast, "", true)).toEqual(["Bison"]);
    });
});

describe("eligibility", () => {
    const check = (attributes: Record<string, AttributeValue>, chapter: number) =>
        checkEligibility(vehicle("Car", { class: "Super", ...attributes }), progressForChapter(progression, chapter), progression)
            .status;

    it("waits for unlocks that happen partway through a chapter", () => {
        const untracked = { tracker: "None", entry: "Standard key" };
        expect(check(untracked, 2)).toBe("locked");
        expect(check(untracked, 3)).toBe("ready");
    });

    it("needs the key cloner and the right buyer", () => {
        expect(check({ tracker: "Standard", entry: "Keyless" }, 3)).toBe("locked");
        expect(check({ tracker: "Standard", entry: "Keyless" }, 4)).toBe("ready");
        expect(check({ tracker: "Advanced", entry: "Keyless" }, 5)).toBe("locked");
    });

    it("treats a security level as a hint, not a fact", () => {
        expect(check({ security: "Basic" }, 3)).toBe("ready");
        expect(check({ security: "Modern" }, 3)).toBe("check");
        expect(check({ security: "Modern" }, 4)).toBe("ready");
        expect(check({ security: "Advanced" }, 5)).toBe("check");
        expect(check({ security: "Basic", tracker: "Advanced" }, 4)).toBe("locked");
    });

    it("never presents missing facts as ready", () => {
        expect(check({}, 1)).toBe("locked");
        expect(check({}, 4)).toBe("check");
        expect(check({ class: "Boats" }, 5)).toBe("unsellable");
    });
});

describe("URL state", () => {
    it("survives a round trip", () => {
        const state: UrlState = {
            view: "table",
            search: "grotti",
            showUpgraded: true,
            sort: { id: "sellValue", desc: true },
            filters: [
                { kind: "choice", key: "standoutSet", values: ["Law & Order", "unknown"] },
                { kind: "range", key: "speed", min: 0, max: undefined },
                { kind: "text", key: "basedOn", query: "Ferrari" },
            ],
        };
        expect(parseUrl(buildUrl(state))).toEqual(state);
    });
});

describe("formatting", () => {
    it("formats lap times and missing values", () => {
        const lap = { key: "lap", label: "Lap", type: "number", group: "", format: "lap" } as const;
        expect(formatValue(lap, 181.49)).toBe("3:01.490");
        expect(formatValue(lap, undefined)).toBe("—");
    });
});
