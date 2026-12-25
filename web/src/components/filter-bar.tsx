import { useMemo } from "react";
import { countChoices, filterTargets, UNKNOWN_CHOICE, type Filter, type FilterTarget } from "../filters";
import type { Catalog } from "../types";

interface Props {
    catalog: Catalog;
    filters: Filter[];
    onChange: (filters: Filter[]) => void;
}

function newFilter({ key, kind }: FilterTarget): Filter {
    switch (kind) {
        case "choice":
            return { kind, key, values: [] };
        case "range":
            return { kind, key };
        case "text":
            return { kind, key, query: "" };
    }
}

export function FilterBar({ catalog, filters, onChange }: Props) {
    const targets = useMemo(() => filterTargets(catalog), [catalog]);
    const available = targets.filter((target) => !filters.some((filter) => filter.key === target.key));
    const groups = Map.groupBy(available, (target) => target.group);

    const replace = (next: Filter) => onChange(filters.map((filter) => (filter.key === next.key ? next : filter)));

    return (
        <div className="filter-bar">
            {filters.map((filter) => {
                const target = targets.find(({ key }) => key === filter.key);
                return (
                    target && (
                        <fieldset key={filter.key} className="filter">
                            <legend>{target.label}</legend>
                            <FilterControl catalog={catalog} filter={filter} label={target.label} onChange={replace} />
                            <button
                                type="button"
                                className="icon-button"
                                aria-label={`Remove ${target.label} filter`}
                                onClick={() => onChange(filters.filter(({ key }) => key !== filter.key))}
                            >
                                ×
                            </button>
                        </fieldset>
                    )
                );
            })}
            <select
                aria-label="Add a filter"
                value=""
                onChange={(event) => {
                    const target = targets.find(({ key }) => key === event.target.value);
                    if (target) {
                        onChange([...filters, newFilter(target)]);
                    }
                }}
            >
                <option value="">Add a filter…</option>
                {[...groups].map(([group, members]) => (
                    <optgroup key={group} label={group}>
                        {members.map(({ key, label }) => (
                            <option key={key} value={key}>
                                {label}
                            </option>
                        ))}
                    </optgroup>
                ))}
            </select>
            {filters.length > 0 && (
                <button type="button" onClick={() => onChange([])}>
                    Clear filters
                </button>
            )}
        </div>
    );
}

interface ControlProps {
    catalog: Catalog;
    filter: Filter;
    label: string;
    onChange: (filter: Filter) => void;
}

const CHOICE_LABELS: Record<string, string> = { yes: "Yes", no: "No", [UNKNOWN_CHOICE]: "Unknown" };

function FilterControl({ catalog, filter, label, onChange }: ControlProps) {
    if (filter.kind === "text") {
        return (
            <input
                type="text"
                aria-label={`${label} contains`}
                placeholder="Contains"
                value={filter.query}
                onChange={(event) => onChange({ ...filter, query: event.target.value })}
            />
        );
    }
    if (filter.kind === "range") {
        return (["min", "max"] as const).map((bound) => (
            <input
                key={bound}
                type="number"
                step="any"
                aria-label={`${label} ${bound === "min" ? "minimum" : "maximum"}`}
                placeholder={bound === "min" ? "Min" : "Max"}
                value={filter[bound] ?? ""}
                onChange={(event) =>
                    onChange({ ...filter, [bound]: event.target.value === "" ? undefined : Number(event.target.value) })
                }
            />
        ));
    }
    const choices = countChoices(catalog.vehicles, filter.key);
    const chosen = filter.values.map((value) => CHOICE_LABELS[value] ?? value).join(", ");
    return (
        <details className="choices">
            <summary>{chosen || "Any"}</summary>
            <div className="choice-list">
                {choices.map(([choice, count]) => (
                    <label key={choice}>
                        <input
                            type="checkbox"
                            checked={filter.values.includes(choice)}
                            onChange={(event) =>
                                onChange({
                                    ...filter,
                                    values: event.target.checked
                                        ? [...filter.values, choice]
                                        : filter.values.filter((value) => value !== choice),
                                })
                            }
                        />
                        {CHOICE_LABELS[choice] ?? choice} <span className="count">{count}</span>
                    </label>
                ))}
            </div>
        </details>
    );
}
