import { describe, expect, it } from "vitest";
import { historyShortcut, record, redo, startHistory, undo } from "./history";

describe("editor history", () => {
  it("undoes and redoes separate steps in order", () => {
    let h = startHistory("a");
    h = record(h, "b", 1000);
    h = record(h, "c", 5000);
    h = undo(h);
    expect(h.present).toBe("b");
    h = undo(h);
    expect(h.present).toBe("a");
    expect(undo(h)).toBe(h);
    h = redo(redo(h));
    expect(h.present).toBe("c");
    expect(redo(h)).toBe(h);
  });

  it("merges quick edits into one step and ignores edits that change nothing", () => {
    let h = startHistory("a");
    h = record(h, "ab", 1000);
    h = record(h, "abc", 1200);
    expect(record(h, "abc", 9000)).toBe(h);
    expect(undo(h).present).toBe("a");
  });

  it("a new edit after undo drops the redo steps", () => {
    let h = record(record(startHistory(1), 2, 1000), 3, 5000);
    h = record(undo(h), 9, 9000);
    expect(h.future).toEqual([]);
    expect(undo(h).present).toBe(2);
  });

  it("keeps at most 100 steps", () => {
    let h = startHistory(0);
    for (let i = 1; i <= 150; i++) h = record(h, i, i * 1000);
    expect(h.past).toHaveLength(100);
  });
});

describe("editor history shortcuts", () => {
  const key = (
    k: string | undefined,
    mods: Partial<KeyboardEvent> = {},
    target: unknown = null,
  ) =>
    historyShortcut({
      key: k,
      metaKey: false,
      ctrlKey: false,
      shiftKey: false,
      altKey: false,
      ...mods,
      target: target as EventTarget | null,
    });
  const field = (inText: boolean) => ({ closest: () => (inText ? {} : null) });

  it("maps ⌘Z / Ctrl+Z to undo and ⇧⌘Z / Ctrl+Shift+Z / Ctrl+Y to redo", () => {
    expect(key("z", { metaKey: true })).toBe("undo");
    expect(key("z", { ctrlKey: true })).toBe("undo");
    expect(key("Z", { metaKey: true, shiftKey: true })).toBe("redo");
    expect(key("z", { ctrlKey: true, shiftKey: true })).toBe("redo");
    expect(key("y", { ctrlKey: true })).toBe("redo");
  });

  it("ignores plain keys, Alt combinations, keyless autofill events and text fields", () => {
    expect(key("z")).toBeNull();
    expect(key("z", { metaKey: true, altKey: true })).toBeNull();
    expect(key(undefined, { metaKey: true })).toBeNull();
    expect(key("k", { metaKey: true })).toBeNull();
    expect(key("y", { metaKey: true })).toBeNull();
    expect(key("z", { metaKey: true }, field(true))).toBeNull();
    expect(key("z", { metaKey: true }, field(false))).toBe("undo");
  });
});
