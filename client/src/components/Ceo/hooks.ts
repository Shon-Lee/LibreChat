import { useEffect, useState } from 'react';

const PHONE_QUERY = '(max-width: 768px)';

function matches(query: string): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(query).matches
    : false;
}

/** Scroll behaviour for a programmatic jump: instant when the owner asked the system for less motion. */
export function scrollBehavior(): ScrollBehavior {
  return matches('(prefers-reduced-motion: reduce)') ? 'auto' : 'smooth';
}

/** True at phone width (the bottom-sheet layout), kept in sync with the CSS breakpoint. */
export function usePhone(): boolean {
  const [phone, setPhone] = useState(() => matches(PHONE_QUERY));
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') {
      return;
    }
    const list = window.matchMedia(PHONE_QUERY);
    const onChange = () => setPhone(list.matches);
    list.addEventListener('change', onChange);
    return () => list.removeEventListener('change', onChange);
  }, []);
  return phone;
}

/** Re-renders on window resize so width-derived layout (the split panel) stays clamped. */
export function useViewportWidth(): number {
  const [width, setWidth] = useState(() =>
    typeof window === 'undefined' ? 1440 : window.innerWidth,
  );
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return width;
}
