import { describe, expect, it } from 'vitest';
import {
  DanmakuEngine,
  danmakuXAt,
  estimateDanmakuWidth,
} from '../src/features/watch/danmaku/engine';
import {
  closestOptionIndex,
  normalizeDanmakuSettings,
} from '../src/features/watch/danmaku/settings';
import type { DanmakuItem, DanmakuType } from '../src/lib/myuko';

function makeItem(
  id: string,
  timeMs: number,
  type: DanmakuType = 0,
  text = '测试',
): DanmakuItem {
  return {
    id,
    text,
    timeMs,
    type,
    color: '#FFFFFF',
    author: '',
    likes: 0,
    fontSize: 0,
    isSelf: false,
    canReport: false,
    canBlock: false,
  };
}

const measure = (text: string, fontSize: number) => text.length * fontSize;
const style = { fontSize: 20, area: 1, speed: 100 };

describe('弹幕分道引擎', () => {
  it('同一时刻的滚动弹幕分到不同轨道', () => {
    const engine = new DanmakuEngine(measure);
    engine.configure(
      [
        makeItem('a', 0, 0, 'abc'),
        makeItem('b', 0, 0, 'abc'),
        makeItem('c', 0, 0, 'abc'),
      ],
      1000,
      400,
      style,
    );
    expect(engine.frameCount).toBe(3);
    const frames = engine.activeAt(0);
    expect(frames.map((frame) => frame.lane)).toEqual([0, 1, 2]);
    expect(frames[0].durationMs).toBe(10600);
    expect(danmakuXAt(frames[0], 0, 1000)).toBe(1000);
    expect(danmakuXAt(frames[0], 5300, 1000)).toBeCloseTo(470);
    expect(engine.activeAt(11000)).toHaveLength(0);
  });

  it('顶部和底部固定弹幕共用显示范围但轨道分开', () => {
    const engine = new DanmakuEngine(measure);
    engine.configure(
      [
        makeItem('top-1', 0, 1),
        makeItem('top-2', 100, 1),
        makeItem('bottom-1', 0, 2),
      ],
      1000,
      400,
      style,
    );
    const frames = engine.activeAt(1000);
    expect(frames).toHaveLength(3);
    const top = frames.filter((frame) => frame.item.type === 1);
    const bottom = frames.filter((frame) => frame.item.type === 2);
    expect(top.map((frame) => frame.lane)).toEqual([0, 1]);
    expect(top[0].top).toBe(4);
    expect(top[1].top).toBe(32);
    expect(bottom[0].top).toBe(376);
    expect(frames[0].durationMs).toBe(4000);
    expect(engine.activeAt(5000)).toHaveLength(0);
  });

  it('没有空轨道时丢弃多余弹幕', () => {
    const engine = new DanmakuEngine(measure);
    engine.configure(
      [0, 1, 2, 3].map((index) => makeItem(`s${index}`, 0)),
      1000,
      100,
      style,
    );
    expect(engine.frameCount).toBe(3);
  });

  it('清屏只屏蔽当前已出现的弹幕', () => {
    const engine = new DanmakuEngine(measure);
    engine.configure(
      [makeItem('a', 0), makeItem('b', 0), makeItem('c', 2000)],
      1000,
      400,
      style,
    );
    expect(engine.activeAt(100)).toHaveLength(2);
    engine.clearAt(100);
    expect(engine.activeAt(100)).toHaveLength(0);
    expect(engine.activeAt(2000)).toHaveLength(1);
  });

  it('按字符估算宽度，避免逐条测量', () => {
    expect(estimateDanmakuWidth('ab', 20)).toBe(22);
    expect(estimateDanmakuWidth('测试', 20)).toBe(40);
    expect(estimateDanmakuWidth('😀', 20)).toBe(20);
  });
});

describe('弹幕设置', () => {
  it('非法或越界值收敛到官方档位', () => {
    const settings = normalizeDanmakuSettings({
      enabled: false,
      opacity: 0.75,
      fontSize: 99,
      area: 0.1,
      speed: 45,
      color: '#ff3b30',
    });
    expect(settings).toEqual({
      enabled: false,
      opacity: 0.8,
      fontSize: 26,
      area: 0.2,
      speed: 50,
      color: '#FF3B30',
    });
  });

  it('缺失字段回到默认值，非法颜色回白色', () => {
    expect(normalizeDanmakuSettings(null)).toMatchObject({
      enabled: true,
      opacity: 0.8,
      fontSize: 18,
      area: 1,
      speed: 88,
      color: '#FFFFFF',
    });
    expect(normalizeDanmakuSettings({ color: '#123' }).color).toBe('#FFFFFF');
  });

  it('计算档位下标', () => {
    expect(closestOptionIndex(18, [12, 14, 18, 22, 26])).toBe(2);
    expect(closestOptionIndex(90, [30, 50, 88, 130, 180])).toBe(2);
  });
});
