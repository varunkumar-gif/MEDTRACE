import React, { useEffect, useState } from 'react';
import { motion, useMotionValue, useSpring, AnimatePresence } from 'framer-motion';

function isTypingTarget(el: EventTarget | null): boolean {
  if (!(el instanceof Element)) return false;
  const tag = el.tagName.toLowerCase();
  if (tag === 'textarea' || tag === 'select') return true;
  if (tag === 'input') {
    const type = (el as HTMLInputElement).type?.toLowerCase();
    return !['button', 'submit', 'reset', 'checkbox', 'radio', 'file', 'range', 'color'].includes(type);
  }
  if (el.getAttribute('contenteditable') === 'true' || el.getAttribute('contenteditable') === '') {
    return true;
  }
  return Boolean(el.closest('input, textarea, select, [contenteditable="true"]'));
}

function isInteractiveTarget(el: EventTarget | null): boolean {
  if (!(el instanceof Element)) return false;
  return Boolean(
    el.closest(
      'a, button, [role="button"], [role="link"], label, summary, input[type="submit"], input[type="button"], input[type="checkbox"], input[type="radio"], input[type="file"], .cursor-pointer'
    )
  );
}

interface Ripple {
  id: number;
  x: number;
  y: number;
}

export const CustomStethoscopeCursor: React.FC = () => {
  const [enabled, setEnabled] = useState(false);
  const [visible, setVisible] = useState(false);
  const [hiddenForInput, setHiddenForInput] = useState(false);
  const [hoveringInteractive, setHoveringInteractive] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [ripples, setRipples] = useState<Ripple[]>([]);

  const rawX = useMotionValue(-100);
  const rawY = useMotionValue(-100);

  // Smooth, responsive spring physics so the cursor feels silky without lagging
  const smoothX = useSpring(rawX, { stiffness: 700, damping: 42, mass: 0.25 });
  const smoothY = useSpring(rawY, { stiffness: 700, damping: 42, mass: 0.25 });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const finePointer = window.matchMedia('(pointer: fine)').matches;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const coarseTouch = 'ontouchstart' in window && !finePointer;

    if (!finePointer || reducedMotion || coarseTouch) {
      setEnabled(false);
      document.documentElement.classList.remove('medtrace-custom-cursor');
      return;
    }

    setEnabled(true);
    document.documentElement.classList.add('medtrace-custom-cursor');

    const onMove = (e: MouseEvent) => {
      rawX.set(e.clientX);
      rawY.set(e.clientY);
      setVisible(true);
      setHiddenForInput(isTypingTarget(e.target));
      setHoveringInteractive(isInteractiveTarget(e.target));
    };

    const onDown = (e: MouseEvent) => {
      setPressed(true);
      if (!isTypingTarget(e.target)) {
        const id = Date.now() + Math.random();
        setRipples((prev) => [...prev.slice(-3), { id, x: e.clientX, y: e.clientY }]);
        window.setTimeout(() => {
          setRipples((prev) => prev.filter((r) => r.id !== id));
        }, 420);
      }
    };

    const onUp = () => setPressed(false);
    const onLeave = () => setVisible(false);
    const onEnter = () => setVisible(true);

    window.addEventListener('mousemove', onMove, { passive: true });
    window.addEventListener('mousedown', onDown, { passive: true });
    window.addEventListener('mouseup', onUp, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    document.addEventListener('mouseenter', onEnter);

    return () => {
      document.documentElement.classList.remove('medtrace-custom-cursor');
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
      document.removeEventListener('mouseleave', onLeave);
      document.removeEventListener('mouseenter', onEnter);
    };
  }, [rawX, rawY]);

  if (!enabled) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[9999] overflow-hidden"
      aria-hidden="true"
    >
      {/* Subtle click pulse ripple */}
      <AnimatePresence>
        {ripples.map((r) => (
          <motion.span
            key={r.id}
            initial={{ scale: 0.35, opacity: 0.65 }}
            animate={{ scale: 2.1, opacity: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.38, ease: 'easeOut' }}
            style={{ left: r.x - 10, top: r.y - 10 }}
            className="fixed h-5 w-5 rounded-full border-2 border-teal-400/80"
          />
        ))}
      </AnimatePresence>

      {/* Stethoscope SVG cursor anchored precisely at the chest-piece hotspot */}
      <motion.div
        style={{
          x: smoothX,
          y: smoothY,
        }}
        className="fixed left-0 top-0 will-change-transform"
      >
        <motion.div
          animate={{
            opacity: visible && !hiddenForInput ? 1 : 0,
            scale: pressed ? 0.86 : hoveringInteractive ? 1.14 : 1,
            rotate: hoveringInteractive ? -12 : 0,
          }}
          transition={{
            opacity: { duration: 0.14 },
            scale: { type: 'spring', stiffness: 520, damping: 28 },
            rotate: { type: 'spring', stiffness: 520, damping: 28 },
          }}
          className="relative -translate-x-[6px] -translate-y-[6px] origin-[6px_6px]"
        >
          {/* Tiny focal ring when hovering clickable elements */}
          <motion.span
            animate={{
              scale: hoveringInteractive ? 1 : 0.4,
              opacity: hoveringInteractive ? 0.85 : 0,
            }}
            transition={{ duration: 0.16 }}
            className="absolute -left-[4px] -top-[4px] h-5 w-5 rounded-full bg-teal-400/20 ring-1 ring-teal-500/60"
          />

          <svg
            width="28"
            height="28"
            viewBox="0 0 32 32"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            style={{
              filter: 'drop-shadow(0 2px 5px rgba(11, 23, 48, 0.28))',
            }}
          >
            {/* Chest-piece hotspot at top-left (around 6.5,6.5) so clicking feels razor-accurate */}
            <circle
              cx="6.5"
              cy="6.5"
              r="4.2"
              fill="#FFFFFF"
              stroke="#0B1730"
              strokeWidth="1.9"
            />
            <circle
              cx="6.5"
              cy="6.5"
              r="2"
              fill={hoveringInteractive ? '#14B8A6' : '#0D9488'}
            />

            {/* Flexible medical tubing curving down and toward the earpieces */}
            <path
              d="M9.8 9.2C14.8 14.5 14.5 23.2 9.8 25.8C12.8 28.4 18.8 28.1 21.8 24.4C24.2 21.5 24.4 17.5 21.9 14.8"
              stroke="#0B1730"
              strokeWidth="2.4"
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M9.8 9.2C14.8 14.5 14.5 23.2 9.8 25.8C12.8 28.4 18.8 28.1 21.8 24.4C24.2 21.5 24.4 17.5 21.9 14.8"
              stroke={hoveringInteractive ? '#2DD4BF' : '#14B8A6'}
              strokeWidth="1.2"
              strokeLinecap="round"
              fill="none"
            />

            {/* Binaural Y-junction */}
            <path
              d="M21.9 14.8L18.6 9.8C18 8.9 18.4 7.7 19.4 7.4L20.3 7.1"
              stroke="#0B1730"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M21.9 14.8L26.2 10.6C26.9 9.9 26.8 8.7 26.0 8.1L25.2 7.5"
              stroke="#0B1730"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Soft silicone ear tips */}
            <circle cx="20.4" cy="7.0" r="1.7" fill="#0B1730" />
            <circle cx="25.2" cy="7.4" r="1.7" fill="#0B1730" />
          </svg>
        </motion.div>
      </motion.div>
    </div>
  );
};
