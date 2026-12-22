"use client";

import { useSyncExternalStore } from "react";
import { profile } from "@/data/portfolioData";

const formatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: profile.timeZone, hour: "2-digit", minute: "2-digit", second: "2-digit",
});

function subscribe(update: () => void) {
  const id = setInterval(update, 1000);
  return () => clearInterval(id);
}

export default function IstClock() {
  const time = useSyncExternalStore(subscribe, () => formatter.format(new Date()), () => "--:--:--");
  return (
    <span className="ist-clock">
      {profile.location} · IST <time suppressHydrationWarning>{time}</time>
    </span>
  );
}
