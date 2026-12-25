import { useDeferredValue, useMemo } from "react";
import { applyFilters } from "../filters";
import type { Catalog, Vehicle } from "../types";
import type { UrlState } from "../url-state";
import { FilterBar } from "./filter-bar";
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

    return (
        <div className="table-view">
            <div className="toolbar">
                <input
                    type="search"
                    aria-label="Search vehicles"
                    placeholder="Search name or real-life car"
                    value={search}
                    onChange={(event) => onChange({ search: event.target.value })}
                />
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
                <span className="result-count" role="status">
                    {vehicles.length} of {catalog.vehicles.length} vehicles
                </span>
            </div>
            <FilterBar catalog={catalog} filters={filters} onChange={(next) => onChange({ filters: next })} />
            <VehicleTable
                catalog={catalog}
                vehicles={vehicles}
                showUpgraded={showUpgraded}
                sort={state.sort}
                onSort={(sort) => onChange({ sort })}
                onSelect={onSelect}
            />
        </div>
    );
}
