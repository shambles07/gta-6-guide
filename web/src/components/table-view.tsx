import { useDeferredValue, useMemo } from "react";
import { applyFilters, describeFilter, filterTargets, replaceFilter } from "../filters";
import type { Catalog, Vehicle } from "../types";
import type { UrlState } from "../url-state";
import type { FilterContext } from "./filter-control";
import { FilterSidebar } from "./filter-sidebar";
import { VehicleTable } from "./vehicle-table";

interface Props {
    catalog: Catalog;
    state: UrlState;
    onChange: (changes: Partial<UrlState>) => void;
    onSelect: (vehicle: Vehicle) => void;
}

export function TableView({ catalog, state, onChange, onSelect }: Props) {
    const { filters, search, showUpgraded } = state;
    const deferredSearch = useDeferredValue(search);
    const vehicles = useMemo(
        () => applyFilters(catalog, filters, deferredSearch, showUpgraded),
        [catalog, filters, deferredSearch, showUpgraded],
    );
    const targets = useMemo(() => filterTargets(catalog), [catalog]);

    const context: FilterContext = {
        catalog,
        targets,
        filters,
        search,
        showUpgraded,
        onFilter: (next) => onChange({ filters: replaceFilter(filters, next) }),
    };

    return (
        <div className="table-view">
            <FilterSidebar {...context} onSearch={(next) => onChange({ search: next })} />
            <div className="table-main">
                <div className="heading-row">
                    <h1>All vehicles</h1>
                    <div className="segmented" role="group" aria-label="Stats shown">
                        {[false, true].map((upgraded) => (
                            <button
                                key={String(upgraded)}
                                type="button"
                                aria-pressed={showUpgraded === upgraded}
                                onClick={() => onChange({ showUpgraded: upgraded })}
                            >
                                {upgraded ? "Fully upgraded" : "Stock"}
                            </button>
                        ))}
                    </div>
                </div>
                {showUpgraded && (
                    <p className="hint">
                        Upgraded stats aren’t in the game files, so most are blank until someone records them in Field
                        notes.
                    </p>
                )}
                <VehicleTable
                    filterContext={context}
                    toolbar={
                        <div className="active-filters">
                            {filters.map((filter) => {
                                const target = targets.find(({ key }) => key === filter.key);
                                return (
                                    target && (
                                        <button
                                            key={filter.key}
                                            type="button"
                                            className="chip"
                                            aria-label={`Remove filter: ${describeFilter(filter, target)}`}
                                            onClick={() => onChange({ filters: filters.filter(({ key }) => key !== filter.key) })}
                                        >
                                            {describeFilter(filter, target)} <span aria-hidden="true">✕</span>
                                        </button>
                                    )
                                );
                            })}
                            {(filters.length > 0 || search) && (
                                <button type="button" onClick={() => onChange({ filters: [], search: "" })}>
                                    Clear all
                                </button>
                            )}
                            <span className="result-count" role="status">
                                {vehicles.length} of {catalog.vehicles.length} vehicles
                            </span>
                        </div>
                    }
                    vehicles={vehicles}
                    sort={state.sort}
                    onSort={(sort) => onChange({ sort })}
                    onSelect={onSelect}
                />
            </div>
        </div>
    );
}
