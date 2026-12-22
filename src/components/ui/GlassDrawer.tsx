"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useDialog } from "@/hooks/useDialog";

type Props = {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  className?: string;
  children: ReactNode;
};

const never = () => () => {};

/**
 * Portalled to <body>: sections are blurred during the swash, and a filtered
 * ancestor would otherwise become the containing block for a fixed panel.
 */
export default function GlassDrawer({ open, onClose, labelledBy, className = "", children }: Props) {
  const mounted = useSyncExternalStore(never, () => true, () => false);
  const panel = useDialog<HTMLDivElement>(open, onClose);
  if (!mounted) return null;
  return createPortal(
    <div className={`drawer ${className}`} data-open={open} inert={!open}>
      <div className="drawer__scrim" onClick={onClose} />
      <div ref={panel} className="drawer__panel" role="dialog" aria-modal="true"
        aria-labelledby={labelledBy} tabIndex={-1} data-lenis-prevent>
        <button type="button" className="drawer__close" onClick={onClose}>
          Close <kbd>Esc</kbd>
        </button>
        {children}
      </div>
    </div>,
    document.body
  );
}
