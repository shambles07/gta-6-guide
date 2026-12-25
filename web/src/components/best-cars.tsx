import { useMemo } from "react";
import { checkEligibility, likelyTracker, progressForChapter, type Eligibility, type Progress } from "../eligibility";
import { formatMoney } from "../format";
import type { Catalog, Vehicle } from "../types";

interface Props {
    catalog: Catalog;
    progress: Progress;
    onProgress: (progress: Progress) => void;
    onSelect: (vehicle: Vehicle) => void;
}

interface RankedVehicle {
    vehicle: Vehicle;
    eligibility: Eligibility;
    value: number;
}

const SECTIONS = [
    { status: "ready", title: "Steal and sell now", empty: "Nothing with a known price is confirmed for your progress yet." },
    { status: "check", title: "Scan first", empty: "" },
    { status: "locked", title: "Locked for now", empty: "" },
] as const;

export function BestCars({ catalog, progress, onProgress, onSelect }: Props) {
    const { progression } = catalog;

    const { ranked, unpriced } = useMemo(() => {
        const priced: RankedVehicle[] = [];
        let missingPrices = 0;
        for (const vehicle of catalog.vehicles) {
            const eligibility = checkEligibility(vehicle, progress, progression);
            const value = vehicle.attributes.sellValue;
            if (eligibility.status === "unsellable") {
                continue;
            }
            if (typeof value === "number") {
                priced.push({ vehicle, eligibility, value });
            } else {
                missingPrices += 1;
            }
        }
        priced.sort((a, b) => b.value - a.value);
        return { ranked: priced, unpriced: missingPrices };
    }, [catalog.vehicles, progress, progression]);

    return (
        <div className="best-layout">
            <section className="progress-panel" aria-labelledby="progress-heading">
                <h2 id="progress-heading">Your progress</h2>
                <label className="stacked">
                    Chapter
                    <select
                        value={progress.chapter}
                        onChange={(event) => onProgress(progressForChapter(progression, Number(event.target.value)))}
                    >
                        {progression.chapters.map(({ number, name }) => (
                            <option key={number} value={number}>
                                {number}. {name}
                            </option>
                        ))}
                    </select>
                </label>
                <fieldset>
                    <legend>What you can do</legend>
                    {progression.unlocks.map(({ key, label, requirement }) => (
                        <label key={key} className="unlock">
                            <input
                                type="checkbox"
                                checked={progress.unlocked[key]}
                                onChange={(event) =>
                                    onProgress({
                                        ...progress,
                                        unlocked: { ...progress.unlocked, [key]: event.target.checked },
                                    })
                                }
                            />
                            <span>
                                {label}
                                <small>{requirement}</small>
                            </span>
                        </label>
                    ))}
                </fieldset>
                <p className="hint">
                    Choosing a chapter ticks what you’ll have by its start. Tick anything you’ve unlocked since.
                </p>
            </section>

            <div className="rankings">
                {SECTIONS.map(({ status, title, empty }) => {
                    const matches = ranked.filter(({ eligibility }) => eligibility.status === status);
                    if (matches.length === 0 && !empty) {
                        return null;
                    }
                    return (
                        <section key={status} aria-label={title}>
                            <h2>
                                {title} <span className="count">{matches.length}</span>
                            </h2>
                            {matches.length === 0 && <p className="hint">{empty}</p>}
                            <ol className={`ranking ${status}`}>
                                {matches.map((entry) => (
                                    <RankingRow key={entry.vehicle.id} {...entry} onSelect={onSelect} />
                                ))}
                            </ol>
                        </section>
                    );
                })}
                {unpriced > 0 && (
                    <p className="hint">
                        {unpriced} sellable vehicles, mostly one-off standouts, aren’t ranked because their sell value isn’t
                        recorded yet. You can add prices in Field notes.
                    </p>
                )}
                <p className="hint">
                    Sell values are for a car in good condition and include the 10% bonus seen in published prices. Buyers
                    stop paying after a daily limit. Likely trackers are estimated from the game’s descriptions. Unlock
                    rules come from{" "}
                    <a href={progression.source.url} target="_blank" rel="noreferrer">
                        {progression.source.name}
                    </a>
                    .
                </p>
            </div>
        </div>
    );
}

function RankingRow({ vehicle, eligibility, value, onSelect }: RankedVehicle & Pick<Props, "onSelect">) {
    const { class: vehicleClass, tracker, entry } = vehicle.attributes;
    const areas = [...new Set(vehicle.spawns.map((spawn) => spawn.area))];
    const likely = likelyTracker(vehicle)?.toLowerCase();
    const trackerFact = tracker ? `Tracker: ${tracker}` : likely ? `Tracker: likely ${likely}` : "Tracker unknown";
    const facts = [vehicleClass, trackerFact, entry].filter(Boolean);
    return (
        <li>
            <button type="button" className="ranking-row" onClick={() => onSelect(vehicle)}>
                <span className="ranking-name">{vehicle.name}</span>
                <span className="ranking-value">{formatMoney(value)}</span>
                <span className="ranking-facts">
                    {facts.join(" · ")}
                    {areas.length > 0 && <span>Found in {areas.join(", ")}</span>}
                    {eligibility.reasons.map((reason) => (
                        <span key={reason} className="reason">
                            {reason}
                        </span>
                    ))}
                </span>
            </button>
        </li>
    );
}
