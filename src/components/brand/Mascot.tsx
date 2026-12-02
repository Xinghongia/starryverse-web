import clsx from 'clsx';
import styles from './Mascot.module.css';

const REEL_HOLES = [0, 72, 144, 216, 288].map((deg) => {
  const rad = (deg * Math.PI) / 180;
  return {
    deg,
    x: 48 + Math.cos(rad) * 23,
    y: 42 + Math.sin(rad) * 23,
  };
});

export function Mascot({
  size = 96,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      className={clsx(styles.mascot, className)}
      width={size}
      height={size}
      viewBox="0 0 96 96"
      role="img"
      aria-label="胶片小精灵卷卷"
    >
      <circle
        cx="48"
        cy="42"
        r="30"
        fill="var(--accent)"
        stroke="var(--ink)"
        strokeWidth="3"
      />
      {REEL_HOLES.map((hole) => (
        <circle
          key={hole.deg}
          cx={hole.x}
          cy={hole.y}
          r="4"
          fill="var(--surface)"
          stroke="var(--ink)"
          strokeWidth="2"
        />
      ))}
      <circle
        cx="48"
        cy="42"
        r="15"
        fill="var(--surface)"
        stroke="var(--ink)"
        strokeWidth="2.5"
      />
      <g className={styles.eyes}>
        <circle cx="43" cy="39" r="2.4" fill="var(--ink)" />
        <circle cx="53" cy="39" r="2.4" fill="var(--ink)" />
      </g>
      <path
        d="M43 48c1.8 2.8 8.2 2.8 10 0"
        fill="none"
        stroke="var(--ink)"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M38 70v7M58 70v7M32 79h12M52 79h12"
        fill="none"
        stroke="var(--ink)"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
