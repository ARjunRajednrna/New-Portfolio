"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useDiveTransition } from "@/components/PageTransition";

const links = [
  { href: "/", label: "Home" },
  { href: "/work", label: "Work" },
  { href: "/about", label: "About" },
  { href: "/process", label: "Process" },
  { href: "/contact", label: "Contact" },
];

export default function Navigation() {
  const pathname = usePathname();
  const { diveTo } = useDiveTransition();
  const [section, setSection] = useState("/");

  useEffect(() => {
    if (pathname !== "/") return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          const id = entry.target.id;
          setSection(id === "home" ? "/" : `/${id}`);
        }
      }
    }, { rootMargin: "-45% 0px -45% 0px" });
    document.querySelectorAll("main > section[id]").forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, [pathname]);

  return (
    <header className="site-nav">
      <button
        type="button"
        className="site-nav__brand"
        onClick={() => diveTo("/")}
        aria-label="Home"
      >
        Arjun
      </button>
      <nav aria-label="Primary">
        <ul className="site-nav__list">
          {links.filter(link => pathname === "/" || link.href !== "/process").map((link) => {
            const active = (pathname === "/" ? section : pathname) === link.href;
            return (
              <li key={link.href}>
                <button
                  type="button"
                  className={`site-nav__link${active ? " is-active" : ""}`}
                  onClick={() => diveTo(link.href)}
                  aria-current={active ? "page" : undefined}
                >
                  {link.label}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    </header>
  );
}
