import clsx from 'clsx';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { buttonClassName } from '../ui/buttonStyles';
import styles from './BannerCarousel.module.css';

export interface HeroSlide {
  id: string;
  title: string;
  imageUrl: string;
  href?: string;
  eyebrow?: string;
  meta?: string[];
}

function pad2(value: number) {
  return String(value).padStart(2, '0');
}

export function BannerCarousel({
  slides,
  className,
}: {
  slides: HeroSlide[];
  className?: string;
}) {
  const reduceMotion = useReducedMotion();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [failedIds, setFailedIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (slides.length < 2 || paused || reduceMotion) return;
    const timer = window.setInterval(() => {
      setIndex((current) => (current + 1) % slides.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [paused, reduceMotion, slides.length]);

  if (!slides.length) return null;

  const safeIndex = slides.length ? index % slides.length : 0;
  const active = slides[safeIndex] ?? slides[0];

  const go = (direction: number) => {
    setIndex((current) => (current + direction + slides.length) % slides.length);
  };

  const markFailed = (id: string) => {
    setFailedIds((current) => {
      const next = new Set(current);
      next.add(id);
      return next;
    });
  };

  return (
    <section
      className={clsx(styles.hero, className)}
      aria-roledescription="carousel"
      aria-label="首页推荐"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      <div className={styles.stage}>
        <div className={clsx(styles.media, 'corner-ticks')}>
          {slides.map((slide, slideIndex) => (
            <div
              key={slide.id}
              className={clsx(styles.slide, slideIndex === safeIndex && styles.active)}
              aria-hidden={slideIndex !== safeIndex}
            >
              {failedIds.has(slide.id) || !slide.imageUrl ? (
                <div className={clsx(styles.fallback, 'pattern-halftone')}>
                  <span>{slide.title.slice(0, 1)}</span>
                </div>
              ) : (
                <img
                  src={slide.imageUrl}
                  alt={slide.title}
                  loading={slideIndex === 0 ? 'eager' : 'lazy'}
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => markFailed(slide.id)}
                />
              )}
            </div>
          ))}
          <span className={styles.counter}>
            {pad2(safeIndex + 1)} / {pad2(slides.length)}
          </span>
          {slides.length > 1 && (
            <>
              <button
                type="button"
                className={styles.arrow}
                data-side="left"
                aria-label="上一张"
                onClick={() => go(-1)}
              >
                <ChevronLeft size={18} />
              </button>
              <button
                type="button"
                className={styles.arrow}
                data-side="right"
                aria-label="下一张"
                onClick={() => go(1)}
              >
                <ChevronRight size={18} />
              </button>
            </>
          )}
        </div>

        <div className={styles.caption}>
          <span className={styles.halftone} aria-hidden="true" />
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={active.id}
              className={styles.captionBody}
              initial={reduceMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: 0.3, ease: [0.22, 0.8, 0.24, 1] }}
            >
              <div className={styles.copy}>
                <span className={styles.eyebrow}>{active.eyebrow ?? 'FEATURED'}</span>
                <h2 className={styles.title}>
                  {active.href ? <Link to={active.href}>{active.title}</Link> : active.title}
                </h2>
                {active.meta && active.meta.length > 0 && (
                  <div className={styles.meta}>
                    {active.meta.map((item) => (
                      <span key={item}>{item}</span>
                    ))}
                  </div>
                )}
              </div>
              <div className={styles.captionFoot}>
                {active.href ? (
                  <Link to={active.href} className={buttonClassName('primary', 'md')}>
                    查看详情
                    <ArrowRight size={15} />
                  </Link>
                ) : (
                  <span className={styles.hint}>今日精选</span>
                )}
                <div className={styles.dots}>
                  {slides.map((slide, dotIndex) => (
                    <button
                      key={slide.id}
                      type="button"
                      className={clsx(styles.dot, dotIndex === safeIndex && styles.dotActive)}
                      aria-label={`第 ${dotIndex + 1} 张`}
                      aria-current={dotIndex === safeIndex}
                      onClick={() => setIndex(dotIndex)}
                    />
                  ))}
                </div>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </section>
  );
}
