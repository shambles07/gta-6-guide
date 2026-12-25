import { useMemo, useRef, useState, type FormEvent } from "react";
import { saveNote, saveScreenshot } from "../api";
import { draftToNote, EMPTY_MODIFICATION, isEmptyNote, newDraft, type ModificationDraft, type NoteDraft } from "../note-draft";
import type { Catalog, Field } from "../types";
import { useStoredState } from "../use-stored-state";

/** The rest start closed, because the game files already cover most of them. */
const OPEN_CATEGORIES = new Set(["Performance", "Towing"]);

interface Props {
    catalog: Catalog;
    vehicleName: string;
    onVehicleName: (name: string) => void;
    onSaved: () => Promise<void>;
}

const FACT_KEYS = ["sellValue", "registrationFee", "tracker", "entry", "alarm", "specialist"];
const ANSWERS = [
    { value: "", label: "Not checked" },
    { value: "yes", label: "Yes" },
    { value: "no", label: "No" },
] as const;

export function NoteForm({ catalog, vehicleName, onVehicleName, onSaved }: Props) {
    const [draft, setDraft] = useStoredState<NoteDraft>("note-draft", newDraft());
    const [status, setStatus] = useState<{ kind: "idle" | "saving" | "saved" | "error"; text: string }>({
        kind: "idle",
        text: "",
    });
    const screenshot = useRef<HTMLInputElement>(null);

    const update = (changes: Partial<NoteDraft>) => setDraft({ ...draft, ...changes });
    const facts = catalog.fields.filter(({ key }) => FACT_KEYS.includes(key));
    const ratings = catalog.fields.filter(({ upgradable }) => upgradable);
    const categories = Map.groupBy(catalog.modificationTypes, ({ category }) => category);
    const knownNames = useMemo(() => new Set(catalog.vehicles.map(({ name }) => name)), [catalog.vehicles]);
    const isNewVehicle = vehicleName.trim() !== "" && !knownNames.has(vehicleName.trim());

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        const note = draftToNote(vehicleName, draft, catalog.fields);
        if (isEmptyNote(note)) {
            setStatus({ kind: "error", text: "Fill in at least one thing you found." });
            return;
        }
        setStatus({ kind: "saving", text: "Saving…" });
        try {
            const saved = await saveNote(note);
            // The note is stored now, so clear the form before anything else can fail.
            setDraft(newDraft(draft));
            onVehicleName("");
            const image = screenshot.current?.files?.[0];
            let text = `Saved your note about ${note.record.name}.`;
            if (image) {
                try {
                    await saveScreenshot(saved.id, image);
                } catch (cause) {
                    text += ` The screenshot wasn’t saved: ${cause instanceof Error ? cause.message : String(cause)}`;
                }
            }
            if (screenshot.current) {
                screenshot.current.value = "";
            }
            await onSaved();
            setStatus({ kind: "saved", text });
        } catch (cause) {
            setStatus({ kind: "error", text: cause instanceof Error ? cause.message : String(cause) });
        }
    };

    return (
        <form className="note-form" onSubmit={(event) => void submit(event)} aria-labelledby="note-heading">
            <h2 id="note-heading">Add a field note</h2>
            <label className="stacked">
                Vehicle
                <input
                    required
                    list="vehicle-names"
                    value={vehicleName}
                    onChange={(event) => onVehicleName(event.target.value)}
                />
            </label>
            <datalist id="vehicle-names">
                {catalog.vehicles.map(({ id, name }) => (
                    <option key={id} value={name} />
                ))}
            </datalist>
            {isNewVehicle && <p className="hint">This isn’t in the list yet, so saving will add it as a new vehicle.</p>}

            <div className="field-grid">
                <label className="stacked">
                    Mod shop
                    <input value={draft.shop} onChange={(event) => update({ shop: event.target.value })} />
                </label>
                <label className="stacked">
                    Date checked
                    <input
                        type="date"
                        required
                        value={draft.checkedOn}
                        onChange={(event) => update({ checkedOn: event.target.value })}
                    />
                </label>
                <label className="stacked">
                    Game version
                    <input value={draft.gameVersion} onChange={(event) => update({ gameVersion: event.target.value })} />
                </label>
            </div>

            <h3>Modifications</h3>
            {[...categories].map(([category, types]) => (
                <details key={category} open={OPEN_CATEGORIES.has(category)}>
                    <summary>{category}</summary>
                    {types.map(({ key, label }) => (
                        <ModificationInput
                            key={key}
                            id={key}
                            label={label}
                            ratings={ratings}
                            draft={draft.modifications[key] ?? EMPTY_MODIFICATION}
                            onChange={(next) => update({ modifications: { ...draft.modifications, [key]: next } })}
                        />
                    ))}
                </details>
            ))}

            <details>
                <summary>Price and security</summary>
                <div className="field-grid">
                    {facts.map((field) => (
                        <FactInput
                            key={field.key}
                            field={field}
                            value={draft.facts[field.key] ?? ""}
                            onChange={(value) => update({ facts: { ...draft.facts, [field.key]: value } })}
                        />
                    ))}
                </div>
            </details>
            <details>
                <summary>Stock stats</summary>
                <StatInputs fields={ratings} values={draft.facts} onChange={(next) => update({ facts: next })} />
            </details>
            <details>
                <summary>Fully upgraded stats</summary>
                <StatInputs fields={ratings} values={draft.upgraded} onChange={(next) => update({ upgraded: next })} />
            </details>
            <details>
                <summary>Where you found it</summary>
                <div className="field-grid">
                    <label className="stacked">
                        Area
                        <input value={draft.area} onChange={(event) => update({ area: event.target.value })} />
                    </label>
                    <label className="stacked">
                        Exact spot or time of day
                        <input value={draft.areaDetail} onChange={(event) => update({ areaDetail: event.target.value })} />
                    </label>
                    <label className="stacked">
                        Map link
                        <input
                            type="url"
                            placeholder="https://"
                            value={draft.mapUrl}
                            onChange={(event) => update({ mapUrl: event.target.value })}
                        />
                    </label>
                </div>
            </details>

            <label className="stacked">
                Comment
                <textarea rows={2} value={draft.comment} onChange={(event) => update({ comment: event.target.value })} />
            </label>
            <label className="stacked">
                Screenshot
                <input ref={screenshot} type="file" accept="image/png,image/jpeg,image/webp" />
            </label>
            <div className="form-actions">
                <button type="submit" className="primary" disabled={status.kind === "saving"}>
                    Save note
                </button>
                <p role="status" className={status.kind === "error" ? "error-text" : undefined}>
                    {status.text}
                </p>
            </div>
        </form>
    );
}

interface ModificationInputProps {
    id: string;
    label: string;
    ratings: Field[];
    draft: ModificationDraft;
    onChange: (draft: ModificationDraft) => void;
}

function ModificationInput({ id, label, ratings, draft, onChange }: ModificationInputProps) {
    return (
        <fieldset className="modification-input">
            <legend>{label}</legend>
            <div className="segmented">
                {ANSWERS.map(({ value, label: answer }) => (
                    <label key={value}>
                        <input
                            type="radio"
                            name={`modification-${id}`}
                            value={value || "unchecked"}
                            checked={draft.answer === value}
                            onChange={() => onChange({ ...draft, answer: value })}
                        />
                        <span>{answer}</span>
                    </label>
                ))}
            </div>
            {draft.answer === "yes" && (
                <div className="modification-extra">
                    <label>
                        Price ${" "}
                        <input
                            type="number"
                            min="0"
                            inputMode="numeric"
                            aria-label={`${label} price`}
                            value={draft.price}
                            onChange={(event) => onChange({ ...draft, price: event.target.value })}
                        />
                    </label>
                    <details>
                        <summary>Stats with this part</summary>
                        <StatInputs
                            fields={ratings}
                            values={draft.upgraded}
                            onChange={(upgraded) => onChange({ ...draft, upgraded })}
                        />
                    </details>
                </div>
            )}
        </fieldset>
    );
}

interface StatInputsProps {
    fields: Field[];
    values: Record<string, string>;
    onChange: (values: Record<string, string>) => void;
}

function StatInputs({ fields, values, onChange }: StatInputsProps) {
    return (
        <div className="field-grid">
            {fields.map(({ key, label, format }) => (
                <label key={key} className="stacked">
                    {label} {format === "rating" ? "(0–10)" : `(${format === "seconds" ? "s" : format})`}
                    <input
                        type="number"
                        step="any"
                        min="0"
                        max={format === "rating" ? 10 : undefined}
                        inputMode="decimal"
                        value={values[key] ?? ""}
                        onChange={(event) => onChange({ ...values, [key]: event.target.value })}
                    />
                </label>
            ))}
        </div>
    );
}

interface FactInputProps {
    field: Field;
    value: string;
    onChange: (value: string) => void;
}

function FactInput({ field, value, onChange }: FactInputProps) {
    const options = field.type === "boolean" ? ["yes", "no"] : field.values;
    return (
        <label className="stacked">
            {field.label}
            {options ? (
                <select value={value} onChange={(event) => onChange(event.target.value)}>
                    <option value="">Not checked</option>
                    {options.map((option) => (
                        <option key={option} value={option}>
                            {{ yes: "Yes", no: "No" }[option] ?? option}
                        </option>
                    ))}
                </select>
            ) : (
                <input
                    type={field.type === "number" ? "number" : "text"}
                    min={field.type === "number" ? 0 : undefined}
                    value={value}
                    onChange={(event) => onChange(event.target.value)}
                />
            )}
        </label>
    );
}
