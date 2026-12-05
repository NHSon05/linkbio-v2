import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createDraftSaver,
  NETWORK_ERROR,
  type SaveResult,
} from "./draft-saver";

type Draft = { name: string };

/** A save function whose calls resolve only when the test says so. */
function server() {
  const calls: {
    revision: number;
    draft: Draft;
    resolve: (r: SaveResult) => void;
  }[] = [];
  const save = vi.fn(
    (revision: number, draft: Draft) =>
      new Promise<SaveResult>((resolve) =>
        calls.push({ revision, draft, resolve }),
      ),
  );
  return { calls, save };
}

function setup() {
  const { calls, save } = server();
  const onError = vi.fn();
  const saver = createDraftSaver<Draft>({
    saved: { name: "a" },
    revision: 1,
    delay: 1000,
    save,
    onChange: () => {},
    onError,
  });
  return { calls, save, onError, saver };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("draft autosave", () => {
  it("saves once, a second after the last edit", async () => {
    const { calls, saver } = setup();
    saver.schedule({ name: "b" });
    await vi.advanceTimersByTimeAsync(600);
    saver.schedule({ name: "bc" });
    await vi.advanceTimersByTimeAsync(999);
    expect(calls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ revision: 1, draft: { name: "bc" } });
    calls[0].resolve({ revision: 2 });
    await vi.runAllTimersAsync();
    expect(saver.state).toMatchObject({
      saved: { name: "bc" },
      revision: 2,
      saving: false,
    });
  });

  it("does not save a draft equal to the saved one", async () => {
    const { calls, saver } = setup();
    saver.schedule({ name: "a" });
    await vi.runAllTimersAsync();
    expect(calls).toHaveLength(0);
  });

  it("saves edits made during a save with the new revision afterwards", async () => {
    const { calls, saver } = setup();
    saver.schedule({ name: "b" });
    await vi.advanceTimersByTimeAsync(1000);
    saver.schedule({ name: "c" });
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toHaveLength(1);
    calls[0].resolve({ revision: 2 });
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toHaveLength(2);
    expect(calls[1]).toMatchObject({ revision: 2, draft: { name: "c" } });
  });

  it("stops after a revision conflict: one error, no retries, edits kept", async () => {
    const { calls, onError, saver } = setup();
    saver.schedule({ name: "b" });
    await vi.advanceTimersByTimeAsync(1000);
    calls[0].resolve({ error: "conflict", conflict: true, latestRevision: 5 });
    await vi.advanceTimersByTimeAsync(0);
    for (const name of ["c", "d", "e"]) {
      saver.schedule({ name });
      await vi.advanceTimersByTimeAsync(2000);
    }
    expect(calls).toHaveLength(1);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(saver.state.conflict).toEqual({ latestRevision: 5 });
    expect(saver.state.saved).toEqual({ name: "a" });
    // Explicit saves wait for the user's choice too.
    expect(await saver.saveNow({ name: "e" })).toBeUndefined();
    expect(calls).toHaveLength(1);
  });

  it("recovers from a conflict by saving over the newer revision, then autosaves again", async () => {
    const { calls, saver } = setup();
    saver.schedule({ name: "b" });
    await vi.advanceTimersByTimeAsync(1000);
    calls[0].resolve({ error: "conflict", conflict: true, latestRevision: 5 });
    await vi.advanceTimersByTimeAsync(0);
    const done = saver.overwrite({ name: "mine" });
    await vi.advanceTimersByTimeAsync(0);
    expect(calls[1]).toMatchObject({ revision: 5, draft: { name: "mine" } });
    calls[1].resolve({ revision: 6 });
    expect(await done).toBe(6);
    expect(saver.state.conflict).toBeNull();
    saver.schedule({ name: "later" });
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls[2]).toMatchObject({ revision: 6, draft: { name: "later" } });
  });

  it("an overwrite still sends a revision: a newer save after the conflict makes it conflict again", async () => {
    const { calls, onError, saver } = setup();
    saver.schedule({ name: "b" });
    await vi.advanceTimersByTimeAsync(1000);
    calls[0].resolve({ error: "conflict", conflict: true, latestRevision: 5 });
    await vi.advanceTimersByTimeAsync(0);
    // Someone saves revision 6 before the user clicks "Lưu đè": the overwrite (expecting 5) is refused.
    const done = saver.overwrite({ name: "mine" });
    await vi.advanceTimersByTimeAsync(0);
    expect(calls[1].revision).toBe(5);
    calls[1].resolve({ error: "conflict", conflict: true, latestRevision: 6 });
    expect(await done).toBeUndefined();
    expect(saver.state.conflict).toEqual({ latestRevision: 6 });
    expect(saver.state.saved).toEqual({ name: "a" });
    expect(onError).toHaveBeenCalledTimes(2);
  });

  it("does not retry a failed draft until the next edit, and reports a network error once", async () => {
    const { save, onError, saver } = setup();
    save.mockRejectedValueOnce(new Error("offline"));
    saver.schedule({ name: "b" });
    await vi.advanceTimersByTimeAsync(5000);
    expect(save).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(NETWORK_ERROR);
    saver.schedule({ name: "bc" });
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("an undo back to a draft whose save failed retries it", async () => {
    const { save, saver } = setup();
    const x = { name: "x" };
    save.mockRejectedValueOnce(new Error("offline"));
    saver.schedule(x);
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).toHaveBeenCalledTimes(1);
    saver.schedule({ name: "y" });
    saver.schedule(x); // undo returns the same object
    await vi.advanceTimersByTimeAsync(1000);
    expect(save).toHaveBeenCalledTimes(2);
    expect(save.mock.calls[1][1]).toBe(x);
  });

  it("publishing during an autosave waits for it and reuses its revision", async () => {
    const { calls, saver } = setup();
    saver.schedule({ name: "b" });
    await vi.advanceTimersByTimeAsync(1000);
    // Publish asks for the same draft while the autosave request is in flight.
    const published = saver.saveNow({ name: "b" });
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(1);
    calls[0].resolve({ revision: 2 });
    expect(await published).toBe(2);
    expect(calls).toHaveLength(1);
  });

  it("publishing a newer draft during an autosave saves it after, with the autosave's revision", async () => {
    const { calls, saver } = setup();
    saver.schedule({ name: "b" });
    await vi.advanceTimersByTimeAsync(1000);
    const published = saver.saveNow({ name: "bc" });
    calls[0].resolve({ revision: 2 });
    await vi.advanceTimersByTimeAsync(0);
    expect(calls[1]).toMatchObject({ revision: 2, draft: { name: "bc" } });
    calls[1].resolve({ revision: 3 });
    expect(await published).toBe(3);
  });

  it("a forced save sends an unchanged draft (stand-in for a broken stored draft)", async () => {
    const { calls, saver } = setup();
    const saved = saver.saveNow({ name: "a" }, true);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(1);
    calls[0].resolve({ revision: 2 });
    expect(await saved).toBe(2);
  });

  it("leaving the editor saves a pending edit instead of dropping it", async () => {
    const { calls, saver } = setup();
    saver.schedule({ name: "b" });
    saver.dispose();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toHaveLength(1);
    expect(calls[0].draft).toEqual({ name: "b" });
  });
});
