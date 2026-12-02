import { describe, expect, it } from 'vitest';
import { pushHistory } from '../src/features/search/history';

describe('pushHistory', () => {
  it('把新词放到最前并去重', () => {
    expect(pushHistory(['仙逆', '斗破苍穹'], '斗破苍穹')).toEqual(['斗破苍穹', '仙逆']);
    expect(pushHistory(['仙逆'], '吞噬星空')).toEqual(['吞噬星空', '仙逆']);
  });

  it('忽略空词并最多保留 8 条', () => {
    const history = Array.from({ length: 8 }, (_, index) => `词${index}`);
    expect(pushHistory(history, '  ')).toEqual(history);
    expect(pushHistory(history, '新词')).toHaveLength(8);
    expect(pushHistory(history, '新词')[0]).toBe('新词');
  });
});
