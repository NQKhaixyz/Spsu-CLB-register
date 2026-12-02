"use client";

import { useEffect } from "react";

declare global {
  interface Window {
    nhipAndroidPush?: (memberId: string) => void;
  }
}

export function useAndroidPush(memberId: string | undefined, signedOut: boolean) {
  useEffect(() => {
    if (!memberId && !signedOut) return;
    const sync = () => window.nhipAndroidPush?.(memberId ?? "");
    window.addEventListener("nhip-android-push-ready", sync);
    sync();
    return () => window.removeEventListener("nhip-android-push-ready", sync);
  }, [memberId, signedOut]);
}
