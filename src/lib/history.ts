/** Undo/redo steps of the editor draft. Edits closer together than MERGE_MS form one step (typing, dragging). */
export type History<T> = { past: T[]; present: T; future: T[]; at: number };

const MERGE_MS = 600;
const LIMIT = 100;

export const startHistory = <T>(present: T): History<T> => ({
  past: [],
  present,
  future: [],
  at: 0,
});

/** Records `next` as the new present; an edit that changes nothing is ignored. */
export function record<T>(h: History<T>, next: T, now: number): History<T> {
  if (JSON.stringify(next) === JSON.stringify(h.present)) return h;
  const merge = h.past.length > 0 && now - h.at < MERGE_MS;
  return {
    past: merge ? h.past : [...h.past, h.present].slice(-LIMIT),
    present: next,
    future: [],
    at: now,
  };
}

export function undo<T>(h: History<T>): History<T> {
  if (!h.past.length) return h;
  return {
    past: h.past.slice(0, -1),
    present: h.past[h.past.length - 1],
    future: [h.present, ...h.future],
    at: 0,
  };
}

export function redo<T>(h: History<T>): History<T> {
  if (!h.future.length) return h;
  return {
    past: [...h.past, h.present],
    present: h.future[0],
    future: h.future.slice(1),
    at: 0,
  };
}

/** The editor shortcut for a keydown: ⌘/Ctrl+Z undoes, ⇧⌘/Ctrl+Shift+Z or Ctrl+Y redoes. Text fields keep their own undo. */
export function historyShortcut(e: {
  key?: string;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  target: EventTarget | null;
}): "undo" | "redo" | null {
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return null;
  const target = e.target as Partial<Element> | null;
  if (target?.closest?.("input, textarea, select, [contenteditable]"))
    return null;
  // Chrome's autofill fires keydown events without a key.
  const key = e.key?.toLowerCase();
  if (key === "z") return e.shiftKey ? "redo" : "undo";
  if (key === "y" && e.ctrlKey && !e.shiftKey) return "redo";
  return null;
}
