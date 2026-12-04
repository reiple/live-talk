/**
 * 3D 리그 캐릭터(robot-rig-1)의 표정 → 리그 파라미터 매핑.
 * three.js 와 무관한 순수 데이터라 테스트에서 바로 쓸 수 있다.
 */

export interface RigParams {
  /** 고개 좌우(+ = 캐릭터 기준 왼쪽, 화면 오른쪽), 끄덕임(+ = 아래), 기울기(라디안) */
  yaw: number;
  pitch: number;
  roll: number;
  /** 눈 뜬 정도 0~1 */
  eye: number;
  /** 시선 -1~1 (화면 기준 +X 오른쪽, +Y 아래) */
  gazeX: number;
  gazeY: number;
  /** 눈썹 -1(찡그림) ~ 1(올림) */
  brow: number;
  /** 기본 입 벌림 (말할 때는 여기에 립싱크가 더해짐) */
  mouth: number;
  smile: number;
  pucker: number;
  /** 반달 눈 */
  eyeSmile: number;
  /** 오른팔 들어 가리키기 0~1 */
  point: number;
  /** 가슴 그릴 기본 밝기 */
  glow: number;
}

export const RIG_NEUTRAL: RigParams = {
  yaw: 0,
  pitch: 0,
  roll: 0,
  eye: 1,
  gazeX: 0,
  gazeY: 0,
  brow: 0,
  mouth: 0,
  smile: 0.35,
  pucker: 0,
  eyeSmile: 0,
  point: 0,
  glow: 0.04,
};

/** 표정 이름은 플레이스홀더 캐릭터(EXPRESSION_NAMES)와 같다 */
export const RIG_EXPRS: Record<string, Partial<RigParams>> = {
  normal: {},
  smile: { smile: 1, eyeSmile: 0.75, brow: 0.3, roll: 0.06, pitch: -0.04, glow: 0.12 },
  angry: { smile: 0, brow: -1, eye: 0.8, pitch: 0.1, mouth: 0.05, glow: 0.02 },
  surprised: { smile: 0, brow: 1, eye: 1, mouth: 0.45, pucker: 0.4, pitch: -0.12, glow: 0.2 },
  thinking: { smile: 0.1, brow: 0.45, eye: 0.85, gazeX: -0.6, gazeY: -0.7, roll: -0.12, yaw: 0.12, pucker: 0.35 },
  point: { smile: 0.5, brow: -0.25, eye: 0.95, gazeX: 0.5, yaw: -0.18, point: 1 },
  sad: { smile: 0, brow: 0.55, eye: 0.7, gazeY: 0.5, pitch: 0.16, roll: 0.08, glow: 0 },
};

export function rigExpr(name: string): RigParams {
  return { ...RIG_NEUTRAL, ...(RIG_EXPRS[name] ?? RIG_EXPRS.normal) };
}

/**
 * 그린 얼굴(face: "drawn")용 몸·고개 값. 얼굴 셰이프키는 쓰지 않는다.
 * 노려보기·고개 푹 숙이기 대신 고개 갸웃과 볼 부풀리기 쪽으로 (docs/cute-direction.md)
 */
export const RIG_EXPRS_DRAWN: Record<string, Partial<RigParams>> = {
  normal: { roll: 0.05 },
  smile: { roll: 0.14, pitch: -0.06, glow: 0.12 },
  angry: { roll: -0.1, pitch: 0.02, yaw: 0.12, glow: 0.02 },
  surprised: { pitch: -0.14, glow: 0.2 },
  thinking: { gazeX: -0.6, gazeY: -0.7, roll: -0.2, yaw: 0.12 },
  point: { gazeX: 0.5, yaw: -0.18, roll: 0.08, point: 1 },
  sad: { gazeY: 0.5, pitch: 0.12, roll: 0.16, glow: 0 },
};

export function rigExprDrawn(name: string): RigParams {
  return { ...RIG_NEUTRAL, ...(RIG_EXPRS_DRAWN[name] ?? RIG_EXPRS_DRAWN.normal) };
}

/**
 * 표정이 바뀔 때 몸이 한 번 통 튀는 정도. 경과 시간(초) → -1~1 감쇠 진동.
 * 0.6초쯤이면 거의 멈춘다.
 */
export function bounce(elapsed: number) {
  if (!(elapsed >= 0) || elapsed > 1.2) return 0;
  return Math.exp(-6 * elapsed) * Math.sin(elapsed * 16);
}
