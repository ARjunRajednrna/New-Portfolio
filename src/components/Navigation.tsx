"use client";

import { usePathname } from "next/navigation";
import { useDiveTransition } from "@/components/PageTransition";

const links = [
  { href: "/", label: "Surface" },
  { href: "/work", label: "Depths" },
  { href: "/about", label: "Tide" },
  { href: "/contact", label: "Shore" },
];

export default function Navigation() {
  const pathname = usePathname();
  const { diveTo } = useDiveTransition();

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
          {links.map((link) => {
            const active = pathname === link.href;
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
