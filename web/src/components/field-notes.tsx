import { useCallback, useEffect, useState } from "react";
import { deleteNote, loadNotes } from "../api";
import type { Catalog, FieldNote } from "../types";
import { NoteForm } from "./note-form";
import { CheckTable, NextToCheck, ResearchList } from "./research-list";

interface Props {
    catalog: Catalog;
    vehicleName: string;
    onVehicleName: (name: string) => void;
    onSaved: () => Promise<void>;
}

export function FieldNotes({ catalog, vehicleName, onVehicleName, onSaved }: Props) {
    const [notes, setNotes] = useState<FieldNote[]>([]);
    const [error, setError] = useState("");

    const refresh = useCallback(async () => {
        try {
            setNotes(await loadNotes());
            setError("");
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : String(cause));
        }
    }, []);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request finishes
        void refresh();
    }, [refresh]);

    const remove = async (note: FieldNote) => {
        if (!confirm(`Delete your note about ${note.record.name}? This also deletes its screenshot.`)) {
            return;
        }
        try {
            await deleteNote(note.id);
            await Promise.all([refresh(), onSaved()]);
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : String(cause));
        }
    };

    const pickVehicle = (name: string) => {
        onVehicleName(name);
        document.getElementById("note-heading")?.scrollIntoView({ behavior: "smooth" });
    };

    return (
        <div className="page">
            <header>
                <h1>Field notes: what the game files can’t tell us</h1>
                <p className="lead">
                    Most of this guide comes from LeonidaPedia’s export of the game files. Some facts aren’t in that
                    export, or are only hinted at, so someone has to check them in the game. Record what you find here:
                    it updates the rest of the site straight away and outranks every other source.
                </p>
            </header>
            <CheckTable catalog={catalog} />
            <NextToCheck catalog={catalog} onPick={pickVehicle} />
            <div className="notes-layout">
                <NoteForm
                    catalog={catalog}
                    vehicleName={vehicleName}
                    onVehicleName={onVehicleName}
                    onSaved={async () => {
                        await Promise.all([refresh(), onSaved()]);
                    }}
                />
                <div>
                    <ResearchList catalog={catalog} onPick={pickVehicle} />
                    <section>
                        <div className="heading-row">
                            <h2>
                                Your notes <span className="count">{notes.length}</span>
                            </h2>
                            {notes.length > 0 && (
                                <a href="/api/field-notes/export" download>
                                    Export for the repository
                                </a>
                            )}
                        </div>
                        {error && (
                            <p className="message error" role="alert">
                                {error}
                            </p>
                        )}
                        {notes.length === 0 && !error && (
                            <p className="hint">Notes you save appear here and update the vehicle list straight away.</p>
                        )}
                        <ul className="note-list">
                            {notes.map((note) => (
                                <li key={note.id}>
                                    <div>
                                        <strong>{note.record.name}</strong> <small>{note.record.checkedOn}</small>
                                        <p>{summarize(note, catalog)}</p>
                                        {note.comment && <p>{note.comment}</p>}
                                        {note.screenshot && (
                                            <a href={`/api/screenshots/${note.screenshot}`} target="_blank" rel="noreferrer">
                                                View screenshot
                                            </a>
                                        )}
                                    </div>
                                    <button type="button" onClick={() => void remove(note)}>
                                        Delete
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </section>
                </div>
            </div>
        </div>
    );
}

function summarize({ record }: FieldNote, catalog: Catalog): string {
    const answers = Object.entries(record.modifications ?? {}).map(([key, { supported }]) => {
        const label = catalog.modificationTypes.find((type) => type.key === key)?.label ?? key;
        return `${label}: ${supported ? "yes" : "no"}`;
    });
    const facts = Object.keys(record.attributes ?? {}).length + Object.keys(record.upgraded ?? {}).length;
    const areas = (record.spawns ?? []).map(({ area }) => `Seen in ${area}`);
    return [...answers, ...(facts > 0 ? [`${facts} stats recorded`] : []), ...areas].join(" · ");
}
