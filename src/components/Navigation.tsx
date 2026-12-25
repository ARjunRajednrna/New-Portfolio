"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import DiveLink from "@/components/sections/DiveLink";
import { depths, profile } from "@/data/portfolioData";

export default function Navigation() {
  const pathname = usePathname();
  const [section, setSection] = useState<string>(depths[0].id);
  // A project belongs to the bubbles it came out of.
  const here = pathname === "/" ? section : pathname.startsWith("/work/") ? "depths" : "";

  useEffect(() => {
    if (pathname !== "/") return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) setSection(entry.target.id);
      }
    }, { rootMargin: "-45% 0px -45% 0px" });
    document.querySelectorAll("main > section[id]").forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, [pathname]);

  return (
    <header className="site-nav">
      <DiveLink href="/" className="site-nav__brand" aria-label={`${profile.name}, home`}>
        {profile.name.split(" ")[0]}
      </DiveLink>
      <nav aria-label="Primary">
        <ul className="site-nav__list">
          {depths.map(({ id, label }) => (
            <li key={id}>
              <DiveLink
                href={`/#${id}`}
                className={`site-nav__link${id === here ? " is-active" : ""}`}
                aria-current={id === here ? "page" : undefined}
              >
                {label}
              </DiveLink>
            </li>
          ))}
        </ul>
      </nav>
    </header>
  );
}
