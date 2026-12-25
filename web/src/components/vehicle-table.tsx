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
import { memo, useMemo, useRef, type KeyboardEvent, type ReactNode } from "react";
import {
    modificationAnswer,
    modificationKey,
    readAttribute,
    type Filter,
    type FilterTarget,
} from "../filters";
import { formatValue, UNKNOWN } from "../format";
import type { AttributeValue, Catalog, Field, Vehicle } from "../types";
import type { UrlState } from "../url-state";
import { useStoredState } from "../use-stored-state";
import { FilterControl, type FilterContext } from "./filter-control";
import { Popover } from "./popover";
import { ZoomPhoto } from "./vehicle-photo";

interface Props {
    filterContext: FilterContext;
    /** Shown beside the button that chooses columns. */
    toolbar: ReactNode;
    vehicles: Vehicle[];
    sort: UrlState["sort"];
    onSort: (sort: UrlState["sort"]) => void;
    onSelect: (vehicle: Vehicle) => void;
}

const MIN_WIDTH = 64;
const MAX_WIDTH = 640;
const CELL_PADDING = 28;
/** Leaves room for the filter button and the divider. */
const HEADER_PADDING = 62;
const PHONE_WIDTH = 640;
const KEYBOARD_STEP = 16;
const FILTER_PANEL_WIDTH = 290;
const COLUMN_PANEL_WIDTH = 620;

const DEFAULT_COLUMNS = new Set([
    "photo", "name", "class", "sellValue", "tracker", "speed", "acceleration", "handling",
    "offRoad", "strength", "drivetrain", "seats", "spawnArea",
]);

const clampWidth = (width: number) => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.ceil(width)));

/** Estimates a width that shows a whole heading beside its sort arrow and filter button. */
const headerWidth = (label: string) => HEADER_PADDING + 24 + label.length * 9;

/** Highlights strong ratings, so the best cars stand out while scrolling. */
function ratingClass(field: Field, value: AttributeValue | undefined): string | undefined {
    if (field.format !== "rating" || typeof value !== "number" || value < 7) {
        return undefined;
    }
    return value >= 8 ? "rating-high" : "rating-good";
}

function buildColumns(catalog: Catalog, showUpgraded: boolean): ColumnDef<Vehicle>[] {
    const shared = { sortUndefined: "last", minSize: MIN_WIDTH, maxSize: MAX_WIDTH } as const;
    return [
        {
            ...shared,
            id: "photo",
            header: "Photo",
            cell: ({ row }) => <ZoomPhoto vehicle={row.original} />,
            enableSorting: false,
            enableResizing: false,
            size: 116,
        },
        {
            ...shared,
            id: "name",
            header: "Vehicle",
            accessorFn: ({ name }) => name,
            sortingFn: "alphanumeric",
            size: innerWidth < PHONE_WIDTH ? 140 : 230,
            enableHiding: false,
        },
        ...catalog.fields.map((field): ColumnDef<Vehicle> => ({
            ...shared,
            id: field.key,
            header: field.label,
            accessorFn: (vehicle) => readAttribute(vehicle, field.key, field.upgradable ?? false, showUpgraded),
            cell: ({ getValue, row }) => (
                <>
                    <span className={ratingClass(field, getValue<AttributeValue | undefined>())}>
                        {formatValue(field, getValue<AttributeValue | undefined>())}
                    </span>
                    {row.original.conflicts.includes(field.key) && (
                        <abbr className="conflict" title="Sources disagree. Open the vehicle to compare them.">
                            *
                        </abbr>
                    )}
                </>
            ),
            sortingFn: field.type === "number" ? "basic" : "alphanumeric",
            sortDescFirst: field.type === "number" && !field.lowerIsBetter,
            size: Math.max({ text: 220, category: 160, number: 130, boolean: 115 }[field.type], headerWidth(field.label)),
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
            size: headerWidth(type.label),
        })),
    ];
}

const isNumeric = (meta: unknown) => (meta as { numeric?: boolean } | undefined)?.numeric ?? false;

export function VehicleTable({ filterContext, toolbar, vehicles, sort, onSort, onSelect }: Props) {
    const { catalog, targets, showUpgraded } = filterContext;
    const tableElement = useRef<HTMLTableElement>(null);
    const columns = useMemo(() => buildColumns(catalog, showUpgraded), [catalog, showUpgraded]);
    const defaultVisibility = useMemo(
        () => Object.fromEntries(columns.map(({ id = "" }) => [id, DEFAULT_COLUMNS.has(id)])),
        [columns],
    );
    const [visibility, setVisibility] = useStoredState<VisibilityState>("table-columns", {});
    const [sizing, setSizing] = useStoredState<ColumnSizingState>("column-widths", {});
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
        const widths = Array.from(contents, (content) => {
            const padding = content.closest("thead") ? HEADER_PADDING : CELL_PADDING;
            return content.getBoundingClientRect().width + padding;
        });
        setSizing({ ...sizing, [columnId]: clampWidth(Math.max(0, ...widths)) });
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
            <div className="table-toolbar">
                {toolbar}
                <Popover
                    label={`Columns: ${visibleColumns.length} shown`}
                    button={`Columns: ${visibleColumns.length} shown`}
                    buttonClass=""
                    width={COLUMN_PANEL_WIDTH}
                >
                    {() => (
                        <>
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
                        </>
                    )}
                </Popover>
            </div>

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
                                const target = targets.find(({ key }) => key === column.id);
                                return (
                                    <th
                                        key={header.id}
                                        scope="col"
                                        data-header={column.id}
                                        aria-sort={
                                            sorted ? (sorted === "asc" ? "ascending" : "descending") : undefined
                                        }
                                    >
                                        <div className="column-header">
                                            {column.getCanSort() ? (
                                                <button
                                                    type="button"
                                                    className="sort-button"
                                                    onClick={column.getToggleSortingHandler()}
                                                >
                                                    <span data-column={column.id}>
                                                        {label}
                                                        <span className="sort-arrow" aria-hidden="true">
                                                            {sorted ? (sorted === "asc" ? "▲" : "▼") : "↕"}
                                                        </span>
                                                    </span>
                                                </button>
                                            ) : (
                                                <span className="plain-header" data-column={column.id}>
                                                    {label}
                                                </span>
                                            )}
                                            {target && (
                                                <ColumnFilter
                                                    target={target}
                                                    context={filterContext}
                                                    resultCount={vehicles.length}
                                                />
                                            )}
                                        </div>
                                        {column.getCanResize() && (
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
                                        )}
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

const EMPTY_FILTERS: Record<FilterTarget["kind"], (key: string) => Filter> = {
    choice: (key) => ({ kind: "choice", key, values: [] }),
    range: (key) => ({ kind: "range", key }),
    text: (key) => ({ kind: "text", key, query: "" }),
};

interface ColumnFilterProps {
    target: FilterTarget;
    context: FilterContext;
    resultCount: number;
}

/** The button beside a column's name that opens the column's filter. */
function ColumnFilter({ target, context, resultCount }: ColumnFilterProps) {
    const isActive = context.filters.some(({ key }) => key === target.key);
    return (
        <Popover
            label={`Filter ${target.label}${isActive ? " (on)" : ""}`}
            button={
                <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
                    <path d="M1 2h14L9.5 8.8V14l-3-1.6V8.8z" />
                </svg>
            }
            buttonClass={isActive ? "filter-button active" : "filter-button"}
            width={FILTER_PANEL_WIDTH}
        >
            {(panelId) => (
                <>
                    <div className="popover-heading">
                        <strong>{target.label}</strong>
                        <button
                            type="button"
                            disabled={!isActive}
                            onClick={() => context.onFilter(EMPTY_FILTERS[target.kind](target.key))}
                        >
                            Clear
                        </button>
                    </div>
                    <FilterControl {...context} target={target} />
                    <button
                        type="button"
                        className="primary popover-done"
                        popoverTarget={panelId}
                        popoverTargetAction="hide"
                    >
                        Show {resultCount} vehicles
                    </button>
                </>
            )}
        </Popover>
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
                            <td
                                key={cell.id}
                                data-column-cell={cell.column.id}
                                className={isNumeric(cell.column.columnDef.meta) ? "numeric" : undefined}
                            >
                                {content}
                            </td>
                        );
                    })}
                </tr>
            ))}
        </tbody>
    );
});
