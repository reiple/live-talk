import { describe, expect, it } from 'vitest';
import { RIG_EXPRS, RIG_NEUTRAL, rigExpr } from '../src/stage/rigPose';
import { EXPRESSION_NAMES } from '../src/stage/characters';

describe('3D 리그 표정', () => {
  it('플레이스홀더 캐릭터의 모든 표정을 지원한다', () => {
    for (const name of EXPRESSION_NAMES) expect(RIG_EXPRS[name], name).toBeDefined();
  });

  it('모르는 표정은 normal 로 대신한다', () => {
    expect(rigExpr('없는표정')).toEqual(rigExpr('normal'));
    expect(rigExpr('normal')).toEqual(RIG_NEUTRAL);
  });

  it('표정마다 값이 리그 범위 안에 있다', () => {
    for (const name of EXPRESSION_NAMES) {
      const p = rigExpr(name);
      for (const k of ['eye', 'mouth', 'smile', 'pucker', 'eyeSmile', 'point'] as const) {
        expect(p[k], `${name}.${k}`).toBeGreaterThanOrEqual(0);
        expect(p[k], `${name}.${k}`).toBeLessThanOrEqual(1);
      }
      expect(Math.abs(p.brow)).toBeLessThanOrEqual(1);
    }
  });

  it('표정끼리 구분된다', () => {
    expect(rigExpr('smile').smile).toBeGreaterThan(rigExpr('sad').smile);
    expect(rigExpr('angry').brow).toBeLessThan(0);
    expect(rigExpr('point').point).toBe(1);
  });
});
