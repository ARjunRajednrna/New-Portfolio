"use client";

import { layers, projects } from "@/data/portfolioData";
import { useFinds } from "@/lib/finds";

const all = [...projects.map(({ slug }) => slug), ...layers.map(({ id }) => id), "skills"];

/** What the visitor brings back up. Nothing at all for those who found nothing. */
export default function Tally() {
  const found = useFinds();
  const count = all.filter((id) => found.has(id)).length;
  if (count === 0) return null;
  return count === all.length
    ? <>You found everything there is down there. </>
    : <>You found {count} of the {all.length} things down there. </>;
}
