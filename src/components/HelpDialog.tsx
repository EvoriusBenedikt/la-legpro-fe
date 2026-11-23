import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { CircleHelp, Compass, RotateCcw, X } from 'lucide-react';
import { useStrings } from '../i18n';
import { useAuth } from '../hooks/useAuth';
import { useDialogA11y } from '../hooks/useDialogA11y';
import { useOptionalTour } from '../tour/tourContext';
import { hasTour, pageTourIdFor } from '../tour/tours';

/* Sidebar footer help (2026-10-11 sidebar redesign): a tiny modal
   listing the shell's keyboard shortcuts and the build version. The
   trigger renders as a sidebar row — icon + label expanded, icon-only
   on the collapsed rail (label stays in the DOM for screen readers).
   A11y mirrors SettingsDialog: useDialogA11y traps focus, Esc closes,
   focus restores to the trigger. */
export default function HelpDialog({ triggerLabel }: { triggerLabel: string }) {
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const t = useStrings();
  const { user } = useAuth();
  const location = useLocation();
  const tour = useOptionalTour();

  const pageTourId = pageTourIdFor(location.pathname, user?.role || '');
  const canTourPage = Boolean(pageTourId && hasTour(pageTourId));

  useDialogA11y(open, () => setOpen(false), panelRef);

  return (
    <>
      <button
        className="sb-row sb-row--footer"
        onClick={() => setOpen(true)}
        data-tip={triggerLabel}
        data-tour="nav-help"
        aria-haspopup="dialog"
      >
        <CircleHelp size={20} className="sb-icon" />
        <span className="sb-label">{triggerLabel}</span>
      </button>

      {open && createPortal(
        <div
          className="help-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div
            className="help-window"
            role="dialog"
            aria-modal="true"
            aria-label={t.sbHelpTitle}
            tabIndex={-1}
            ref={panelRef}
          >
            <div className="help-head">
              <h2>{t.sbHelpTitle}</h2>
              <button
                className="help-close"
                onClick={() => setOpen(false)}
                aria-label={t.sbHelpClose}
              >
                <X size={16} />
              </button>
            </div>
            <ul className="help-list">
              <li><kbd>↑</kbd><kbd>↓</kbd><span>{t.sbHelpKeysNav}</span></li>
              <li><kbd>Enter</kbd><span>{t.sbHelpKeysOpen}</span></li>
              <li><kbd>Esc</kbd><span>{t.sbHelpKeysClose}</span></li>
            </ul>
            {tour && (
              <div className="help-tour-actions">
                <button
                  type="button"
                  className="help-tour-btn"
                  onClick={() => {
                    setOpen(false);
                    tour.restartAll();
                  }}
                >
                  <RotateCcw size={13} aria-hidden="true" />
                  <span>{t.tourReplayBtn}</span>
                </button>
                <button
                  type="button"
                  className="help-tour-btn"
                  disabled={!canTourPage}
                  title={canTourPage ? t.tourPageBtn : t.tourPageUnavailable}
                  onClick={() => {
                    if (!pageTourId || !canTourPage) return;
                    setOpen(false);
                    tour.startTour(pageTourId, { force: true });
                  }}
                >
                  <Compass size={13} aria-hidden="true" />
                  <span>{t.tourPageBtn}</span>
                </button>
              </div>
            )}
            <p className="help-version">{t.sbHelpVersion} 2.0.0</p>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
