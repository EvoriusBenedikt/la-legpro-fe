import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

export type ContextMenuEntry =
  | { type: 'separator'; key: string }
  | {
      type: 'item';
      key: string;
      label: string;
      icon?: ReactNode;
      shortcut?: string;
      disabled?: boolean;
      danger?: boolean;
      onSelect: () => void;
    };

interface EditorContextMenuProps {
  x: number;
  y: number;
  getEntries: () => ContextMenuEntry[];
  onClose: () => void;
}

/* In-app right-click menu for the document paper. Rendered with
   position: fixed and clamped to the viewport; closes on outside press,
   Escape, scroll, resize or after an item runs. Buttons swallow mousedown so
   the editor selection survives until the action executes. */
export default function EditorContextMenu({ x, y, getEntries, onClose }: EditorContextMenuProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const entries = getEntries();
  const [pos, setPos] = useState({ left: x, top: y });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const margin = 8;
    const { width, height } = el.getBoundingClientRect();
    const left = Math.max(margin, Math.min(x, window.innerWidth - width - margin));
    const top = Math.max(margin, Math.min(y, window.innerHeight - height - margin));
    setPos({ left, top });
  }, [x, y, entries.length]);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onClose);
    window.addEventListener('blur', onClose);
    document.addEventListener('scroll', onClose, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onClose);
      window.removeEventListener('blur', onClose);
      document.removeEventListener('scroll', onClose, true);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      className="ed-ctx-menu"
      role="menu"
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {entries.map((entry) =>
        entry.type === 'separator' ? (
          <div key={entry.key} className="ed-ctx-sep" role="separator" />
        ) : (
          <button
            key={entry.key}
            type="button"
            role="menuitem"
            className={'ed-ctx-item' + (entry.danger ? ' ed-ctx-item--danger' : '')}
            disabled={entry.disabled}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onClose();
              entry.onSelect();
            }}
          >
            <span className="ed-ctx-icon" aria-hidden="true">{entry.icon}</span>
            <span className="ed-ctx-label">{entry.label}</span>
            {entry.shortcut && <span className="ed-ctx-shortcut">{entry.shortcut}</span>}
          </button>
        ),
      )}
    </div>
  );
}
