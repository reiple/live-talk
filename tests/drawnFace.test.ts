import { describe, expect, it } from 'vitest';
import { FACE_EXPRS, drawFace, faceKey, faceStyle, type FaceState } from '../src/stage/drawnFace';
import { RIG_EXPRS_DRAWN, bounce, rigExprDrawn } from '../src/stage/rigPose';
import { EXPRESSION_NAMES } from '../src/stage/characters';

/** 캔버스 없이 그리기 호출만 기록하는 가짜 2D 컨텍스트 */
function fakeCtx() {
  const calls: string[] = [];
  const grad = { addColorStop: () => {} };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(t, k: string) {
      if (k in t) return t[k];
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => grad;
      return (...args: unknown[]) =>
        calls.push(`${k}(${args.map((a) => (typeof a === 'number' ? Math.round(a) : a)).join(',')})`);
    },
    set(t, k: string, v) {
      t[k] = v;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

const state = (s: Partial<FaceState> = {}): FaceState => ({
  expr: 'normal',
  gazeX: 0,
  gazeY: 0,
  open: 1,
  talk: 0,
  ...s,
});

describe('그린 얼굴', () => {
  it('플레이스홀더 캐릭터의 모든 표정을 지원하고, 모르는 표정은 normal 로 대신한다', () => {
    for (const name of EXPRESSION_NAMES) expect(FACE_EXPRS[name], name).toBeDefined();
    expect(faceStyle('없는표정')).toBe(FACE_EXPRS.normal);
  });

  it('기본 표정은 시그니처 이빨 입, 화남·슬픔은 무섭지 않은 모양', () => {
    expect(FACE_EXPRS.normal.mouth).toBe('teeth');
    expect(FACE_EXPRS.angry.eyes).toEqual(['chevronL', 'chevronR']);
    expect(FACE_EXPRS.angry.mouth).toBe('pout');
    expect(FACE_EXPRS.sad.tear).toBe(true);
  });

  it('다시 그릴 필요가 없는 작은 변화는 같은 키, 깜빡임·입·표정이 바뀌면 다른 키', () => {
    const k = faceKey(state());
    expect(faceKey(state({ gazeX: 0.01, talk: 0.02 }))).toBe(k);
    expect(faceKey(state({ open: 0 }))).not.toBe(k);
    expect(faceKey(state({ talk: 0.6 }))).not.toBe(k);
    expect(faceKey(state({ expr: 'smile' }))).not.toBe(k);
    expect(faceKey(state({ gazeX: 0.5 }))).not.toBe(k);
  });

  it('모든 표정을 눈 뜸/감음, 말함/안 말함으로 그릴 수 있다', () => {
    for (const expr of EXPRESSION_NAMES)
      for (const open of [1, 0])
        for (const talk of [0, 1])
          for (const panel of [false, true]) {
            const { ctx, calls } = fakeCtx();
            expect(() => drawFace(ctx, state({ expr, open, talk }), { panel })).not.toThrow();
            expect(calls.length, `${expr} ${open} ${talk}`).toBeGreaterThan(5);
          }
  });

  it('말할 때와 눈 감을 때 그림이 달라진다', () => {
    const draw = (s: Partial<FaceState>) => {
      const { ctx, calls } = fakeCtx();
      drawFace(ctx, state(s));
      return calls.join(';');
    };
    expect(draw({ talk: 0.8 })).not.toBe(draw({ talk: 0 }));
    expect(draw({ open: 0 })).not.toBe(draw({ open: 1 }));
  });
});

describe('그린 얼굴용 리그 값', () => {
  it('모든 표정을 지원하고 모르는 표정은 normal', () => {
    for (const name of EXPRESSION_NAMES) expect(RIG_EXPRS_DRAWN[name], name).toBeDefined();
    expect(rigExprDrawn('없는표정')).toEqual(rigExprDrawn('normal'));
  });

  it('화남은 고개를 숙여 노려보지 않고 옆으로 갸웃한다', () => {
    const a = rigExprDrawn('angry');
    expect(a.pitch).toBeLessThan(0.05);
    expect(Math.abs(a.roll)).toBeGreaterThan(0.05);
    expect(rigExprDrawn('point').point).toBe(1);
  });

  it('표정 전환 바운스는 처음에 튀고 1초 안에 멈춘다', () => {
    expect(bounce(0)).toBe(0);
    expect(bounce(0.08)).toBeGreaterThan(0.3);
    expect(Math.abs(bounce(0.9))).toBeLessThan(0.01);
    expect(bounce(5)).toBe(0);
    expect(bounce(-1)).toBe(0);
  });
});
