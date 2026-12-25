import { useMemo } from "react";
import type { Catalog, Vehicle } from "../types";

const UNKNOWN_SHOP = "Specialist shop not known";

interface Props {
    catalog: Catalog;
    onPick: (name: string) => void;
}

/** Shows which vehicles still need checking, grouped to save trips. */
export function ResearchList({ catalog, onPick }: Props) {
    const total = catalog.modificationTypes.length;
    const { groups, done, count } = useMemo(() => {
        // Standouts are one-off versions of these vehicles, so they are not listed separately.
        const candidates = catalog.vehicles.filter(
            ({ attributes }) =>
                attributes.standoutSet === undefined &&
                catalog.progression.sellableClasses.includes(String(attributes.class)),
        );
        const remaining = candidates.filter((vehicle) => Object.keys(vehicle.modifications).length < total);
        const byShop = Map.groupBy(remaining, ({ attributes }) => String(attributes.specialist ?? UNKNOWN_SHOP));
        const sorted = [...byShop].sort(
            ([a], [b]) => Number(a === UNKNOWN_SHOP) - Number(b === UNKNOWN_SHOP) || a.localeCompare(b),
        );
        return { groups: sorted, done: candidates.length - remaining.length, count: candidates.length };
    }, [catalog, total]);

    return (
        <section>
            <h2>Still to check</h2>
            <p className="hint">
                {done} of {count} cars and motorcycles have every modification checked. A car’s specialist shop should offer
                its full range of parts.
            </p>
            {groups.map(([shop, vehicles]) => (
                <details key={shop} className="research-group">
                    <summary>
                        {shop} <span className="count">{vehicles.length}</span>
                    </summary>
                    <ul>
                        {vehicles.map((vehicle: Vehicle) => (
                            <li key={vehicle.id}>
                                <button type="button" className="link-button" onClick={() => onPick(vehicle.name)}>
                                    {vehicle.name}
                                </button>
                                <small>
                                    {Object.keys(vehicle.modifications).length}/{total}
                                </small>
                            </li>
                        ))}
                    </ul>
                </details>
            ))}
        </section>
    );
}
