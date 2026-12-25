import { useEffect, useRef } from "react";
import { formatMoney, formatValue, UNKNOWN } from "../format";
import type { Catalog, Field, Vehicle } from "../types";

interface Props {
    catalog: Catalog;
    vehicle: Vehicle;
    onClose: () => void;
    onAddNote: () => void;
}

export function VehicleDetails({ catalog, vehicle, onClose, onAddNote }: Props) {
    const dialog = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const element = dialog.current;
        element?.showModal();
        return () => element?.close();
    }, []);

    const sourceName = (id: string) => catalog.sources.find((source) => source.id === id)?.name ?? id;
    const groups = Map.groupBy(catalog.fields, (field) => field.group);
    const spawns = Map.groupBy(vehicle.spawns, ({ area, detail }) => (detail ? `${area}: ${detail}` : area));
    const checked = catalog.modificationTypes.filter(({ key }) => vehicle.modifications[key]);

    return (
        <dialog
            ref={dialog}
            className="details"
            aria-labelledby="details-heading"
            onClose={onClose}
            onClick={(event) => event.target === event.currentTarget && onClose()}
        >
            <div className="details-body">
                <header>
                    <h2 id="details-heading">{vehicle.name}</h2>
                    <button type="button" className="icon-button" aria-label="Close" onClick={onClose}>
                        ×
                    </button>
                </header>
                <button type="button" className="primary" onClick={onAddNote}>
                    Add a field note
                </button>

                <section>
                    <h3>Where to find it</h3>
                    {vehicle.spawns.length === 0 && <p className="hint">No spawn areas recorded yet.</p>}
                    <ul>
                        {[...spawns].map(([place, reports]) => (
                            <li key={place}>
                                {place} <small>{reports.map(({ sourceId }) => sourceName(sourceId)).join(", ")}</small>
                            </li>
                        ))}
                    </ul>
                    <p className="link-row">
                        {vehicle.mapLinks.map(({ label, url }) => (
                            <a key={url} href={url} target="_blank" rel="noreferrer">
                                {label}
                            </a>
                        ))}
                        {catalog.mapProviders.map(({ name, url }) => (
                            <a key={url} href={url} target="_blank" rel="noreferrer">
                                {name} map
                            </a>
                        ))}
                    </p>
                </section>

                <section>
                    <h3>Modifications</h3>
                    <p className="hint">
                        {checked.length} of {catalog.modificationTypes.length} types checked.
                    </p>
                    <ul className="modification-list">
                        {checked.map(({ key, label }) => {
                            const modification = vehicle.modifications[key];
                            const optionCount = modification?.options ?? 1;
                            return (
                                modification && (
                                    <li key={key} className={modification.supported ? "yes" : "no"}>
                                        <strong>{label}</strong> {modification.supported ? "Yes" : "No"}
                                        {modification.price !== undefined &&
                                            `, ${optionCount > 1 ? "from " : ""}${formatMoney(modification.price)}`}
                                        {optionCount > 1 && ` (${optionCount} options)`}
                                        {modification.shop && ` at ${modification.shop}`}
                                        <UpgradedStats fields={catalog.fields} stats={modification.upgraded} />
                                        <small>
                                            {sourceName(modification.sourceId)}, {modification.checkedOn}
                                        </small>
                                    </li>
                                )
                            );
                        })}
                    </ul>
                </section>

                {[...groups].map(([group, fields]) => (
                    <section key={group}>
                        <h3>{group}</h3>
                        <dl>
                            {fields.map((field) => (
                                <FieldRow key={field.key} field={field} vehicle={vehicle} sourceName={sourceName} />
                            ))}
                        </dl>
                    </section>
                ))}
            </div>
        </dialog>
    );
}

function UpgradedStats({ fields, stats }: { fields: Field[]; stats?: Record<string, number> }) {
    const parts = fields.flatMap((field) =>
        stats?.[field.key] === undefined ? [] : `${field.label} ${formatValue(field, stats[field.key])}`,
    );
    return parts.length > 0 && <span> ({parts.join(", ")} fitted)</span>;
}

interface FieldRowProps {
    field: Field;
    vehicle: Vehicle;
    sourceName: (id: string) => string;
}

function FieldRow({ field, vehicle, sourceName }: FieldRowProps) {
    const observations = vehicle.observations[field.key] ?? [];
    const disputed = vehicle.conflicts.includes(field.key);
    const upgraded = field.upgradable ? vehicle.upgraded[field.key] : undefined;
    return (
        <div className={observations.length === 0 ? "unknown" : undefined}>
            <dt>{field.label}</dt>
            <dd>
                {formatValue(field, vehicle.attributes[field.key])}
                {upgraded !== undefined && <span className="upgraded"> → {formatValue(field, upgraded)} upgraded</span>}
                {observations.length > 0 && (
                    <small>
                        {disputed && "Sources disagree: "}
                        {observations.map(({ value, sourceId, url, checkedOn }, index) => (
                            <span key={sourceId}>
                                {index > 0 && ", "}
                                {disputed && `${formatValue(field, value) || UNKNOWN} from `}
                                {url ? (
                                    <a href={url} target="_blank" rel="noreferrer" title={`Checked ${checkedOn}`}>
                                        {sourceName(sourceId)}
                                    </a>
                                ) : (
                                    <span title={`Checked ${checkedOn}`}>{sourceName(sourceId)}</span>
                                )}
                            </span>
                        ))}
                    </small>
                )}
            </dd>
        </div>
    );
}
