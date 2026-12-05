import { describe, expect, it } from "vitest";
import { record, redo, startHistory, undo } from "./history";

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
