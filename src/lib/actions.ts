import Lenis from "lenis";
import { profile } from "@/data/portfolioData";
import { toast } from "./toast";

export async function copyEmail() {
  try {
    await navigator.clipboard.writeText(profile.email);
    toast("Email copied");
  } catch {
    // Clipboard access can be denied; the address itself is still useful.
    toast(`Copy blocked. Email: ${profile.email}`);
  }
}

export function viewResume() {
  window.open(profile.resume, "_blank", "noopener,noreferrer");
}

export function downloadResume() {
  const link = document.createElement("a");
  link.href = profile.resume;
  link.download = profile.resumeFileName;
  link.click();
  toast("Resume download started");
}

/** Lenis owns window.scrollTo while it runs; without it, scroll natively. */
export function scrollToY(y: number, immediate = false) {
  const lenis = Lenis.get(document.documentElement);
  if (lenis) lenis.scrollTo(y, immediate ? { immediate: true } : { duration: 1.25 });
  else window.scrollTo({ top: y, behavior: "auto" });
}
