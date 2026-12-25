import { useCallback, useEffect, useState } from "react";
import { loadCatalog } from "./api";
import { BestCars } from "./components/best-cars";
import { FieldNotes } from "./components/field-notes";
import { Modifications } from "./components/modifications";
import { TableView } from "./components/table-view";
import { VehicleDetails } from "./components/vehicle-details";
import { progressForChapter, type Progress } from "./eligibility";
import type { Catalog, Vehicle } from "./types";
import { buildUrl, parseUrl, type UrlState, type View } from "./url-state";
import { useStoredState } from "./use-stored-state";

const VIEWS: { id: View; label: string }[] = [
    { id: "best", label: "Best cars" },
    { id: "table", label: "All vehicles" },
    { id: "mods", label: "Modifications" },
    { id: "notes", label: "Field notes" },
];

export function App() {
    const [catalog, setCatalog] = useState<Catalog | null>(null);
    const [error, setError] = useState("");
    const [urlState, setUrlState] = useState(() => parseUrl(location.search));
    const [storedProgress, setProgress] = useStoredState<Progress | null>("progress", null);
    const [selected, setSelected] = useState<Vehicle | null>(null);
    const [noteVehicle, setNoteVehicle] = useState("");

    const refresh = useCallback(async () => {
        try {
            setCatalog(await loadCatalog());
            setError("");
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : String(cause));
        }
    }, []);

    useEffect(() => {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- state is set after the request finishes
        void refresh();
    }, [refresh]);

    useEffect(() => {
        history.replaceState(null, "", location.pathname + buildUrl(urlState));
    }, [urlState]);

    const updateUrl = useCallback(
        (changes: Partial<UrlState>) => setUrlState((current) => ({ ...current, ...changes })),
        [],
    );

    const startNote = (vehicle: Vehicle) => {
        setSelected(null);
        setNoteVehicle(vehicle.name);
        updateUrl({ view: "notes" });
    };

    return (
        <>
            <header className="site-header">
                <strong>Leonida vehicle guide</strong>
                <nav aria-label="Views">
                    {VIEWS.map(({ id, label }) => (
                        <button
                            key={id}
                            type="button"
                            aria-current={urlState.view === id ? "page" : undefined}
                            onClick={() => {
                                updateUrl({ view: id });
                                scrollTo(0, 0);
                            }}
                        >
                            {label}
                        </button>
                    ))}
                </nav>
            </header>

            <main>
                {error && (
                    <p className="message error" role="alert">
                        Couldn’t load the vehicle list. {error}{" "}
                        <button type="button" onClick={() => void refresh()}>
                            Try again
                        </button>
                    </p>
                )}
                {!catalog && !error && <p className="message">Loading vehicles…</p>}
                {catalog && urlState.view === "best" && (
                    <BestCars
                        catalog={catalog}
                        progress={storedProgress ?? progressForChapter(catalog.progression, 1)}
                        onProgress={setProgress}
                        onSelect={setSelected}
                    />
                )}
                {catalog && urlState.view === "table" && (
                    <TableView catalog={catalog} state={urlState} onChange={updateUrl} onSelect={setSelected} />
                )}
                {catalog && urlState.view === "mods" && (
                    <Modifications
                        catalog={catalog}
                        vehicleType={urlState.vehicleType}
                        onVehicleType={(vehicleType) => updateUrl({ vehicleType })}
                        onShowVehicles={(filters) => {
                            updateUrl({ view: "table", filters, search: "" });
                            scrollTo(0, 0);
                        }}
                    />
                )}
                {catalog && urlState.view === "notes" && (
                    <FieldNotes
                        catalog={catalog}
                        vehicleName={noteVehicle}
                        onVehicleName={setNoteVehicle}
                        onSaved={refresh}
                    />
                )}
            </main>

            {catalog && selected && (
                <VehicleDetails
                    catalog={catalog}
                    vehicle={selected}
                    onClose={() => setSelected(null)}
                    onAddNote={() => startNote(selected)}
                />
            )}

            <footer>
                <p>
                    Unofficial fan project for GTA 6, not affiliated with Rockstar Games or Take-Two Interactive. Vehicle
                    pictures are from LeonidaPedia.
                    {catalog && " Data: "}
                    {catalog?.sources
                        .filter((source) => source.url)
                        .map((source, index) => (
                            <span key={source.id}>
                                {index > 0 && ", "}
                                <a href={source.url} target="_blank" rel="noreferrer">
                                    {source.name}
                                </a>
                                {source.licence?.startsWith("CC") && ` (${source.licence})`}
                            </span>
                        ))}
                </p>
            </footer>
        </>
    );
}
