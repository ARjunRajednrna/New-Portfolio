"use client";

import { finds, useFinds } from "@/lib/finds";

type Props = {
  ids: string[];
  /** For those who would rather not search. */
  shortcut: string;
};

/** How much of a dark place has been found. Only shown while it is dark. */
export default function FoundCount({ ids, shortcut }: Props) {
  const found = useFinds();
  const count = ids.filter((id) => found.has(id)).length;
  const all = count === ids.length;
  return (
    <p className="found-count">
      <span aria-live="polite">{all ? `All ${count} found` : `${count} of ${ids.length} found`}</span>
      {!all && <button type="button" onClick={() => finds.add(...ids)}>{shortcut}</button>}
    </p>
  );
}
