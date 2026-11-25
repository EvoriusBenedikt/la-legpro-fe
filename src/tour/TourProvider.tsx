import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { fill, useStrings } from '../i18n';
import { type EngineHandlers, type EngineLabels, type EngineStep } from './engine';
import TutorialOverlay from './TutorialOverlay';
import { getOnboarding, putOnboarding } from './onboardingApi';
import { TourContext, type ShellControls } from './tourContext';
import { TOURS, resolveTourSteps } from './tours';
import type { OnboardingState, TourStatus } from './types';

interface TourProviderProps {
  mode: 'classic' | 'pengguna';
  children: ReactNode;
}

const AUTO_START_DELAY_MS = 500;
const MOBILE_DRAWER_WAIT_MS = 280;

function isTourEligible(state: OnboardingState, id: string): boolean {
  const def = TOURS[id];
  if (!def || state.disabled) return false;
  const rec = state.tours[id];
  return !rec || rec.version < def.version;
}

function hasOpenModal(): boolean {
  return document.querySelector('[aria-modal="true"]') !== null;
}

export default function TourProvider({ mode, children }: TourProviderProps) {
  const { user } = useAuth();
  const role = user?.role?.toLowerCase() || '';
  const t = useStrings();
  const location = useLocation();
  const navigate = useNavigate();

  const [activeTourId, setActiveTourId] = useState<string | null>(null);
  const [tourSession, setTourSession] = useState<{
    key: number;
    steps: EngineStep[];
    labels: EngineLabels;
    handlers: EngineHandlers;
  } | null>(null);

  const onboardingRef = useRef<OnboardingState | null>(null);
  const activeTourIdRef = useRef<string | null>(null);
  const destroyTourRef = useRef<(() => void) | null>(null);
  const startTimerRef = useRef<number | null>(null);
  const queuedPageTourRef = useRef<string | null>(null);
  const pendingReadyTourRef = useRef<string | null>(null);
  const restartHomePendingRef = useRef(false);
  const actionClickRef = useRef(false);
  const shellControlsRef = useRef<ShellControls | null>(null);
  const prevPathRef = useRef(location.pathname);

  const roleRef = useRef(role);
  const stringsRef = useRef(t);
  useEffect(() => {
    roleRef.current = role;
    stringsRef.current = t;
  }, [role, t]);

  const clearScheduledStart = useCallback(() => {
    if (startTimerRef.current !== null) {
      window.clearTimeout(startTimerRef.current);
      startTimerRef.current = null;
    }
  }, []);

  const persistState = useCallback((next: OnboardingState) => {
    onboardingRef.current = next;
    void putOnboarding(next).catch((err) => {
      console.warn('Failed to persist onboarding state:', err);
    });
  }, []);

  const saveTourOutcome = useCallback(
    (id: string, status: TourStatus) => {
      const def = TOURS[id];
      const current = onboardingRef.current;
      if (!def || !current) return;
      const next: OnboardingState = {
        ...current,
        tours: {
          ...current.tours,
          [id]: {
            status,
            version: def.version,
            at: new Date().toISOString(),
          },
        },
      };
      persistState(next);
    },
    [persistState],
  );

  const startTourNowRef = useRef<((id: string) => void) | null>(null);

  const scheduleTour = useCallback((id: string, delayMs = AUTO_START_DELAY_MS) => {
    clearScheduledStart();
    startTimerRef.current = window.setTimeout(() => {
      startTimerRef.current = null;
      const state = onboardingRef.current;
      if (!state || !isTourEligible(state, id)) return;
      if (activeTourIdRef.current !== null || hasOpenModal()) return;
      startTourNowRef.current?.(id);
    }, delayMs);
  }, [clearScheduledStart]);

  const drainQueuedPageTour = useCallback(() => {
    const queued = queuedPageTourRef.current;
    queuedPageTourRef.current = null;
    if (!queued) return;
    const state = onboardingRef.current;
    if (state && isTourEligible(state, queued)) {
      scheduleTour(queued, AUTO_START_DELAY_MS);
    }
  }, [scheduleTour]);

  const startTourNow = useCallback(
    (id: string) => {
      const def = TOURS[id];
      if (!def) return;

      clearScheduledStart();
      if (destroyTourRef.current) {
        destroyTourRef.current();
        destroyTourRef.current = null;
      }

      const rawSteps = resolveTourSteps(id, roleRef.current);
      if (rawSteps.length === 0) return;

      const needsSidebar = rawSteps.some((s) => s.prepare === 'openSidebar');
      if (needsSidebar) {
        shellControlsRef.current?.openSidebar();
      }

      activeTourIdRef.current = id;
      setActiveTourId(id);
      actionClickRef.current = false;

      const launch = () => {
        if (activeTourIdRef.current !== id) return;
        const curStrings = stringsRef.current;
        const engineSteps: EngineStep[] = rawSteps.map((s) => ({
          target: s.target,
          title: curStrings[s.titleKey],
          body: s.labelParamKey
            ? fill(curStrings[s.bodyKey], { label: curStrings[s.labelParamKey] })
            : curStrings[s.bodyKey],
          kind: s.kind,
          placement: s.placement,
          actionHint: s.target === 'ph-first-workspace' ? curStrings.tourActionHintWorkspace : undefined,
        }));

        setTourSession({
          key: Date.now(),
          steps: engineSteps,
          labels: {
            next: curStrings.tourNext,
            prev: curStrings.tourPrev,
            done: curStrings.tourDone,
            skipAll: curStrings.tourSkipAll,
            closeAria: curStrings.tourCloseAria,
            actionHint: curStrings.tourActionHint,
          },
          handlers: {
            onActionClick: () => {
              actionClickRef.current = true;
            },
            onDone: () => {
              destroyTourRef.current = null;
              activeTourIdRef.current = null;
              actionClickRef.current = false;
              setActiveTourId(null);
              setTourSession(null);
              saveTourOutcome(id, 'completed');
              if (id === 'shell') {
                drainQueuedPageTour();
              }
            },
            onSkipCurrent: () => {
              destroyTourRef.current = null;
              activeTourIdRef.current = null;
              actionClickRef.current = false;
              setActiveTourId(null);
              setTourSession(null);
              saveTourOutcome(id, 'skipped');
              if (id === 'shell') {
                drainQueuedPageTour();
              }
            },
            onSkipAll: () => {
              destroyTourRef.current = null;
              activeTourIdRef.current = null;
              actionClickRef.current = false;
              queuedPageTourRef.current = null;
              setActiveTourId(null);
              setTourSession(null);
              const current = onboardingRef.current ?? { disabled: false, tours: {} };
              persistState({
                ...current,
                disabled: true,
              });
            },
          },
        });

        destroyTourRef.current = () => {
          setTourSession(null);
        };
      };

      const isMobile = window.matchMedia('(max-width: 767px)').matches;
      const delayMs = needsSidebar && isMobile ? MOBILE_DRAWER_WAIT_MS : 80;
      // Wait for Settings/Help dialogs to unmount (and sidebar/drawer layout to settle)
      // before driver.js captures rects and moves focus.
      startTimerRef.current = window.setTimeout(() => {
        startTimerRef.current = null;
        launch();
      }, delayMs);
    },
    [clearScheduledStart, drainQueuedPageTour, persistState, saveTourOutcome],
  );

  useEffect(() => {
    startTourNowRef.current = startTourNow;
  }, [startTourNow]);

  const startTour = useCallback(
    (id: string, opts?: { force?: boolean }) => {
      if (!TOURS[id]) return;
      if (opts?.force) {
        startTourNow(id);
        return;
      }
      const state = onboardingRef.current;
      if (!state || !isTourEligible(state, id)) return;
      if (activeTourIdRef.current !== null || hasOpenModal()) return;
      startTourNow(id);
    },
    [startTourNow],
  );

  const requestPageTour = useCallback(
    (id: string) => {
      if (!TOURS[id]) return;
      const state = onboardingRef.current;
      if (!state) {
        pendingReadyTourRef.current = id;
        return;
      }
      if (!isTourEligible(state, id)) return;

      if (mode === 'classic' && (activeTourIdRef.current === 'shell' || isTourEligible(state, 'shell'))) {
        queuedPageTourRef.current = id;
        return;
      }

      if (activeTourIdRef.current !== null || hasOpenModal()) return;
      scheduleTour(id, AUTO_START_DELAY_MS);
    },
    [mode, scheduleTour],
  );

  const skipAll = useCallback(() => {
    clearScheduledStart();
    if (destroyTourRef.current) {
      destroyTourRef.current();
      destroyTourRef.current = null;
    }
    activeTourIdRef.current = null;
    queuedPageTourRef.current = null;
    actionClickRef.current = false;
    setActiveTourId(null);

    const current = onboardingRef.current ?? { disabled: false, tours: {} };
    persistState({ ...current, disabled: true });
  }, [clearScheduledStart, persistState]);

  const restartAll = useCallback(() => {
    clearScheduledStart();
    if (destroyTourRef.current) {
      destroyTourRef.current();
      destroyTourRef.current = null;
    }
    activeTourIdRef.current = null;
    queuedPageTourRef.current = null;
    actionClickRef.current = false;
    setActiveTourId(null);

    const reset: OnboardingState = { disabled: false, tours: {} };
    persistState(reset);

    if (mode === 'classic') {
      startTourNow('shell');
    } else if (location.pathname === '/home') {
      startTourNow('pengguna-home');
    } else {
      restartHomePendingRef.current = true;
      navigate('/home');
    }
  }, [clearScheduledStart, location.pathname, mode, navigate, persistState, startTourNow]);

  const registerShellControls = useCallback((controls: ShellControls | null) => {
    shellControlsRef.current = controls;
  }, []);

  // Load onboarding state once per authenticated mount (fail closed on error).
  useEffect(() => {
    let cancelled = false;
    getOnboarding()
      .then((state) => {
        if (cancelled) return;
        onboardingRef.current = state;

        if (mode === 'classic') {
          if (isTourEligible(state, 'shell')) {
            if (pendingReadyTourRef.current) {
              queuedPageTourRef.current = pendingReadyTourRef.current;
              pendingReadyTourRef.current = null;
            }
            scheduleTour('shell', AUTO_START_DELAY_MS);
            return;
          }
        }

        const pendingId = pendingReadyTourRef.current;
        pendingReadyTourRef.current = null;
        if (pendingId && isTourEligible(state, pendingId)) {
          if (activeTourIdRef.current === null && !hasOpenModal()) {
            scheduleTour(pendingId, AUTO_START_DELAY_MS);
          }
        }
      })
      .catch(() => {
        // Fail closed: keep onboardingRef.current as null so nothing auto-starts.
      });

    return () => {
      cancelled = true;
    };
  }, [mode, scheduleTour]);

  // Handle route changes: tear down active tour (completing it only if triggered by an action click).
  useEffect(() => {
    if (prevPathRef.current === location.pathname) return;
    prevPathRef.current = location.pathname;
    pendingReadyTourRef.current = null;

    const currentActive = activeTourIdRef.current;
    if (currentActive) {
      clearScheduledStart();
      if (destroyTourRef.current) {
        destroyTourRef.current();
        destroyTourRef.current = null;
      }
      activeTourIdRef.current = null;
      queueMicrotask(() => setActiveTourId(null));

      if (actionClickRef.current) {
        saveTourOutcome(currentActive, 'completed');
      }
      actionClickRef.current = false;
    }

    if (restartHomePendingRef.current && location.pathname === '/home') {
      restartHomePendingRef.current = false;
      startTimerRef.current = window.setTimeout(() => {
        startTimerRef.current = null;
        if (activeTourIdRef.current === null && !hasOpenModal()) {
          startTourNow('pengguna-home');
        }
      }, 200);
    }
  }, [clearScheduledStart, location.pathname, saveTourOutcome, startTourNow]);

  // Unmount cleanup.
  useEffect(() => {
    return () => {
      clearScheduledStart();
      destroyTourRef.current?.();
      destroyTourRef.current = null;
    };
  }, [clearScheduledStart]);

  return (
    <TourContext.Provider
      value={{
        activeTourId,
        startTour,
        requestPageTour,
        restartAll,
        skipAll,
        registerShellControls,
      }}
    >
      {children}
      {tourSession && (
        <TutorialOverlay
          key={tourSession.key}
          steps={tourSession.steps}
          labels={tourSession.labels}
          handlers={tourSession.handlers}
        />
      )}
    </TourContext.Provider>
  );
}
