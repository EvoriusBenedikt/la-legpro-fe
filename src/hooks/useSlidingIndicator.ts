import { useLayoutEffect, useRef, useState } from 'react';

interface IndicatorStyle {
  left: number;
  width: number;
  ready: boolean;
}

export function useSlidingIndicator<T extends string>(
  activeKey: T,
  deps: unknown[] = []
) {
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [indicator, setIndicator] = useState<IndicatorStyle>({
    left: 0,
    width: 0,
    ready: false,
  });

  useLayoutEffect(() => {
    const activeEl = itemRefs.current[activeKey];
    if (!activeEl) return;

    const measure = () => {
      setIndicator({
        left: activeEl.offsetLeft,
        width: activeEl.offsetWidth,
        ready: true,
      });
    };

    measure();

    const observer = new ResizeObserver(measure);
    observer.observe(activeEl);
    if (activeEl.parentElement) observer.observe(activeEl.parentElement);

    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKey, ...deps]);

  const registerRef = (key: T) => (el: HTMLButtonElement | null) => {
    itemRefs.current[key] = el;
  };

  return { indicator, registerRef };
}
