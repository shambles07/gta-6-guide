import type { Catalog, FieldNote } from "./types";

async function request<T>(path: string, options?: RequestInit): Promise<T> {
    const response = await fetch(path, options);
    if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? `The server responded with ${response.status}.`);
    }
    return (response.status === 204 ? undefined : await response.json()) as T;
}

export const loadCatalog = () => request<Catalog>("/api/catalog");

export const loadNotes = () => request<FieldNote[]>("/api/field-notes");

export const deleteNote = (id: string) => request<undefined>(`/api/field-notes/${id}`, { method: "DELETE" });

export const saveNote = (note: Omit<FieldNote, "id" | "createdAt">) =>
    request<FieldNote>("/api/field-notes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(note),
    });

export const saveScreenshot = (id: string, image: File) =>
    request<FieldNote>(`/api/field-notes/${id}/screenshot`, { method: "PUT", body: image });
