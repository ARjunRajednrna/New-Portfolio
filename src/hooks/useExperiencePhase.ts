"use client";

import { useSyncExternalStore } from "react";
import { experience, type ExperiencePhase } from "@/lib/experience-store";

export function useExperiencePhase(): ExperiencePhase {
  return useSyncExternalStore(
    experience.subscribe,
    () => experience.phase,
    () => "splash" as const
  );
}
