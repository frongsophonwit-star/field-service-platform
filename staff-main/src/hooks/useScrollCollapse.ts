import { useEffect, useState } from 'react';

/**
 * Scroll-aware auto-collapse hook with hysteresis to prevent layout-shift flicker.
 * Collapses when scrolling past `collapseAt` px and expands again when returning above `expandAt` px.
 */
export function useScrollCollapse(collapseAt = 80, expandAt = 24): boolean {
  const [isCollapsed, setIsCollapsed] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    let rafId = 0;

    const update = () => {
      rafId = 0;
      const y = window.scrollY || window.pageYOffset || 0;
      setIsCollapsed((prev) => {
        if (!prev && y > collapseAt) return true;
        if (prev && y < expandAt) return false;
        return prev;
      });
    };

    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [collapseAt, expandAt]);

  return isCollapsed;
}
