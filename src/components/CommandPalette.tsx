"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useDiveTransition } from "@/components/PageTransition";
import { depths, formatDepth, projects, socials } from "@/data/portfolioData";
import { useDialog } from "@/hooks/useDialog";
import { copyEmail, downloadResume, viewResume } from "@/lib/actions";

type Command = { id: string; group: string; label: string; hint: string; run: () => void };

export default function CommandPalette() {
  const { diveTo } = useDiveTransition();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const panel = useDialog<HTMLDivElement>(open, () => setOpen(false));

  const commands: Command[] = [
    ...depths.map(({ id, label, depth }) => ({
      id, group: "Navigate", label, hint: formatDepth(depth), run: () => diveTo(`/#${id}`),
    })),
    ...projects.map(({ slug, title, type }) => ({
      id: slug, group: "Projects", label: title, hint: type, run: () => diveTo(`/work/${slug}`),
    })),
    { id: "resume", group: "Actions", label: "View Resume", hint: "New tab", run: viewResume },
    { id: "download", group: "Actions", label: "Download Resume PDF", hint: "PDF", run: downloadResume },
    { id: "email", group: "Actions", label: "Copy Email", hint: "Clipboard", run: () => void copyEmail() },
    ...socials.map(({ id, label, href }) => ({
      id, group: "Socials", label, hint: "New tab",
      run: () => { window.open(href, "_blank", "noopener,noreferrer"); },
    })),
  ];
  const needle = query.trim().toLowerCase();
  const matches = commands.filter(({ label, group }) => `${label} ${group}`.toLowerCase().includes(needle));
  const groups = [...new Set(matches.map(({ group }) => group))];

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
      event.preventDefault();
      // Another dialog already owns focus; stacking a second trap would fight it.
      if (document.querySelector('.drawer[data-open="true"]')) return;
      setQuery("");
      setActive(0);
      setOpen((value) => !value);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function run(command: Command | undefined) {
    if (!command) return;
    setOpen(false);
    // Let the dialog release its scroll lock and focus before acting.
    requestAnimationFrame(() => requestAnimationFrame(command.run));
  }

  function move(index: number) {
    if (!matches.length) return;
    const next = (index + matches.length) % matches.length;
    setActive(next);
    list.current?.querySelector(`#command-${matches[next].id}`)?.scrollIntoView({ block: "nearest" });
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown") move(active + 1);
    else if (event.key === "ArrowUp") move(active - 1);
    else if (event.key === "Enter") run(matches[active]);
    else return;
    event.preventDefault();
  }

  if (!open) return null;
  return (
    <div className="palette">
      <div className="palette__scrim" onClick={() => setOpen(false)} />
      <div ref={panel} className="palette__panel backdrop-blur-xl" role="dialog" aria-modal="true"
        aria-label="Command palette" tabIndex={-1} onKeyDown={onKeyDown}>
        <input data-autofocus type="text" role="combobox" aria-expanded="true" aria-controls="command-list"
          aria-label="Search commands" autoComplete="off" spellCheck={false}
          aria-activedescendant={matches[active] ? `command-${matches[active].id}` : undefined}
          placeholder="Where to?" value={query}
          onChange={(event) => { setQuery(event.target.value); setActive(0); }} />
        <div ref={list} id="command-list" className="palette__list" role="listbox"
          aria-label="Commands" data-lenis-prevent>
          {groups.map((group) => (
            <div key={group} role="group" aria-label={group}>
              <p aria-hidden="true">{group}</p>
              {matches.map((command, index) => command.group === group && (
                <div key={command.id} id={`command-${command.id}`} role="option"
                  aria-selected={index === active}
                  onPointerMove={() => { if (index !== active) setActive(index); }}
                  onClick={() => run(command)}>
                  <span>{command.label}</span><small>{command.hint}</small>
                </div>
              ))}
            </div>
          ))}
          {!matches.length && <p className="palette__empty">No command matches “{query}”.</p>}
        </div>
        <footer aria-hidden="true"><kbd>↑↓</kbd> move · <kbd>Enter</kbd> run · <kbd>Esc</kbd> close</footer>
      </div>
    </div>
  );
}
