import { describe, expect, it } from "vitest";
import { checkEligibility, progressForChapter } from "./eligibility";
import {
    applyFilters,
    countChoices,
    describeFilter,
    filterTargets,
    histogram,
    replaceFilter,
    suggestMinimums,
    type Filter,
} from "./filters";
import { formatPriceRange, formatValue } from "./format";
import { describeFit, summarizeTypes } from "./modification-summary";
import { CHECKS, missingChecks, vehiclesToCheck } from "./research";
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

const winch = { supported: true, price: 1595, maxPrice: 1995, sourceId: "field-notes", checkedOn: "2026-12-25" };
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
    workshops: { source: { name: "", url: "", checkedOn: "" }, shops: [], sharedUpgrades: [] },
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

    it("filters likely trackers separately from recorded ones", () => {
        const guessed = vehicle("Guessed", { security: "Modern" });
        const recorded = vehicle("Recorded", { security: "Modern", tracker: "Standard" });
        expect(countChoices([guessed, recorded], "tracker")).toEqual([["Standard", 1], ["Standard (likely)", 1]]);
    });

    it("drops filters that no longer do anything", () => {
        const minimum: Filter = { kind: "range", key: "speed", min: 7 };
        expect(replaceFilter([], minimum)).toEqual([minimum]);
        expect(replaceFilter([minimum], { kind: "range", key: "speed" })).toEqual([]);
        expect(replaceFilter([minimum], { ...minimum, max: 9 })).toEqual([{ ...minimum, max: 9 }]);
    });

    it("describes active filters in plain words", () => {
        const describeKey = (filter: Filter) => {
            const target = filterTargets(catalog).find(({ key }) => key === filter.key);
            return target && describeFilter(filter, target);
        };
        expect(describeKey({ kind: "range", key: "speed", min: 7 })).toBe("Speed: 7 or more");
        expect(describeKey({ kind: "range", key: "speed", min: 0, max: 5 })).toBe("Speed: 0 to 5");
        expect(describeKey({ kind: "choice", key: "mod:winch", values: ["yes", "unknown"] })).toBe("Winch: Yes, Unknown");
        expect(describeKey({ kind: "text", key: "name", query: "bison" })).toBe("Vehicle: contains “bison”");
    });

    it("spreads values across a histogram without losing any", () => {
        const bins = histogram([1, 1, 5, 10], 3);
        expect(bins.map(({ count }) => count)).toEqual([2, 1, 1]);
        expect(histogram([4, 4], 3)).toEqual([]);
        expect(histogram([], 3)).toEqual([]);
    });

    it("suggests round minimums", () => {
        const price = { key: "price", label: "Price", type: "number", group: "", format: "money" } as const;
        const values = Array.from({ length: 101 }, (_, index) => 1000 + index * 193);
        expect(suggestMinimums(price, values)).toEqual([10000, 20000]);
        expect(suggestMinimums({ ...price, format: "rating" }, values)).toEqual([6, 7, 8]);
    });
});

describe("modification summary", () => {
    const van = vehicle("Van", { class: "Pickups" }, { modifications: { hood: { ...winch, supported: true } } });
    const standout = vehicle("Gold Bison", { class: "Pickups", standoutSet: "Gold" }, { modifications: { winch } });

    it("counts support, unknowns, and prices for each type", () => {
        const [pickups, ...others] = summarizeTypes({ ...catalog, vehicles: [bison, van, thrax, standout] });
        expect(others).toEqual([]);
        expect(pickups?.vehicleCount).toBe(2);
        const part = pickups?.parts.get("winch");
        expect(part).toEqual({ fits: 1, checked: 2, unknown: 1, lowest: 1595, highest: 1995 });
        expect(part && describeFit(part)).toBe("at least 1 of 2");
    });
});

describe("research", () => {
    it("lists the most valuable vehicles first and leaves out standouts", () => {
        const cheap = vehicle("Cheap", { class: "Super", sellValue: 10 });
        const dear = vehicle("Dear", { class: "Super", sellValue: 99, tracker: "None", entry: "Keyless" });
        const standout = vehicle("Standout", { class: "Super", sellValue: 500, standoutSet: "Gold" });
        const listed = vehiclesToCheck({ ...catalog, vehicles: [cheap, standout, dear] });
        expect(listed.map(({ name }) => name)).toEqual(["Dear", "Cheap"]);
        expect(missingChecks(cheap)).toHaveLength(CHECKS.length);
        expect(missingChecks(dear)).toHaveLength(CHECKS.length - 1);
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
            vehicleType: "Pickups",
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
    it("formats price ranges", () => {
        expect(formatPriceRange(230, 245)).toBe("$230 to $245");
        expect(formatPriceRange(1595)).toBe("$1,595");
        expect(formatPriceRange()).toBe("Price not known");
    });

    it("formats lap times and missing values", () => {
        const lap = { key: "lap", label: "Lap", type: "number", group: "", format: "lap" } as const;
        expect(formatValue(lap, 181.49)).toBe("3:01.490");
        expect(formatValue(lap, undefined)).toBe("—");
    });
});
