import { useEffect, useRef } from 'react';
import { useOptionalTour } from './tourContext';

/**
 * Triggers the named page tour once `ready` transitions to true for the
 * first time in this mount lifecycle.
 */
export function usePageTour(id: string, ready: boolean) {
  const tour = useOptionalTour();
  const requestedRef = useRef(false);

  useEffect(() => {
    if (!tour || !ready || requestedRef.current) return;
    requestedRef.current = true;
    tour.requestPageTour(id);
  }, [tour, id, ready]);
}
