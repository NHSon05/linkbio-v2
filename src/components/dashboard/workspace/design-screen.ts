/** Design sub-screens that another page can open the Design section on (kept out of design.tsx to avoid an import cycle). */
export type PendingScreen = "header";

let pending: PendingScreen | null = null;

/** Makes the next Design view open on `id`; call right before navigating to the Design section. The URL never carries it. */
export function openDesignScreen(id: PendingScreen) {
  pending = id;
}

/** Read once by the Design view when it mounts. */
export function takeDesignScreen() {
  const id = pending;
  pending = null;
  return id;
}
