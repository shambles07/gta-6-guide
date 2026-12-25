import {
    flexRender,
    getCoreRowModel,
    getSortedRowModel,
    useReactTable,
    type ColumnDef,
    type ColumnSizingState,
    type Row,
    type VisibilityState,
} from "@tanstack/react-table";
import { memo, useMemo, useRef, type KeyboardEvent } from "react";
import { modificationAnswer, modificationKey, readAttribute } from "../filters";
import { formatValue, UNKNOWN } from "../format";
import type { AttributeValue, Catalog, Vehicle } from "../types";
import type { UrlState } from "../url-state";
import { useStoredState } from "../use-stored-state";

interface Props {
    catalog: Catalog;
    vehicles: Vehicle[];
    showUpgraded: boolean;
    sort: UrlState["sort"];
    onSort: (sort: UrlState["sort"]) => void;
    onSelect: (vehicle: Vehicle) => void;
}

const MIN_WIDTH = 60;
const MAX_WIDTH = 640;
const CELL_PADDING = 26;
const KEYBOARD_STEP = 16;

const DEFAULT_COLUMNS = new Set([
    "name", "class", "sellValue", "tracker", "entry", "speed", "acceleration", "handling",
    "offRoad", "strength", "drivetrain", "modelYear", "seats", "spawnArea",
]);

const clampWidth = (width: number) => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.ceil(width)));

function buildColumns(catalog: Catalog, showUpgraded: boolean): ColumnDef<Vehicle>[] {
    const shared = { sortUndefined: "last", minSize: MIN_WIDTH, maxSize: MAX_WIDTH } as const;
    return [
        { ...shared, id: "name", header: "Vehicle", accessorFn: ({ name }) => name, sortingFn: "alphanumeric", size: 230, enableHiding: false },
        ...catalog.fields.map((field): ColumnDef<Vehicle> => ({
            ...shared,
            id: field.key,
            header: field.label,
            accessorFn: (vehicle) => readAttribute(vehicle, field.key, field.upgradable ?? false, showUpgraded),
            cell: ({ getValue, row }) => (
                <>
                    {formatValue(field, getValue<AttributeValue | undefined>())}
                    {row.original.conflicts.includes(field.key) && (
                        <abbr className="conflict" title="Sources disagree. Open the vehicle to compare them.">
                            *
                        </abbr>
                    )}
                </>
            ),
            sortingFn: field.type === "number" ? "basic" : "alphanumeric",
            sortDescFirst: field.type === "number" && !field.lowerIsBetter,
            size: { text: 200, category: 150, number: 125, boolean: 100 }[field.type],
            meta: { numeric: field.type === "number" },
        })),
        {
            ...shared,
            id: "spawnArea",
            header: "Spawn areas",
            accessorFn: ({ spawns }) => [...new Set(spawns.map(({ area }) => area))].join(", ") || undefined,
            cell: ({ getValue }) => getValue<string | undefined>() ?? UNKNOWN,
            size: 220,
        },
        ...catalog.modificationTypes.map((type): ColumnDef<Vehicle> => ({
            ...shared,
            id: modificationKey(type.key),
            header: type.label,
            accessorFn: (vehicle) => modificationAnswer(vehicle, type.key),
            cell: ({ getValue }) => ({ yes: "Yes", no: "No" })[getValue<string>()] ?? UNKNOWN,
            size: 115,
        })),
    ];
}

const isNumeric = (meta: unknown) => (meta as { numeric?: boolean } | undefined)?.numeric ?? false;

export function VehicleTable({ catalog, vehicles, showUpgraded, sort, onSort, onSelect }: Props) {
    const tableElement = useRef<HTMLTableElement>(null);
    const columns = useMemo(() => buildColumns(catalog, showUpgraded), [catalog, showUpgraded]);
    const defaultVisibility = useMemo(
        () => Object.fromEntries(columns.map(({ id = "" }) => [id, DEFAULT_COLUMNS.has(id)])),
        [columns],
    );
    const [visibility, setVisibility] = useStoredState<VisibilityState>("table-columns", {});
    const [sizing, setSizing] = useStoredState<ColumnSizingState>("table-widths", {});
    const sorting = useMemo(() => [sort ?? { id: "sellValue", desc: true }], [sort]);
    const columnVisibility = useMemo(() => ({ ...defaultVisibility, ...visibility }), [defaultVisibility, visibility]);

    const table = useReactTable({
        data: vehicles,
        columns,
        state: { sorting, columnSizing: sizing, columnVisibility },
        getRowId: ({ id }) => id,
        getCoreRowModel: getCoreRowModel(),
        getSortedRowModel: getSortedRowModel(),
        columnResizeMode: "onChange",
        enableSortingRemoval: false,
        onColumnSizingChange: (change) => setSizing(typeof change === "function" ? change(sizing) : change),
        onColumnVisibilityChange: (change) =>
            setVisibility(typeof change === "function" ? change(columnVisibility) : change),
        onSortingChange: (change) => {
            const next = typeof change === "function" ? change(sorting) : change;
            onSort(next[0] ?? null);
        },
    });

    /** Fits a column to its widest header or cell, like a spreadsheet does. */
    const autoFit = (columnId: string) => {
        const contents = tableElement.current?.querySelectorAll(`[data-column="${CSS.escape(columnId)}"]`) ?? [];
        const widest = Math.max(0, ...Array.from(contents, (content) => content.getBoundingClientRect().width));
        setSizing({ ...sizing, [columnId]: clampWidth(widest + CELL_PADDING) });
    };

    const resizeWithKeyboard = (event: KeyboardEvent, columnId: string, width: number) => {
        const step = { ArrowLeft: -KEYBOARD_STEP, ArrowRight: KEYBOARD_STEP }[event.key];
        if (step) {
            event.preventDefault();
            setSizing({ ...sizing, [columnId]: clampWidth(width + step) });
        } else if (event.key === "Enter") {
            event.preventDefault();
            autoFit(columnId);
        }
    };

    const visibleColumns = table.getVisibleLeafColumns();
    return (
        <>
            <details className="column-picker">
                <summary>Columns ({visibleColumns.length} shown)</summary>
                <div className="column-list">
                    {table
                        .getAllLeafColumns()
                        .filter((column) => column.getCanHide())
                        .map((column) => (
                            <label key={column.id}>
                                <input
                                    type="checkbox"
                                    checked={column.getIsVisible()}
                                    onChange={column.getToggleVisibilityHandler()}
                                />
                                {String(column.columnDef.header)}
                            </label>
                        ))}
                </div>
                <button
                    type="button"
                    onClick={() => {
                        setVisibility({});
                        setSizing({});
                    }}
                >
                    Reset columns
                </button>
            </details>

            <div className="table-scroll" tabIndex={0} role="region" aria-label="Vehicle table">
                <table ref={tableElement} style={{ width: table.getTotalSize() }}>
                    <colgroup>
                        {visibleColumns.map((column) => (
                            <col key={column.id} style={{ width: column.getSize() }} />
                        ))}
                    </colgroup>
                    <thead>
                        <tr>
                            {table.getFlatHeaders().map((header) => {
                                const { column } = header;
                                const label = String(column.columnDef.header);
                                const sorted = column.getIsSorted();
                                return (
                                    <th
                                        key={header.id}
                                        scope="col"
                                        className={isNumeric(column.columnDef.meta) ? "numeric" : undefined}
                                        aria-sort={
                                            sorted ? (sorted === "asc" ? "ascending" : "descending") : undefined
                                        }
                                    >
                                        <button
                                            type="button"
                                            className="sort-button"
                                            onClick={column.getToggleSortingHandler()}
                                        >
                                            <span data-column={column.id}>
                                                {label}
                                                <span className="sort-arrow" aria-hidden="true">
                                                    {sorted ? (sorted === "asc" ? "▲" : "▼") : ""}
                                                </span>
                                            </span>
                                        </button>
                                        <div
                                            className="resizer"
                                            role="separator"
                                            aria-orientation="vertical"
                                            aria-label={`Resize ${label}`}
                                            aria-valuenow={column.getSize()}
                                            aria-valuemin={MIN_WIDTH}
                                            aria-valuemax={MAX_WIDTH}
                                            tabIndex={0}
                                            title="Drag to resize. Double-click to fit."
                                            onMouseDown={header.getResizeHandler()}
                                            onTouchStart={header.getResizeHandler()}
                                            onDoubleClick={() => autoFit(column.id)}
                                            onKeyDown={(event) =>
                                                resizeWithKeyboard(event, column.id, column.getSize())
                                            }
                                        />
                                    </th>
                                );
                            })}
                        </tr>
                    </thead>
                    <TableRows
                        rows={table.getRowModel().rows}
                        columnIds={visibleColumns.map(({ id }) => id).join()}
                        onSelect={onSelect}
                    />
                </table>
                {vehicles.length === 0 && <p className="message">No vehicles match. Try removing a filter.</p>}
            </div>
        </>
    );
}

interface RowsProps {
    rows: Row<Vehicle>[];
    /** Redraws the rows when columns are shown or hidden, but not on resize. */
    columnIds: string;
    onSelect: (vehicle: Vehicle) => void;
}

const TableRows = memo(function TableRows({ rows, onSelect }: RowsProps) {
    return (
        <tbody>
            {rows.map((row) => (
                <tr key={row.id}>
                    {row.getVisibleCells().map((cell) => {
                        const content = (
                            <span data-column={cell.column.id}>
                                {flexRender(cell.column.columnDef.cell, cell.getContext())}
                            </span>
                        );
                        return cell.column.id === "name" ? (
                            <th key={cell.id} scope="row">
                                <button type="button" className="link-button" onClick={() => onSelect(row.original)}>
                                    {content}
                                </button>
                            </th>
                        ) : (
                            <td key={cell.id} className={isNumeric(cell.column.columnDef.meta) ? "numeric" : undefined}>
                                {content}
                            </td>
                        );
                    })}
                </tr>
            ))}
        </tbody>
    );
});
