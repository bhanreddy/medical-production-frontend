import { useEffect, useLayoutEffect, useRef } from 'react';
import { Moon, Sun } from 'lucide-react';
import { THEME_TRANSITION_MS, useTheme } from '../../hooks/useTheme';
import '../../styles/theme-toggle.css';

function orbitKeyframes(side: -1 | 1, spin: number, rising: boolean): Keyframe[] {
  return Array.from({ length: 37 }, (_, index) => {
    const time = index / 36;
    const progress = rising ? Math.max(0, (time - .36) / .64) : Math.min(1, time / .65);
    const travel = rising ? -(2.4 * (progress - 1) ** 3 + 1.4 * (progress - 1) ** 2) : progress ** 3;
    const angle = travel * Math.PI / 2;
    const x = side * 115 * Math.sin(angle);
    const y = 115 * (1 - Math.cos(angle));
    const opacity = rising ? Math.min(1, progress / .3) : Math.min(1, (1 - progress) / .45);
    return { offset: time, transform: `translate(${x}%, ${y}%) rotate(${side * spin * travel}deg)`, opacity };
  });
}

const SUN_RISES = orbitKeyframes(1, 120, true);
const SUN_SETS = orbitKeyframes(1, 120, false);
const MOON_RISES = orbitKeyframes(-1, 25, true);
const MOON_SETS = orbitKeyframes(-1, 25, false);

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const previous = useRef(theme);
  const sun = useRef<HTMLSpanElement>(null);
  const moon = useRef<HTMLSpanElement>(null);
  const day = useRef<HTMLSpanElement>(null);
  const night = useRef<HTMLSpanElement>(null);
  const flight = useRef<Animation[]>([]);
  const label = theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode';

  useLayoutEffect(() => {
    const changed = previous.current !== theme;
    previous.current = theme;
    if (!changed) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      flight.current.forEach(animation => animation.cancel());
      flight.current = [];
      return;
    }
    if (!sun.current?.animate || !moon.current || !day.current || !night.current) return;
    if (flight.current.length) {
      flight.current.forEach(animation => animation.reverse());
      return;
    }
    const toDark = theme === 'dark';
    const timing = { duration: THEME_TRANSITION_MS, fill: 'both' as const };
    const skyTiming = { ...timing, easing: 'cubic-bezier(.65, 0, .35, 1)' };
    const swap = [
      sun.current.animate(toDark ? SUN_SETS : SUN_RISES, timing),
      moon.current.animate(toDark ? MOON_RISES : MOON_SETS, timing),
      day.current.animate([{ opacity: toDark ? 1 : 0 }, { opacity: toDark ? 0 : 1 }], skyTiming),
      night.current.animate([{ opacity: toDark ? 0 : 1 }, { opacity: toDark ? 1 : 0 }], skyTiming),
    ];
    flight.current = swap;
    void Promise.allSettled(swap.map(animation => animation.finished)).then(() => {
      if (flight.current !== swap) return;
      flight.current = [];
      swap.forEach(animation => animation.cancel());
    });
  }, [theme]);

  useEffect(() => () => {
    flight.current.forEach(animation => animation.cancel());
    flight.current = [];
  }, []);

  return (
    <button type="button" className="sun-moon-toggle" data-theme={theme} aria-label={label} title={label} onClick={toggleTheme}>
      <span ref={day} className="sun-moon-sky sun-moon-day" aria-hidden />
      <span ref={night} className="sun-moon-sky sun-moon-night" aria-hidden />
      <span ref={sun} className="sun-moon-body sun-moon-sun" aria-hidden><Sun size={19} /></span>
      <span ref={moon} className="sun-moon-body sun-moon-moon" aria-hidden><Moon size={18} fill="currentColor" /></span>
    </button>
  );
}
