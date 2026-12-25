import { useMemo } from "react";
import { CHECKS, missingChecks, vehiclesToCheck } from "../research";
import type { Catalog, Vehicle } from "../types";
import { VehiclePhoto } from "./vehicle-photo";

interface Props {
    catalog: Catalog;
    onPick: (name: string) => void;
}

/** Explains what the game files leave out, and how far the checking has got. */
export function CheckTable({ catalog }: Pick<Props, "catalog">) {
    const candidates = useMemo(() => vehiclesToCheck(catalog), [catalog]);
    return (
        <section aria-labelledby="checks-heading">
            <h2 id="checks-heading">What needs checking in the game</h2>
            <div className="plain-table-scroll" tabIndex={0} role="region" aria-label="What needs checking">
                <table className="plain-table checks">
                    <thead>
                        <tr>
                            <th scope="col">Fact</th>
                            <th scope="col">In the LeonidaPedia export?</th>
                            <th scope="col">How to check it</th>
                            <th scope="col">Done</th>
                        </tr>
                    </thead>
                    <tbody>
                        {CHECKS.map(({ fact, inExport, detail, how, isDone }) => (
                            <tr key={fact}>
                                <th scope="row">{fact}</th>
                                <td className="wrap">
                                    <span className="tag">{inExport}</span> {detail}
                                </td>
                                <td className="wrap">{how}</td>
                                <td>
                                    {candidates.filter(isDone).length} of {candidates.length}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <p className="no-need">
                <strong>No need to check:</strong> stock ratings, registration fee, weight, gears, drive type, size, and
                which body parts fit. The export covers those for most vehicles.
            </p>
        </section>
    );
}

/** Suggests the most valuable vehicle with the most left to check. */
export function NextToCheck({ catalog, onPick }: Props) {
    const next = useMemo(() => {
        const [first, ...rest] = vehiclesToCheck(catalog);
        return rest.reduce<Vehicle | undefined>(
            (best, vehicle) =>
                best && missingChecks(vehicle).length > missingChecks(best).length ? vehicle : best,
            first,
        );
    }, [catalog]);
    if (!next || missingChecks(next).length === 0) {
        return null;
    }
    return (
        <section className="next-to-check" aria-labelledby="next-heading">
            <VehiclePhoto vehicle={next} isDecorative />
            <div>
                <h2 id="next-heading">Next to check: {next.name}</h2>
                <ul>
                    {missingChecks(next).map(({ fact }) => (
                        <li key={fact}>{fact}</li>
                    ))}
                </ul>
                <button type="button" className="primary" onClick={() => onPick(next.name)}>
                    Add a note about it
                </button>
            </div>
        </section>
    );
}

/** Shows which vehicles still need checking, by type and then by value. */
export function ResearchList({ catalog, onPick }: Props) {
    const groups = useMemo(() => {
        const remaining = vehiclesToCheck(catalog).filter((vehicle) => missingChecks(vehicle).length > 0);
        return [...Map.groupBy(remaining, ({ attributes }) => String(attributes.class))].toSorted(([a], [b]) =>
            a.localeCompare(b),
        );
    }, [catalog]);

    return (
        <section aria-labelledby="remaining-heading">
            <h2 id="remaining-heading">Still to check</h2>
            <p className="hint">Most valuable first. The number shows how many of the {CHECKS.length} checks are done.</p>
            {groups.map(([type, vehicles]) => (
                <details key={type} className="research-group">
                    <summary>
                        {type} <span className="count">{vehicles.length}</span>
                    </summary>
                    <ul>
                        {vehicles.map((vehicle) => (
                            <li key={vehicle.id}>
                                <button type="button" className="link-button" onClick={() => onPick(vehicle.name)}>
                                    {vehicle.name}
                                </button>
                                <small>
                                    {CHECKS.length - missingChecks(vehicle).length}/{CHECKS.length}
                                </small>
                            </li>
                        ))}
                    </ul>
                </details>
            ))}
        </section>
    );
}
