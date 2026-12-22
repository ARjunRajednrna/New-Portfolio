"use client";

import { useSyncExternalStore } from "react";
import { toastStore } from "@/lib/toast";

export default function Toaster() {
  const message = useSyncExternalStore(toastStore.subscribe, toastStore.get, () => "");
  return (
    <div className="toaster" role="status" aria-live="polite">
      {message && <p key={message}>{message}</p>}
    </div>
  );
}
