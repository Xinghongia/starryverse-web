import type { DanmakuItem } from '../../../lib/myuko';

/** 弹幕样式中影响分道与速度的部分。 */
export interface DanmakuStyle {
  fontSize: number;
  /** 显示范围，0.1 - 1。 */
  area: number;
  /** 滚动速度，像素/秒。 */
  speed: number;
}

export interface DanmakuFrame {
  item: DanmakuItem;
  lane: number;
  top: number;
  spawnMs: number;
  durationMs: number;
  endMs: number;
  textWidth: number;
  fixed: boolean;
}

export type DanmakuTextMeasurer = (text: string, fontSize: number) => number;

const FIXED_DURATION_MS = 4000;
const FIXED_GAP_MS = 240;
const SCROLL_GAP = 22;

/**
 * 纯逻辑弹幕分道器：滚动弹幕按「前一条尾部完全进入屏幕」释放轨道，
 * 顶部/底部固定显示 4 秒；没有空轨道时直接丢弃，避免整集几万条弹幕
 * 同时堆在屏幕上。
 */
export class DanmakuEngine {
  private readonly measureText: DanmakuTextMeasurer;
  private frames: DanmakuFrame[] = [];
  private readonly muted = new Set<string>();
  private areaHeight = 0;
  private maxLifetimeMs = 0;

  constructor(measureText: DanmakuTextMeasurer = estimateDanmakuWidth) {
    this.measureText = measureText;
  }

  get frameCount(): number {
    return this.frames.length;
  }

  get visibleAreaHeight(): number {
    return this.areaHeight;
  }

  configure(
    items: DanmakuItem[],
    width: number,
    height: number,
    style: DanmakuStyle,
  ): void {
    const safeWidth = Math.max(1, width);
    const safeHeight = Math.max(1, height);
    const fontSize = Math.max(8, style.fontSize);
    const area = Math.min(1, Math.max(0.1, style.area));
    const speed = Math.max(1, style.speed);
    const laneHeight = Math.max(fontSize * 1.4, fontSize + 6);
    this.areaHeight = safeHeight * area;
    const laneCount = Math.max(1, Math.floor(this.areaHeight / laneHeight));

    const scrollFree = new Array<number>(laneCount).fill(-Infinity);
    const topFree = new Array<number>(laneCount).fill(-Infinity);
    const bottomFree = new Array<number>(laneCount).fill(-Infinity);

    const sorted = [...items].sort((a, b) => a.timeMs - b.timeMs);
    const frames: DanmakuFrame[] = [];
    let maxTextWidth = fontSize;

    for (const item of sorted) {
      const text = item.text.trim();
      if (!text) continue;
      const textWidth = Math.max(1, this.measureText(text, fontSize));
      if (textWidth > maxTextWidth) maxTextWidth = textWidth;
      const spawn = Math.max(0, item.timeMs);
      if (item.type === 0) {
        const lane = firstFreeLane(scrollFree, spawn);
        if (lane < 0) continue;
        const duration = Math.max(
          1,
          Math.round(((safeWidth + textWidth) / speed) * 1000),
        );
        // 下一条要等这一条尾巴离开右侧入口，并留出一点横向间距。
        scrollFree[lane] = spawn + ((textWidth + SCROLL_GAP) / speed) * 1000;
        frames.push({
          item,
          lane,
          top: lane * laneHeight + (laneHeight - fontSize) / 2,
          spawnMs: spawn,
          durationMs: duration,
          endMs: spawn + duration,
          textWidth,
          fixed: false,
        });
        continue;
      }
      const free = item.type === 1 ? topFree : bottomFree;
      const lane = firstFreeLane(free, spawn);
      if (lane < 0) continue;
      free[lane] = spawn + FIXED_DURATION_MS + FIXED_GAP_MS;
      const top =
        item.type === 1
          ? lane * laneHeight + (laneHeight - fontSize) / 2
          : this.areaHeight -
            (lane + 1) * laneHeight +
            (laneHeight - fontSize) / 2;
      frames.push({
        item,
        lane,
        top,
        spawnMs: spawn,
        durationMs: FIXED_DURATION_MS,
        endMs: spawn + FIXED_DURATION_MS,
        textWidth,
        fixed: true,
      });
    }

    this.frames = frames;
    this.maxLifetimeMs =
      ((safeWidth + maxTextWidth) / speed) * 1000 + FIXED_DURATION_MS;
  }

  /** 当前时刻仍在屏幕上的弹幕；从可能存活的最早时间开始二分查找。 */
  activeAt(nowMs: number): DanmakuFrame[] {
    if (!this.frames.length) return [];
    const start = lowerBound(this.frames, nowMs - Math.ceil(this.maxLifetimeMs));
    const active: DanmakuFrame[] = [];
    for (let index = start; index < this.frames.length; index += 1) {
      const frame = this.frames[index];
      if (frame.spawnMs > nowMs) break;
      if (frame.endMs <= nowMs) continue;
      if (this.muted.has(frame.item.id)) continue;
      active.push(frame);
    }
    return active;
  }

  /** 清屏只影响当前已经出现的弹幕，后续新弹幕照常显示。 */
  clearAt(nowMs: number): void {
    for (const frame of this.activeAt(nowMs)) {
      this.muted.add(frame.item.id);
    }
  }

  resetMuted(): void {
    this.muted.clear();
  }
}

/** 滚动弹幕在当前时刻的横坐标；顶部/底部弹幕居中。 */
export function danmakuXAt(
  frame: DanmakuFrame,
  nowMs: number,
  viewportWidth: number,
): number {
  if (frame.fixed) return (viewportWidth - frame.textWidth) / 2;
  const duration = frame.durationMs <= 0 ? 1 : frame.durationMs;
  const progress = Math.min(1, Math.max(0, (nowMs - frame.spawnMs) / duration));
  return viewportWidth - progress * (viewportWidth + frame.textWidth);
}

/** 用字符宽度估算文本宽度，避免为整集几万条弹幕逐条 measureText。 */
export function estimateDanmakuWidth(text: string, fontSize: number): number {
  let units = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (code <= 0x7f) {
      units += 0.55;
    } else if (code >= 0x20000) {
      units += 1.2;
    } else {
      units += 1;
    }
  }
  return Math.max(fontSize, units * fontSize);
}

function firstFreeLane(freeAt: number[], spawnMs: number): number {
  for (let lane = 0; lane < freeAt.length; lane += 1) {
    if (freeAt[lane] <= spawnMs) return lane;
  }
  return -1;
}

function lowerBound(frames: DanmakuFrame[], spawnMs: number): number {
  let low = 0;
  let high = frames.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (frames[middle].spawnMs < spawnMs) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  return low;
}
