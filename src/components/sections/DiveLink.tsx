"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { useDiveTransition } from "@/components/PageTransition";

type Props = Omit<ComponentProps<typeof Link>, "href" | "onNavigate"> & { href: string };

/** A link inside the site that swims there instead of jumping. */
export default function DiveLink({ href, ...rest }: Props) {
  const { diveTo } = useDiveTransition();
  return (
    <Link {...rest} href={href} onNavigate={(event) => {
      event.preventDefault();
      diveTo(href);
    }} />
  );
}
