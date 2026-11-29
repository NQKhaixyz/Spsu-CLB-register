"use client";

import { useCallback } from "react";

export function useGameRoomFocus(selectedId?: string) {
  const focus = useCallback((element: HTMLElement | null) => {
    if (!element) return;
    element.focus({ preventScroll: true });
    element.scrollIntoView({ block: "nearest" });
  }, []);

  return (id: string) => ({
    id: `game-room-${id}`,
    ...(selectedId === id ? { "data-game-room-focused": true, tabIndex: -1, ref: focus } : {}),
  });
}
