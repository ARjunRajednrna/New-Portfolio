"use client";

import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import Lenis from "lenis";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { experience } from "@/lib/experience-store";

gsap.registerPlugin(useGSAP);

type TransitionApi = {
  diveTo: (href: string) => void;
};

const TransitionContext = createContext<TransitionApi>({
  diveTo: (href) => {
    window.location.href = href;
  },
});

export function useDiveTransition() {
  return useContext(TransitionContext);
}

export function PageTransitionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const overlay = useRef<HTMLDivElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef<string | null>(null);

  const diveTo = useCallback(
    (href: string) => {
      const [path, hash] = href.split("#");
      if (pathname === "/") {
        const target = document.getElementById(hash || href.slice(1) || "surface");
        if (target) {
          const lenis = Lenis.get(document.documentElement);
          if (lenis) {
            lenis.scrollTo(target, {
              duration: 1.25, easing: (t) => .5 - .5 * Math.cos(Math.PI * t),
              onComplete: () => target.focus({ preventScroll: true }),
            });
          } else {
            target.scrollIntoView({ behavior: "instant" });
            target.focus({ preventScroll: true });
          }
          return;
        }
      }
      if (busy || path === pathname) return;
      setBusy(true);
      pending.current = path;
      experience.setPhase("diving");

      const tl = gsap.timeline({
        onComplete: () => {
          router.push(href);
        },
      });

      gsap.set(overlay.current, { autoAlpha: 1, pointerEvents: "auto" });
      gsap.set(veil.current, {
        clipPath: "circle(0% at 50% 45%)",
        scaleY: 1,
      });

      // Plunge: water fills from center + edges deepen
      tl.to(
        veil.current,
        {
          clipPath: "circle(150% at 50% 45%)",
          duration: 0.95,
          ease: "power3.inOut",
          onUpdate: function () {
            experience.setDiveProgress(this.progress());
          },
        },
        0
      )
        .to(
          ".page-shell",
          {
            y: 40,
            opacity: 0,
            filter: "blur(8px)",
            duration: 0.7,
            ease: "power2.in",
          },
          0.1
        )
        .add(() => {
          experience.addRipple(0.5, 0.45, 1.1, 0.035);
          experience.addRipple(0.5, 0.5, 0.7, 0.05);
        }, 0.35);
    },
    [busy, pathname, router]
  );

  // Emerge when route changes after dive
  useGSAP(() => {
    if (!pending.current) return;
    if (pathname !== pending.current) return;

    experience.setPhase("emerging");
    experience.setDiveProgress(1);

    const tl = gsap.timeline({
      onComplete: () => {
        experience.setDiveProgress(0);
        experience.setPhase("ready");
        pending.current = null;
        setBusy(false);
        gsap.set(overlay.current, { autoAlpha: 0, pointerEvents: "none" });
        // A leftover filter would re-anchor the fixed header to the page.
        gsap.set(".page-shell", { clearProps: "transform,opacity,filter" });
      },
    });

    // A hash target must be measured on an unshifted page, while the veil hides it.
    const target = window.location.hash && document.getElementById(window.location.hash.slice(1));
    gsap.set(".page-shell", { y: target ? 0 : -36, opacity: 0, filter: "blur(10px)" });
    if (target) {
      const lenis = Lenis.get(document.documentElement);
      if (lenis) {
        lenis.resize();
        lenis.scrollTo(target, { immediate: true, force: true });
      } else target.scrollIntoView({ behavior: "instant" });
    }

    tl.to(veil.current, {
      clipPath: "circle(0% at 50% 55%)",
      duration: 1.05,
      ease: "power3.inOut",
      onUpdate: function () {
        experience.setDiveProgress(1 - this.progress());
      },
      onStart: () => {
        experience.addRipple(0.5, 0.55, 0.9, 0.04);
      },
    }).to(
      ".page-shell",
      {
        y: 0,
        opacity: 1,
        filter: "blur(0px)",
        duration: 1.1,
        ease: "power3.out",
      },
      0.25
    );
  }, [pathname]);

  return (
    <TransitionContext.Provider value={{ diveTo }}>
      {children}
      <div ref={overlay} className="dive-overlay" aria-hidden="true">
        <div ref={veil} className="dive-veil" />
        <div className="dive-caustics" />
      </div>
    </TransitionContext.Provider>
  );
}
