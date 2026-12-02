import { describe, expect, it } from 'vitest';
import { uiBoost } from '../src/stage/Stage';

describe('작은 화면 글자 키우기', () => {
  it('충분히 크면 그대로, 작으면 최소 크기까지 키운다', () => {
    expect(uiBoost(1, 54, 13, 2)).toBe(1); // 데스크톱
    expect(uiBoost(0.4, 54, 13, 2)).toBe(1); // 54 × 0.4 = 21.6px
    expect(uiBoost(0.167, 54, 13, 2) * 54 * 0.167).toBeCloseTo(13, 0); // 폰: 화면에서 13px
    expect(uiBoost(0.05, 54, 13, 2)).toBe(2); // 상한
    expect(uiBoost(0, 54, 13, 2)).toBe(1);
  });
});
