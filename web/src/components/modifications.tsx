import { useMemo } from "react";
import { formatPriceRange } from "../format";
import { describeFit, summarizeTypes, usedTypes, type PartSummary, type TypeSummary } from "../modification-summary";
import { modificationKey, type Filter } from "../filters";
import type { Catalog, ModificationType, Workshops } from "../types";

interface Props {
    catalog: Catalog;
    vehicleType: string;
    onVehicleType: (type: string) => void;
    onShowVehicles: (filters: Filter[]) => void;
}

const shareOf = ({ fits, checked }: PartSummary) => fits / checked;

export function Modifications({ catalog, vehicleType, onVehicleType, onShowVehicles }: Props) {
    const types = useMemo(() => summarizeTypes(catalog), [catalog]);
    const parts = useMemo(() => usedTypes(catalog.modificationTypes, types), [catalog.modificationTypes, types]);
    const chosen = types.find(({ name }) => name === vehicleType) ?? types[0];
    if (!chosen) {
        return <p className="message">No modifications are recorded yet.</p>;
    }

    return (
        <div className="page">
            <header>
                <h1>What you can fit to each vehicle type</h1>
                <p className="lead">
                    Pick a type to see its parts, or compare every type below. Counts cover vehicles whose parts could be
                    matched in the game files. “At least” means some of them still need checking.
                </p>
            </header>
            <section aria-labelledby="type-heading">
                <div className="type-buttons" role="group" aria-label="Vehicle type">
                    {types.map(({ name, vehicleCount }) => (
                        <button
                            key={name}
                            type="button"
                            aria-pressed={name === chosen.name}
                            onClick={() => onVehicleType(name)}
                        >
                            {name} <span className="count">{vehicleCount}</span>
                        </button>
                    ))}
                </div>
                <h2 id="type-heading">{chosen.name}</h2>
                <PartCards
                    summary={chosen}
                    parts={parts}
                    onPick={(key) =>
                        onShowVehicles([
                            { kind: "choice", key: "class", values: [chosen.name] },
                            { kind: "choice", key: modificationKey(key), values: ["yes"] },
                        ])
                    }
                />
            </section>
            <SharedUpgrades workshops={catalog.workshops} />
            <Comparison types={types} parts={parts} />
            <Shops workshops={catalog.workshops} />
        </div>
    );
}

interface PartCardsProps {
    summary: TypeSummary;
    parts: ModificationType[];
    onPick: (key: string) => void;
}

function PartCards({ summary, parts, onPick }: PartCardsProps) {
    return (
        <ul className="part-grid">
            {parts.map(({ key, label, category }) => {
                const part = summary.parts.get(key);
                return (
                    part && (
                        <li key={key}>
                            <button type="button" className="part-card" onClick={() => onPick(key)}>
                                <span className="part-title">
                                    <strong>{label}</strong>
                                    <small>{category}</small>
                                </span>
                                <span className="share-bar" aria-hidden="true">
                                    <span style={{ width: `${shareOf(part) * 100}%` }} />
                                </span>
                                <span>{describeFit(part)} take one</span>
                                <small>{formatPriceRange(part.lowest, part.highest)}</small>
                            </button>
                        </li>
                    )
                );
            })}
        </ul>
    );
}

function SharedUpgrades({ workshops }: { workshops: Workshops }) {
    return (
        <section aria-labelledby="shared-heading">
            <h2 id="shared-heading">Upgrades sold for many vehicles</h2>
            <p className="hint">
                The game files list these parts and prices, but not which vehicles take them. Field notes can fill that
                gap.
            </p>
            <div className="plain-table-scroll" tabIndex={0} role="region" aria-label="Upgrades sold for many vehicles">
                <table className="plain-table">
                    <thead>
                        <tr>
                            <th scope="col">Upgrade</th>
                            <th scope="col">Options</th>
                            <th scope="col">Price</th>
                            <th scope="col">Notes</th>
                        </tr>
                    </thead>
                    <tbody>
                        {workshops.sharedUpgrades.map(({ name, options, price, maxPrice, note }) => (
                            <tr key={name}>
                                <th scope="row">{name}</th>
                                <td className="numeric">{options.toLocaleString("en-US")}</td>
                                <td>{formatPriceRange(price, maxPrice)}</td>
                                <td className="wrap">{note}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </section>
    );
}

function shade(share: number): string {
    if (share >= 0.75) {
        return "share-most";
    }
    return share >= 0.35 ? "share-some" : "share-few";
}

function Comparison({ types, parts }: { types: TypeSummary[]; parts: ModificationType[] }) {
    return (
        <section aria-labelledby="comparison-heading">
            <h2 id="comparison-heading">All types compared</h2>
            <p className="hint">
                Each cell shows how many vehicles take the part. A plus sign means at least that many, because some
                still need checking.
            </p>
            <div className="plain-table-scroll" tabIndex={0} role="region" aria-label="All types compared">
                <table className="plain-table comparison">
                    <thead>
                        <tr>
                            <th scope="col">Part</th>
                            {types.map(({ name }) => (
                                <th key={name} scope="col">
                                    {name}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {parts.map(({ key, label }) => (
                            <tr key={key}>
                                <th scope="row">{label}</th>
                                {types.map((type) => {
                                    const part = type.parts.get(key);
                                    return part ? (
                                        <td key={type.name} className={shade(shareOf(part))}>
                                            {part.fits}
                                            {part.unknown > 0 && "+"} of {part.checked}
                                        </td>
                                    ) : (
                                        <td key={type.name} className="none">
                                            –
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </section>
    );
}

function Shops({ workshops }: { workshops: Workshops }) {
    return (
        <section aria-labelledby="shops-heading">
            <h2 id="shops-heading">Where to get them fitted</h2>
            <p className="hint">
                Most shops do basic work on any vehicle. Each one’s own builds and bodywork are only for the vehicles it
                specialises in, and the map marks a shop when you’re in one of those. A stolen car with a tracker has to
                be registered at a Pay ’n’ Spray first.
            </p>
            <div className="plain-table-scroll" tabIndex={0} role="region" aria-label="Mod shops">
                <table className="plain-table">
                    <thead>
                        <tr>
                            <th scope="col">Shop</th>
                            <th scope="col">Area</th>
                            <th scope="col">Exclusive work</th>
                            <th scope="col">Best for</th>
                        </tr>
                    </thead>
                    <tbody>
                        {workshops.shops.map(({ name, area, county, vehicles, speciality, bestFor }) => (
                            <tr key={name}>
                                <th scope="row">{name}</th>
                                <td>
                                    {area}, {county}
                                </td>
                                <td>{speciality}</td>
                                <td>
                                    {bestFor}
                                    {vehicles === "motorcycles" && " (motorcycles only)"}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </section>
    );
}
