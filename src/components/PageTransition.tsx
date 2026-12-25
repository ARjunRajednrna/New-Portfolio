"use client";

import { useGSAP } from "@gsap/react";
import { gsap } from "gsap";
import Lenis from "lenis";
import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import { swash } from "@/components/webgl/swashStore";
import { arriveBelow, canWhirl, openWhirl, placeOf, reachFor } from "@/components/webgl/whirlpool";
import type { Whirl } from "@/components/webgl/whirlShape";
import { experience } from "@/lib/experience-store";

gsap.registerPlugin(useGSAP);

type TransitionApi = {
  /** Swims to another part of the page, or to another page. */
  diveTo: (href: string) => void;
  /** Goes to a project by way of its bubble. sure: it was pressed, not just
   *  passed over, so nothing calls the diver back. */
  enter: (href: string, bubble: HTMLElement, sure: boolean) => void;
};

const TransitionContext = createContext<TransitionApi>({
  diveTo: (href) => {
    window.location.href = href;
  },
  enter: (href, _, sure) => {
    if (sure) window.location.href = href;
  },
});

export function useDiveTransition() {
  return useContext(TransitionContext);
}

const isProject = (path: string) => path.startsWith("/work/");

export function PageTransitionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const overlay = useRef<HTMLDivElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const busy = useRef(false);
  const pending = useRef<string | null>(null);

  const sink = useCallback((href: string, from: Whirl["from"]) => {
    if (busy.current) return;
    busy.current = true;
    openWhirl(from, () => router.push(href, { scroll: false }), (arrived) => {
      busy.current = false;
      if (!arrived) window.location.assign(href);
    });
  }, [router]);

  const diveTo = useCallback(
    (href: string) => {
      const [path, hash] = href.split("#");
      if (pathname === "/") {
        const target = document.getElementById(hash || href.slice(1) || "surface");
        if (target) {
          const arrived = () => target.focus({ preventScroll: true });
          if (swash.travel) {
            swash.travel(target.getBoundingClientRect().top + window.scrollY, arrived);
          } else {
            target.scrollIntoView({ behavior: "instant" });
            arrived();
          }
          return;
        }
      }
      if (busy.current || path === pathname) return;
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        router.push(href);
        return;
      }
      if (isProject(path) && canWhirl()) {
        sink(href, { x: 0, y: 0, radius: 0.12 });
        return;
      }
      busy.current = true;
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
    [pathname, router, sink]
  );

  const enter = useCallback(
    (href: string, bubble: HTMLElement, sure: boolean) => {
      if (busy.current) return;
      if (canWhirl()) reachFor(bubble, sure, () => sink(href, placeOf(bubble)));
      else if (sure) diveTo(href);
    },
    [diveTo, sink]
  );

  // Emerge when route changes after dive
  useGSAP(() => {
    if (arriveBelow() || !pending.current) return;
    if (pathname !== pending.current) return;

    experience.setPhase("emerging");
    experience.setDiveProgress(1);

    const tl = gsap.timeline({
      onComplete: () => {
        experience.setDiveProgress(0);
        experience.setPhase("ready");
        pending.current = null;
        busy.current = false;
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

  const api = useMemo(() => ({ diveTo, enter }), [diveTo, enter]);
  return (
    <TransitionContext.Provider value={api}>
      {children}
      <div ref={overlay} className="dive-overlay" aria-hidden="true">
        <div ref={veil} className="dive-veil" />
        <div className="dive-caustics" />
      </div>
    </TransitionContext.Provider>
  );
}
