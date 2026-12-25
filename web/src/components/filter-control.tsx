import { useMemo } from "react";
import {
    applyFilters,
    choiceLabel,
    countChoices,
    histogram,
    readAttribute,
    shortcutLabel,
    suggestMinimums,
    type Bin,
    type Filter,
    type FilterTarget,
} from "../filters";
import type { Catalog } from "../types";

const BIN_COUNT = 14;

/** Everything a filter control needs besides the column it controls. */
export interface FilterContext {
    catalog: Catalog;
    targets: FilterTarget[];
    filters: Filter[];
    search: string;
    showUpgraded: boolean;
    onFilter: (filter: Filter) => void;
}

interface Props extends FilterContext {
    target: FilterTarget;
}

/** Picks the right control for a column: a range, a list of choices, or text. */
export function FilterControl({ target, ...context }: Props) {
    const filter = context.filters.find(({ key }) => key === target.key);
    switch (target.kind) {
        case "range":
            return <RangeControl {...context} target={target} filter={filter?.kind === "range" ? filter : undefined} />;
        case "choice":
            return <ChoiceControl {...context} target={target} filter={filter?.kind === "choice" ? filter : undefined} />;
        case "text":
            return (
                <input
                    type="text"
                    className="wide"
                    aria-label={`${target.label} contains`}
                    placeholder="Contains"
                    value={filter?.kind === "text" ? filter.query : ""}
                    onChange={(event) => context.onFilter({ kind: "text", key: target.key, query: event.target.value })}
                />
            );
    }
}

type RangeFilter = Extract<Filter, { kind: "range" }>;
type ChoiceFilter = Extract<Filter, { kind: "choice" }>;

function RangeControl({ target, filter, catalog, showUpgraded, onFilter }: Props & { filter?: RangeFilter }) {
    const { key, label, field } = target;
    const { bins, shortcuts } = useMemo(() => {
        const values = catalog.vehicles
            .map((vehicle) => readAttribute(vehicle, key, field?.upgradable ?? false, showUpgraded))
            .filter((value) => typeof value === "number");
        return { bins: histogram(values, BIN_COUNT), shortcuts: field ? suggestMinimums(field, values) : [] };
    }, [catalog.vehicles, key, field, showUpgraded]);

    const update = (changes: Partial<RangeFilter>) => onFilter({ kind: "range", key, ...filter, ...changes });

    return (
        <div className="range-control">
            <Histogram bins={bins} min={filter?.min} max={filter?.max} />
            <div className="range-inputs">
                {(["min", "max"] as const).map((bound) => (
                    <label key={bound}>
                        {bound === "min" ? "Minimum" : "Maximum"}
                        <input
                            type="number"
                            step="any"
                            inputMode="decimal"
                            aria-label={`${label} ${bound === "min" ? "minimum" : "maximum"}`}
                            placeholder="Any"
                            value={filter?.[bound] ?? ""}
                            onChange={(event) =>
                                update({ [bound]: event.target.value === "" ? undefined : Number(event.target.value) })
                            }
                        />
                    </label>
                ))}
            </div>
            {field && shortcuts.length > 0 && (
                <div className="shortcuts">
                    {shortcuts.map((minimum) => {
                        const isChosen = filter?.min === minimum && filter.max === undefined;
                        return (
                            <button
                                key={minimum}
                                type="button"
                                aria-pressed={isChosen}
                                onClick={() => update({ min: isChosen ? undefined : minimum, max: undefined })}
                            >
                                {shortcutLabel(field, minimum)}
                            </button>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

function Histogram({ bins, min = -Infinity, max = Infinity }: { bins: Bin[]; min?: number; max?: number }) {
    const tallest = Math.max(1, ...bins.map(({ count }) => count));
    return (
        bins.length > 0 && (
            <div className="histogram" aria-hidden="true">
                {bins.map(({ from, to, count }) => (
                    <span
                        key={from}
                        className={to > min && from <= max ? "included" : undefined}
                        style={{ height: `${Math.max(count > 0 ? 6 : 0, (count / tallest) * 100)}%` }}
                    />
                ))}
            </div>
        )
    );
}

function ChoiceControl({ target, filter, onFilter, ...context }: Props & { filter?: ChoiceFilter }) {
    const { catalog, filters, search, showUpgraded } = context;
    const { key } = target;
    const chosen = filter?.values ?? [];
    const choices = useMemo(() => countChoices(catalog.vehicles, key).map(([choice]) => choice), [catalog.vehicles, key]);
    // Counts follow the other filters, so they show how many vehicles each choice would add.
    const counts = useMemo(() => {
        const others = filters.filter((other) => other.key !== key);
        return new Map(countChoices(applyFilters(catalog, others, search, showUpgraded), key));
    }, [catalog, filters, search, showUpgraded, key]);

    return (
        <div className="choice-control">
            {choices.map((choice) => (
                <label key={choice}>
                    <input
                        type="checkbox"
                        checked={chosen.includes(choice)}
                        onChange={(event) =>
                            onFilter({
                                kind: "choice",
                                key,
                                values: event.target.checked
                                    ? [...chosen, choice]
                                    : chosen.filter((value) => value !== choice),
                            })
                        }
                    />
                    <span>{choiceLabel(choice)}</span>
                    <span className="count">{counts.get(choice) ?? 0}</span>
                </label>
            ))}
        </div>
    );
}
