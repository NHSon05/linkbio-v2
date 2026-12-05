/**
 * Saving the editor draft: autosave after a quiet delay, explicit saves, and revision conflicts. Saves run one at a
 * time in order, so a save or publish started during an autosave uses the revision that autosave produced.
 * Kept free of React so it can be tested with fake timers.
 */
export type SaveResult =
  | { revision: number }
  | { error: string; conflict?: boolean; latestRevision?: number };

export type SaverState<T> = {
  saved: T;
  revision: number;
  saving: boolean;
  /** Someone saved a newer draft. Autosave stops until the user saves over it or reloads. */
  conflict: { latestRevision?: number } | null;
};

export const NETWORK_ERROR = "Không kết nối được máy chủ. Vui lòng thử lại.";

const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

export function createDraftSaver<T>(options: {
  saved: T;
  revision: number;
  delay: number;
  save: (revision: number, draft: T) => Promise<SaveResult>;
  onChange: (state: SaverState<T>) => void;
  onError: (message: string) => void;
}) {
  let state: SaverState<T> = {
    saved: options.saved,
    revision: options.revision,
    saving: false,
    conflict: null,
  };
  let latest = options.saved;
  // The draft whose save failed: not retried until the next edit, so an error can't loop.
  let failed: T | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let queue: Promise<unknown> = Promise.resolve();

  const set = (patch: Partial<SaverState<T>>) => {
    state = { ...state, ...patch };
    options.onChange(state);
  };
  const enqueue = <R>(task: () => Promise<R>) => {
    const result = queue.then(task);
    queue = result.catch(() => undefined);
    return result;
  };
  const due = () =>
    !state.conflict && latest !== failed && !same(latest, state.saved);

  async function write(draft: T, revision: number) {
    set({ saving: true });
    try {
      const result = await options.save(revision, draft);
      if ("error" in result) {
        if (result.conflict)
          set({ conflict: { latestRevision: result.latestRevision } });
        else failed = draft;
        options.onError(result.error);
        return undefined;
      }
      failed = undefined;
      set({ saved: draft, revision: result.revision, conflict: null });
      return result.revision;
    } catch {
      failed = draft;
      options.onError(NETWORK_ERROR);
      return undefined;
    } finally {
      set({ saving: false });
    }
  }

  function autosave() {
    timer = undefined;
    return enqueue(async () => {
      if (due()) await write(latest, state.revision);
    }).then(() => {
      // Edits made while that save ran.
      if (due() && !timer) timer = setTimeout(autosave, options.delay);
    });
  }

  return {
    get state() {
      return state;
    },
    /** The draft changed: save it after the quiet delay (restarted by each edit). */
    schedule(draft: T) {
      // Any edit (undo/redo included) may retry a draft whose save failed.
      if (draft !== latest) failed = undefined;
      latest = draft;
      clearTimeout(timer);
      timer = due() ? setTimeout(autosave, options.delay) : undefined;
    },
    /**
     * Saves now, after any running save; resolves to the saved revision, or undefined after an error or while in
     * conflict. An unchanged draft is not sent again unless `force` (a stand-in for a broken stored draft).
     */
    saveNow(draft: T, force = false) {
      clearTimeout(timer);
      timer = undefined;
      latest = draft;
      return enqueue(async () => {
        if (state.conflict) return undefined;
        if (!force && same(draft, state.saved)) return state.revision;
        return write(draft, state.revision);
      });
    },
    /** Conflict recovery: saves this draft over the newer one, then autosave resumes. */
    overwrite(draft: T) {
      latest = draft;
      return enqueue(async () => {
        const revision = state.conflict?.latestRevision;
        if (revision === undefined) return undefined;
        return write(draft, revision);
      });
    },
    /** Leaving the editor: a pending autosave runs now instead of being dropped. */
    dispose() {
      if (timer) {
        clearTimeout(timer);
        void autosave();
      }
    },
  };
}

export type DraftSaver<T> = ReturnType<typeof createDraftSaver<T>>;
