import type { AttributeValue, Field, FieldNote, Modification } from "./types";

export interface ModificationDraft {
    answer: "" | "yes" | "no";
    price: string;
    upgraded: Record<string, string>;
}

/** Form values as typed. Kept separate from notes so half-finished text is allowed. */
export interface NoteDraft {
    shop: string;
    gameVersion: string;
    checkedOn: string;
    comment: string;
    facts: Record<string, string>;
    upgraded: Record<string, string>;
    modifications: Record<string, ModificationDraft>;
    area: string;
    areaDetail: string;
    mapUrl: string;
}

export const EMPTY_MODIFICATION: ModificationDraft = { answer: "", price: "", upgraded: {} };

function localDate(): string {
    const now = new Date();
    const pad = (value: number) => String(value).padStart(2, "0");
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Starts a blank note, keeping the details that rarely change between cars. */
export function newDraft(previous?: NoteDraft): NoteDraft {
    return {
        shop: previous?.shop ?? "",
        gameVersion: previous?.gameVersion ?? "",
        checkedOn: localDate(),
        comment: "",
        facts: {},
        upgraded: {},
        modifications: {},
        area: "",
        areaDetail: "",
        mapUrl: "",
    };
}

function readNumbers(values: Record<string, string>): Record<string, number> {
    return Object.fromEntries(
        Object.entries(values)
            .filter(([, text]) => text.trim() !== "")
            .map(([key, text]) => [key, Number(text)]),
    );
}

function readFact(field: Field, text: string): AttributeValue {
    if (field.type === "number") {
        return Number(text);
    }
    return field.type === "boolean" ? text === "yes" : text;
}

export function draftToNote(vehicleName: string, draft: NoteDraft, fields: Field[]): Omit<FieldNote, "id" | "createdAt"> {
    const attributes = Object.fromEntries(
        fields.flatMap((field) => {
            const text = draft.facts[field.key]?.trim();
            return text ? [[field.key, readFact(field, text)]] : [];
        }),
    );
    const modifications = Object.fromEntries(
        Object.entries(draft.modifications).flatMap(([key, { answer, price, upgraded }]) => {
            if (!answer) {
                return [];
            }
            const modification: Modification = { supported: answer === "yes" };
            if (draft.shop.trim()) {
                modification.shop = draft.shop.trim();
            }
            if (answer === "yes") {
                if (price.trim()) {
                    modification.price = Number(price);
                }
                modification.upgraded = readNumbers(upgraded);
            }
            return [[key, modification]];
        }),
    );
    return {
        gameVersion: draft.gameVersion.trim(),
        comment: draft.comment.trim(),
        record: {
            name: vehicleName.trim(),
            checkedOn: draft.checkedOn,
            attributes,
            upgraded: readNumbers(draft.upgraded),
            modifications,
            spawns: draft.area.trim() ? [{ area: draft.area.trim(), detail: draft.areaDetail.trim() }] : [],
            mapLinks: draft.mapUrl.trim() ? [{ label: "Map marker", url: draft.mapUrl.trim() }] : [],
        },
    };
}

export function isEmptyNote({ comment, record }: Omit<FieldNote, "id" | "createdAt">): boolean {
    const { attributes, upgraded, modifications, spawns, mapLinks } = record;
    return !comment && [attributes, upgraded, modifications, spawns, mapLinks].every(
        (part) => Object.keys(part ?? {}).length === 0,
    );
}
