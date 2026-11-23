import { createContext, useContext } from 'react';

export interface ShellControls {
  openSidebar: () => void;
}

export interface TourContextValue {
  activeTourId: string | null;
  startTour: (id: string, opts?: { force?: boolean }) => void;
  requestPageTour: (id: string) => void;
  restartAll: () => void;
  skipAll: () => void;
  registerShellControls: (controls: ShellControls | null) => void;
}

export const TourContext = createContext<TourContextValue | null>(null);

export function useTour(): TourContextValue {
  const ctx = useContext(TourContext);
  if (!ctx) {
    throw new Error('useTour must be used within a TourProvider');
  }
  return ctx;
}

export function useOptionalTour(): TourContextValue | null {
  return useContext(TourContext);
}
