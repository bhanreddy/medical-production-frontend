import { useEffect, useRef } from 'react';

type Point = { x: number; y: number; previousX: number; previousY: number };
const SEGMENTS = 12;
const TAP_DISTANCE = 6;
const MAX_PULL_DISTANCE = 180;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function useWorkspaceLanyard(brand: string) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const railRef = useRef<HTMLDivElement>(null);
  const lanyardRef = useRef<HTMLDivElement>(null);
  const gripRef = useRef<HTMLButtonElement>(null);
  const wasDragged = useRef(false);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    const rail = railRef.current;
    const lanyard = lanyardRef.current;
    const grip = gripRef.current;
    const ink = canvas?.getContext('2d');
    if (!stage || !canvas || !rail || !lanyard || !grip || !ink) return;

    const still = window.matchMedia('(prefers-reduced-motion: reduce), (max-height: 460px)');
    const letters = Array.from(brand);
    let frame = 0;
    let lastFrame = 0;
    let remainder = 0;
    let width = 0;
    let height = 0;
    let spacing = 0;
    let stretchedSpacing = 0;
    let anchor = { x: 0, y: 7 };
    let points: Point[] = [];
    let drag: { id: number; startX: number; startY: number; offsetX: number; offsetY: number; dx: number; dy: number; lastMove: number } | null = null;

    const resize = () => {
      const strapLength = clamp(window.innerHeight * .17, 76, 136);
      stage.style.setProperty('--lanyard-space', `${strapLength + 28}px`);
      ({ width, height } = stage.getBoundingClientRect());
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      ink.setTransform(scale, 0, 0, scale, 0, 0);
      anchor = { x: width / 2, y: 5 };
      spacing = strapLength / SEGMENTS;
      stretchedSpacing = spacing;
      rail.style.left = `${anchor.x}px`;
      points = Array.from({ length: SEGMENTS + 1 }, (_, i) => {
        const x = anchor.x - i * 1.4;
        const y = anchor.y + i * spacing * .22;
        return { x, y, previousX: x, previousY: y };
      });
      if (drag && grip.hasPointerCapture(drag.id)) grip.releasePointerCapture(drag.id);
      drag = null;
      lanyard.dataset.dragging = 'false';
      lastFrame = 0;
      remainder = 0;
    };

    const simulate = () => {
      const held = drag && wasDragged.current;
      const tip = points[SEGMENTS];
      if (held) {
        stretchedSpacing = Math.max(spacing, Math.hypot(tip.x - anchor.x, tip.y - anchor.y) / SEGMENTS);
      } else {
        stretchedSpacing += (spacing - stretchedSpacing) * .24;
      }
      const end = held ? SEGMENTS - 1 : SEGMENTS;
      for (let i = 1; i <= end; i++) {
        const point = points[i];
        const { x, y } = point;
        point.x += (x - point.previousX) * .977;
        point.y += (y - point.previousY) * .977 + .55;
        point.previousX = x;
        point.previousY = y;
      }

      for (let pass = 0; pass < 7; pass++) {
        for (let i = 0; i < SEGMENTS; i++) {
          const start = points[i];
          const finish = points[i + 1];
          const dx = finish.x - start.x;
          const dy = finish.y - start.y;
          const length = Math.hypot(dx, dy) || .001;
          const correction = (length - stretchedSpacing) / length;
          const pinnedStart = i === 0;
          const pinnedEnd = held && i === SEGMENTS - 1;
          if (!pinnedStart) {
            const share = pinnedEnd ? 1 : .5;
            start.x += dx * correction * share;
            start.y += dy * correction * share;
          }
          if (!pinnedEnd) {
            const share = pinnedStart ? 1 : .5;
            finish.x -= dx * correction * share;
            finish.y -= dy * correction * share;
          }
        }
      }
    };

    const draw = () => {
      const end = points[SEGMENTS];
      const joint = points[SEGMENTS - 1];
      ink.clearRect(0, 0, width, height);
      for (const side of [-1, 1]) {
        const offset = side * 35;
        ink.beginPath();
        ink.moveTo(anchor.x + offset, anchor.y);
        for (let i = 1; i < SEGMENTS; i++) {
          const point = points[i];
          const next = points[i + 1];
          const x = point.x + offset * (1 - i / SEGMENTS);
          const midpoint = (point.x + next.x) / 2 + offset * (1 - (i + .5) / SEGMENTS);
          ink.quadraticCurveTo(x, point.y, midpoint, (point.y + next.y) / 2);
        }
        ink.lineTo(end.x, end.y);
        ink.lineJoin = 'round';
        ink.lineCap = 'round';
        ink.strokeStyle = '#454954';
        ink.lineWidth = 20;
        ink.stroke();
        ink.strokeStyle = '#23252e';
        ink.lineWidth = 17;
        ink.stroke();

        ink.fillStyle = '#e5e7ef';
        ink.font = `700 ${clamp(spacing, 7, 10)}px system-ui, sans-serif`;
        ink.textAlign = 'center';
        ink.textBaseline = 'middle';
        letters.forEach((letter, index) => {
          const position = SEGMENTS * (.17 + .63 * index / Math.max(1, letters.length - 1));
          const segment = Math.floor(position);
          const start = points[segment];
          const finish = points[segment + 1];
          const fraction = position - segment;
          const dx = finish.x - start.x - offset / SEGMENTS;
          const dy = finish.y - start.y;
          ink.save();
          ink.translate(start.x + offset * (1 - segment / SEGMENTS) + dx * fraction, start.y + dy * fraction);
          ink.rotate(Math.atan2(dy, dx) - Math.PI / 2);
          ink.fillText(letter, 0, 0);
          ink.restore();
        });
      }

      const angle = clamp(Math.atan2(end.y - joint.y, end.x - joint.x) - Math.PI / 2, -.45, .45);
      lanyard.style.setProperty('--lanyard-position', `translate3d(${end.x}px, ${end.y}px, 0) translateX(-50%) rotate(${angle}rad)`);
    };

    const tick = (time: number) => {
      const step = 1000 / 60;
      remainder += lastFrame ? Math.min(time - lastFrame, step * 3) : step;
      lastFrame = time;
      while (remainder >= step) {
        simulate();
        remainder -= step;
      }
      draw();
      frame = requestAnimationFrame(tick);
    };

    const resetTilt = () => {
      lanyard.style.removeProperty('--badge-tilt-x');
      lanyard.style.removeProperty('--badge-tilt-y');
    };
    const onDown = (event: PointerEvent) => {
      if (!event.isPrimary || event.button !== 0) return;
      wasDragged.current = false;
      if (still.matches) return;
      const end = points[SEGMENTS];
      drag = {
        id: event.pointerId, startX: event.clientX, startY: event.clientY,
        offsetX: event.clientX - end.x, offsetY: event.clientY - end.y,
        dx: 0, dy: 0, lastMove: 0,
      };
      grip.setPointerCapture(event.pointerId);
    };
    const onMove = (event: PointerEvent) => {
      if (still.matches) return;
      if (!drag) {
        if (event.pointerType === 'touch') return;
        const bounds = grip.getBoundingClientRect();
        const x = clamp((event.clientX - bounds.left) / bounds.width, 0, 1);
        const y = clamp((event.clientY - bounds.top) / bounds.height, 0, 1);
        lanyard.style.setProperty('--badge-tilt-x', `${(0.5 - y) * 16}deg`);
        lanyard.style.setProperty('--badge-tilt-y', `${(x - 0.5) * 16}deg`);
        return;
      }
      if (event.pointerId !== drag.id) return;
      if (!wasDragged.current && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < TAP_DISTANCE) return;
      wasDragged.current = true;
      lanyard.dataset.dragging = 'true';
      resetTilt();
      const end = points[SEGMENTS];
      const halfWidth = lanyard.offsetWidth / 2;
      const edge = halfWidth * .72;
      const x = clamp(event.clientX - drag.offsetX, edge, width - edge);
      const drawerBottom = stage.parentElement?.getBoundingClientRect().bottom ?? stage.getBoundingClientRect().bottom;
      const visibleHeight = drawerBottom - stage.getBoundingClientRect().top;
      const availablePull = Math.max(height, visibleHeight) - lanyard.offsetHeight - 16;
      const lowest = Math.min(anchor.y + SEGMENTS * spacing + MAX_PULL_DISTANCE, availablePull);
      const y = clamp(event.clientY - drag.offsetY, anchor.y + 12, Math.max(lowest, anchor.y + 12));
      drag.dx = clamp(x - end.x, -24, 24);
      drag.dy = clamp(y - end.y, -24, 24);
      drag.lastMove = event.timeStamp;
      end.x = x;
      end.y = y;
      end.previousX = x;
      end.previousY = y;
    };
    const onRelease = (event: PointerEvent) => {
      if (!drag || event.pointerId !== drag.id) return;
      if (wasDragged.current && event.type === 'pointerup' && event.timeStamp - drag.lastMove < 90) {
        const end = points[SEGMENTS];
        end.previousX = end.x - drag.dx;
        end.previousY = end.y - drag.dy;
      }
      drag = null;
      lanyard.dataset.dragging = 'false';
    };
    const syncMotion = () => {
      cancelAnimationFrame(frame);
      resetTilt();
      stage.dataset.moving = String(!still.matches);
      if (still.matches) return;
      resize();
      draw();
      frame = requestAnimationFrame(tick);
    };
    const onResize = () => { if (!still.matches) resize(); };

    grip.addEventListener('pointerdown', onDown);
    grip.addEventListener('pointermove', onMove);
    grip.addEventListener('pointerleave', resetTilt);
    grip.addEventListener('pointerup', onRelease);
    grip.addEventListener('lostpointercapture', onRelease);
    window.addEventListener('resize', onResize);
    still.addEventListener('change', syncMotion);
    syncMotion();
    return () => {
      cancelAnimationFrame(frame);
      delete stage.dataset.moving;
      grip.removeEventListener('pointerdown', onDown);
      grip.removeEventListener('pointermove', onMove);
      grip.removeEventListener('pointerleave', resetTilt);
      grip.removeEventListener('pointerup', onRelease);
      grip.removeEventListener('lostpointercapture', onRelease);
      window.removeEventListener('resize', onResize);
      still.removeEventListener('change', syncMotion);
    };
  }, [brand]);

  return { stageRef, canvasRef, railRef, lanyardRef, gripRef, wasDragged };
}
