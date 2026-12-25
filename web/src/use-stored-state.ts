import { useCallback, useState } from "react";

function readStored<T>(key: string, fallback: T): T {
    try {
        const stored = localStorage.getItem(key);
        return stored === null ? fallback : (JSON.parse(stored) as T);
    } catch {
        return fallback;
    }
}

/** Works like useState, but remembers the value in this browser. */
export function useStoredState<T>(key: string, fallback: T) {
    const [value, setValue] = useState(() => readStored(key, fallback));
    const store = useCallback(
        (next: T) => {
            setValue(next);
            try {
                localStorage.setItem(key, JSON.stringify(next));
            } catch {
                // Private browsing can block storage; the value still works for this visit.
            }
        },
        [key],
    );
    return [value, store] as const;
}
