import { useMemo, useState } from "react";
import { checkEligibility, likelyTracker, progressForChapter, type Eligibility, type Progress } from "../eligibility";
import { formatMoney } from "../format";
import type { Catalog, Progression, Unlock, Vehicle } from "../types";
import { VehiclePhoto } from "./vehicle-photo";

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

const ROMAN_NUMERALS = ["", "I", "II", "III", "IV", "V"];
const CARDS_AT_FIRST = 12;
const AREAS_SHOWN = 4;

const SECTIONS = [
    { status: "ready", title: "Steal and sell now", hint: "" },
    { status: "check", title: "Scan first", hint: "These may have a tracker or need a key cloner that you don’t have yet." },
    { status: "locked", title: "Locked for now", hint: "You can’t steal or sell these yet. Each card says what unlocks it." },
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
        <>
            <ChapterPicker progression={progression} progress={progress} onProgress={onProgress} />
            <div className="page">
                <ul className="unlock-summary" aria-label="What you can do">
                    {progression.unlocks.map(({ key, shortLabel }) => (
                        <li key={key} className={progress.unlocked[key] ? "unlocked" : undefined}>
                            {shortLabel}: {progress.unlocked[key] ? "Unlocked" : "Locked"}
                        </li>
                    ))}
                </ul>
                {SECTIONS.map(({ status, title, hint }) => {
                    const matches = ranked.filter(({ eligibility }) => eligibility.status === status);
                    if (matches.length === 0 && status !== "ready") {
                        return null;
                    }
                    return (
                        <section key={status} aria-label={title}>
                            <h2>
                                {title} <span className="count">{matches.length}</span>
                            </h2>
                            {matches.length === 0 ? (
                                <NothingReady progression={progression} progress={progress} />
                            ) : (
                                hint && <p className="hint">{hint}</p>
                            )}
                            <CardGrid matches={matches} onSelect={onSelect} />
                        </section>
                    );
                })}
                <div className="hint fine-print">
                    {unpriced > 0 && (
                        <p>
                            {unpriced} sellable vehicles, mostly one-off standouts, aren’t ranked because their sell value
                            isn’t recorded yet. You can add prices in Field notes.
                        </p>
                    )}
                    <p>
                        Sell values are for a car in good condition and include the 10% bonus seen in published prices.
                        Buyers stop paying after a daily limit. Likely trackers are estimated from the game’s
                        descriptions. Unlock rules come from{" "}
                        <a href={progression.source.url} target="_blank" rel="noreferrer">
                            {progression.source.name}
                        </a>
                        .
                    </p>
                </div>
            </div>
        </>
    );
}

type ChapterPickerProps = Pick<Props, "progress" | "onProgress"> & { progression: Progression };

/** Lets the player choose a chapter, and what they have unlocked partway through it. */
function ChapterPicker({ progression, progress, onProgress }: ChapterPickerProps) {
    const undecided = progression.unlocks.filter(
        ({ chapter, completeBy }) =>
            progress.chapter >= chapter && (completeBy === null || progress.chapter < completeBy),
    );
    const setUnlocked = ({ key }: Unlock, isUnlocked: boolean) =>
        onProgress({ ...progress, unlocked: { ...progress.unlocked, [key]: isUnlocked } });

    return (
        <section className="chapter-band" aria-labelledby="chapter-heading">
            <h1 id="chapter-heading">Which chapter are you on?</h1>
            <div className="chapters">
                {progression.chapters.map(({ number, name }) => (
                    <button
                        key={number}
                        type="button"
                        className={number > progress.chapter ? "chapter later" : "chapter"}
                        aria-pressed={number === progress.chapter}
                        aria-label={`Chapter ${ROMAN_NUMERALS[number] ?? number}: ${name}`}
                        onClick={() => onProgress(progressForChapter(progression, number))}
                    >
                        <span className="numeral">{ROMAN_NUMERALS[number] ?? number}</span>
                        <span>{name}</span>
                    </button>
                ))}
            </div>
            <p className="chapter-name" aria-hidden="true">
                {progression.chapters.find(({ number }) => number === progress.chapter)?.name}
            </p>
            {undecided.map((unlock) => (
                <div key={unlock.key} className="unlock-toggle" role="group" aria-label={unlock.label}>
                    <span>
                        <strong>{unlock.label}</strong>
                        <small>{unlock.requirement}</small>
                    </span>
                    <span className="segmented">
                        {[false, true].map((isUnlocked) => (
                            <button
                                key={String(isUnlocked)}
                                type="button"
                                aria-pressed={progress.unlocked[unlock.key] === isUnlocked}
                                onClick={() => setUnlocked(unlock, isUnlocked)}
                            >
                                {isUnlocked ? "Unlocked" : "Not yet"}
                            </button>
                        ))}
                    </span>
                </div>
            ))}
        </section>
    );
}

function NothingReady({ progression, progress }: Pick<ChapterPickerProps, "progression" | "progress">) {
    const firstSale = progression.unlocks.find(({ key }) => key === "sellUntracked");
    return (
        <p className="empty">
            {progress.unlocked.sellUntracked
                ? "Nothing with a known price is confirmed for your progress yet."
                : `Nobody buys stolen cars yet. ${firstSale?.requirement ?? ""}`}
        </p>
    );
}

function CardGrid({ matches, onSelect }: { matches: RankedVehicle[] } & Pick<Props, "onSelect">) {
    const [showsAll, setShowsAll] = useState(false);
    return (
        <>
            <ol className="card-grid">
                {matches.slice(0, showsAll ? undefined : CARDS_AT_FIRST).map((entry) => (
                    <VehicleCard key={entry.vehicle.id} {...entry} onSelect={onSelect} />
                ))}
            </ol>
            {matches.length > CARDS_AT_FIRST && (
                <button type="button" className="show-all" onClick={() => setShowsAll(!showsAll)}>
                    {showsAll ? `Show the top ${CARDS_AT_FIRST}` : `Show all ${matches.length}`}
                </button>
            )}
        </>
    );
}

function VehicleCard({ vehicle, eligibility, value, onSelect }: RankedVehicle & Pick<Props, "onSelect">) {
    const { class: vehicleClass, tracker, entry } = vehicle.attributes;
    const areas = [...new Set(vehicle.spawns.map((spawn) => spawn.area))];
    const likely = likelyTracker(vehicle)?.toLowerCase();
    const trackerFact = tracker ? `Tracker: ${tracker}` : likely ? `Tracker: likely ${likely}` : "Tracker unknown";
    return (
        <li>
            <button type="button" className="vehicle-card" onClick={() => onSelect(vehicle)}>
                <VehiclePhoto vehicle={vehicle} isDecorative />
                <span className="card-text">
                    <span className="card-title">
                        <span>{vehicle.name}</span>
                        <span>{formatMoney(value)}</span>
                    </span>
                    <span>{[vehicleClass, trackerFact, entry].filter(Boolean).join(" · ")}</span>
                    {areas.length > 0 && <small>Found in {areas.slice(0, AREAS_SHOWN).join(", ")}</small>}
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
