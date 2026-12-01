import { useLayoutEffect, useRef } from 'react';

/** Reveal marked elements once as they enter the workspace. Pass changing content to observe new elements. */
export function useScrollReveal(content?: readonly unknown[]) {
  const ref = useRef<HTMLDivElement>(null);
  const revealed = useRef(new WeakSet<Element>());

  useLayoutEffect(() => {
    const container = ref.current;
    if (!container || !('IntersectionObserver' in window)) return;

    const elements = container.querySelectorAll('[data-reveal]');
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const observer = new IntersectionObserver(entries => {
      for (const { isIntersecting, target } of entries) {
        if (!isIntersecting) continue;
        revealed.current.add(target);
        target.classList.remove('reveal-pending');
        observer.unobserve(target);
      }
    }, { root: container.closest('main') });

    const observe = () => {
      observer.disconnect();
      for (const element of elements) {
        const pending = !motion.matches && !revealed.current.has(element);
        element.classList.toggle('reveal-pending', pending);
        if (pending) observer.observe(element);
      }
    };

    observe();
    motion.addEventListener('change', observe);
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', observe);
    };
  }, [content]);

  return ref;
}
