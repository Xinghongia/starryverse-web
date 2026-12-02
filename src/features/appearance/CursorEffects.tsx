import clsx from 'clsx';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useAppearance } from '../../hooks/useAppearance';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import type { EffectKind } from './settings';
import styles from './CursorEffects.module.css';

interface Particle {
  id: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  rotate: number;
  size: number;
  delay: number;
  glyph: string;
  tone: 'gold' | 'sakura';
}

interface Burst {
  id: number;
  x: number;
  y: number;
  particles: Particle[];
}

const CLICK_GLYPHS: Record<Exclude<EffectKind, 'none'>, string[]> = {
  sparkle: ['✦', '✧', '✦', '✧', '✦', '✧'],
  sakura: ['❀', '✿', '❀', '✿', '❀', '✿'],
};

const TRAIL_GLYPHS: Record<Exclude<EffectKind, 'none'>, string> = {
  sparkle: '✦',
  sakura: '❀',
};

function createClickParticles(
  nextId: () => number,
  kind: Exclude<EffectKind, 'none'>,
): Particle[] {
  const glyphs = CLICK_GLYPHS[kind];
  return glyphs.map((glyph, index) => {
    const angle = (Math.PI * 2 * index) / glyphs.length + Math.random() * 0.5;
    const distance = 26 + Math.random() * 26;
    return {
      id: nextId(),
      x: 0,
      y: 0,
      dx: Math.cos(angle) * distance,
      dy: Math.sin(angle) * distance,
      rotate: (Math.random() - 0.5) * 180,
      size: 11 + Math.random() * 7,
      delay: Math.random() * 70,
      glyph,
      tone: index % 2 === 0 ? 'gold' : 'sakura',
    };
  });
}

function createTrailParticle(
  nextId: () => number,
  kind: Exclude<EffectKind, 'none'>,
  x: number,
  y: number,
): Particle {
  return {
    id: nextId(),
    x,
    y,
    dx: (Math.random() - 0.5) * 20,
    dy: 8 + Math.random() * 12,
    rotate: (Math.random() - 0.5) * 80,
    size: 7 + Math.random() * 5,
    delay: 0,
    glyph: TRAIL_GLYPHS[kind],
    tone: Math.random() > 0.45 ? 'gold' : 'sakura',
  };
}

export function CursorEffects() {
  const { settings } = useAppearance();
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const [bursts, setBursts] = useState<Burst[]>([]);
  const [trails, setTrails] = useState<Particle[]>([]);
  const [container, setContainer] = useState<Element>(
    () => document.fullscreenElement ?? document.body,
  );
  const idRef = useRef(0);
  const timersRef = useRef<Set<number>>(new Set());
  const lastTrailRef = useRef({ time: 0, x: 0, y: 0 });

  useEffect(() => {
    const onChange = () => {
      setContainer(document.fullscreenElement ?? document.body);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers) window.clearTimeout(timer);
      timers.clear();
    };
  }, []);

  useEffect(() => {
    const { clickEffect, trailEffect } = settings.cursor;
    if (clickEffect === 'none' && trailEffect === 'none') return;
    if (reducedMotion) return;
    if (!window.matchMedia('(pointer: fine)').matches) return;

    const schedule = (callback: () => void, delay: number) => {
      const timer = window.setTimeout(() => {
        timersRef.current.delete(timer);
        callback();
      }, delay);
      timersRef.current.add(timer);
    };
    const nextId = () => {
      idRef.current += 1;
      return idRef.current;
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || event.button !== 0) return;
      if (clickEffect === 'none') return;
      const burst: Burst = {
        id: nextId(),
        x: event.clientX,
        y: event.clientY,
        particles: createClickParticles(nextId, clickEffect),
      };
      setBursts((previous) => [...previous.slice(-5), burst]);
      schedule(() => {
        setBursts((previous) => previous.filter((item) => item.id !== burst.id));
      }, 820);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      if (trailEffect === 'none') return;
      const now = performance.now();
      const last = lastTrailRef.current;
      if (now - last.time < 55) return;
      if (Math.hypot(event.clientX - last.x, event.clientY - last.y) < 14) {
        return;
      }
      lastTrailRef.current = {
        time: now,
        x: event.clientX,
        y: event.clientY,
      };
      const particle = createTrailParticle(
        nextId,
        trailEffect,
        event.clientX,
        event.clientY,
      );
      setTrails((previous) => [...previous.slice(-24), particle]);
      schedule(() => {
        setTrails((previous) =>
          previous.filter((item) => item.id !== particle.id),
        );
      }, 650);
    };

    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, [settings.cursor, reducedMotion]);

  if (!bursts.length && !trails.length) return null;

  return createPortal(
    <div className={styles.overlay} data-cursor-effects aria-hidden="true">
      {bursts.map((burst) => (
        <div
          key={burst.id}
          className={styles.burst}
          style={{ left: burst.x, top: burst.y }}
        >
          {burst.particles.map((particle) => (
            <span
              key={particle.id}
              className={clsx(styles.particle, styles[particle.tone])}
              style={
                {
                  '--dx': `${particle.dx}px`,
                  '--dy': `${particle.dy}px`,
                  '--rot': `${particle.rotate}deg`,
                  '--size': `${particle.size}px`,
                  animationDelay: `${particle.delay}ms`,
                } as CSSProperties
              }
            >
              {particle.glyph}
            </span>
          ))}
        </div>
      ))}
      {trails.map((particle) => (
        <span
          key={particle.id}
          className={clsx(styles.trail, styles[particle.tone])}
          style={
            {
              left: particle.x,
              top: particle.y,
              '--dx': `${particle.dx}px`,
              '--dy': `${particle.dy}px`,
              '--rot': `${particle.rotate}deg`,
              '--size': `${particle.size}px`,
            } as CSSProperties
          }
        >
          {particle.glyph}
        </span>
      ))}
    </div>,
    container,
  );
}
