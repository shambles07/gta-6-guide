import { useState } from "react";
import { FilterControl, type FilterContext } from "./filter-control";

/** The filters people use most. Any other column can be added below them. */
const MAIN_FILTERS = ["class", "sellValue", "speed", "acceleration", "tracker", "mod:winch"];

interface Props extends FilterContext {
    onSearch: (search: string) => void;
}

export function FilterSidebar({ onSearch, ...context }: Props) {
    const { targets, filters, search } = context;
    const [added, setAdded] = useState<string[]>([]);
    const [isOpen, setIsOpen] = useState(false);

    const active = filters.map(({ key }) => key);
    const shownKeys = [...new Set([...MAIN_FILTERS, ...added, ...active])];
    const shown = shownKeys.flatMap((key) => targets.find((target) => target.key === key) ?? []);
    const groups = Map.groupBy(
        targets.filter(({ key }) => !shownKeys.includes(key)),
        ({ group }) => group,
    );

    return (
        <aside className="filter-sidebar" aria-label="Filters">
            <label className="search">
                Search
                <input
                    type="search"
                    aria-label="Search vehicles"
                    placeholder="Name or real-life car"
                    value={search}
                    onChange={(event) => onSearch(event.target.value)}
                />
            </label>
            <button
                type="button"
                className="filters-toggle"
                aria-expanded={isOpen}
                aria-controls="filter-list"
                onClick={() => setIsOpen(!isOpen)}
            >
                {isOpen ? "Hide filters" : "Show filters"}
                {active.length > 0 && ` (${active.length} on)`}
            </button>
            <div id="filter-list" className={isOpen ? "filter-list open" : "filter-list"}>
                {shown.map((target) => (
                    <fieldset key={target.key}>
                        <legend>{target.label}</legend>
                        <FilterControl {...context} target={target} />
                    </fieldset>
                ))}
                <select
                    aria-label="Add a filter"
                    value=""
                    onChange={(event) => setAdded([...added, event.target.value])}
                >
                    <option value="">Filter by something else…</option>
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
            </div>
        </aside>
    );
}
