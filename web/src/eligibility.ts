import type { Progression, UnlockKey, Vehicle } from "./types";

export interface Progress {
    chapter: number;
    unlocked: Record<UnlockKey, boolean>;
}

export interface Eligibility {
    status: "ready" | "check" | "locked" | "unsellable";
    reasons: string[];
}

const TRACKER_UNLOCKS: Record<string, UnlockKey> = {
    None: "sellUntracked",
    Standard: "sellStandard",
    Advanced: "sellAdvanced",
};

/** What the security level in the game's vehicle descriptions usually means. */
const LIKELY_TRACKERS: Record<string, string> = { Basic: "None", Modern: "Standard", Advanced: "Advanced" };

/** Estimates the tracker from the security level. It is a guide, not a recorded fact. */
export function likelyTracker({ attributes }: Vehicle): string | undefined {
    return typeof attributes.security === "string" ? LIKELY_TRACKERS[attributes.security] : undefined;
}

/** Turns on only what is certain by the start of a chapter. */
export function progressForChapter(progression: Progression, chapter: number): Progress {
    const isCertain = (key: UnlockKey) => {
        const unlock = progression.unlocks.find((candidate) => candidate.key === key);
        return unlock?.completeBy != null && chapter >= unlock.completeBy;
    };
    return {
        chapter,
        unlocked: {
            sellUntracked: isCertain("sellUntracked"),
            sellStandard: isCertain("sellStandard"),
            keyCloner: isCertain("keyCloner"),
            sellAdvanced: isCertain("sellAdvanced"),
        },
    };
}

/** Decides whether a vehicle can be stolen and sold with the current progress. */
export function checkEligibility(vehicle: Vehicle, progress: Progress, progression: Progression): Eligibility {
    const { class: vehicleClass, tracker, entry, security } = vehicle.attributes;
    if (typeof vehicleClass === "string" && !progression.sellableClasses.includes(vehicleClass)) {
        return { status: "unsellable", reasons: ["This type of vehicle cannot be sold."] };
    }

    const requirement = (key: UnlockKey) =>
        progression.unlocks.find((unlock) => unlock.key === key)?.requirement ?? "";
    const locked: string[] = [];
    const uncertain: string[] = [];

    const sellUnlock = typeof tracker === "string" ? TRACKER_UNLOCKS[tracker] : undefined;
    if (sellUnlock) {
        if (!progress.unlocked[sellUnlock]) {
            locked.push(requirement(sellUnlock));
        }
    } else if (!progress.unlocked.sellUntracked) {
        locked.push(requirement("sellUntracked"));
    } else if (security !== undefined) {
        const likely = likelyTracker(vehicle);
        const likelyUnlock = likely ? TRACKER_UNLOCKS[likely] : undefined;
        if (likely !== "None" && likelyUnlock && !progress.unlocked[likelyUnlock]) {
            uncertain.push(`Likely has ${likely === "Advanced" ? "an advanced" : "a standard"} tracker. Scan it with WAiNK first.`);
        }
    } else if (!progress.unlocked.sellStandard || !progress.unlocked.sellAdvanced) {
        uncertain.push("Tracker not recorded. Scan it with WAiNK first.");
    }

    if (!progress.unlocked.keyCloner) {
        if (entry === "Keyless") {
            locked.push(requirement("keyCloner"));
        } else if (entry === "May be keyless") {
            uncertain.push("Some of these are keyless. Scan it with WAiNK first.");
        } else if (entry === undefined && security !== undefined) {
            if (security !== "Basic") {
                uncertain.push(`${security} security, so it may need the key cloner.`);
            }
        } else if (entry === undefined) {
            uncertain.push("Not recorded whether it needs the key cloner.");
        }
    }

    if (locked.length > 0) {
        return { status: "locked", reasons: locked };
    }
    return { status: uncertain.length > 0 ? "check" : "ready", reasons: uncertain };
}
