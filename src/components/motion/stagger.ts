import type { CSSProperties } from 'react';

/** 给卡片外层用的延迟序号；配合 Stagger.module.css 的 --i。 */
export function staggerStyle(index: number): CSSProperties {
  return { '--i': index } as CSSProperties;
}
