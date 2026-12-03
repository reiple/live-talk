/**
 * 3D 리그 캐릭터의 "그린 얼굴" — 얼굴 메시 대신 머리 앞면에 캔버스로 눈·입·볼을 그린다.
 * 색은 캐릭터 시그니처(노란 발광 눈, 크림색 이빨)를 따른다. 자세한 방향은 docs/cute-direction.md
 *
 * three.js 와 무관해서 테스트와 실험 페이지(lab/cute.ts)에서 바로 쓸 수 있다.
 */

export const FACE_W = 512;
export const FACE_H = 300;

export type EyeShape = 'round' | 'big' | 'small' | 'droopy' | 'happy' | 'chevronL' | 'chevronR';
export type MouthShape = 'teeth' | 'teethSmile' | 'pout' | 'o' | 'flat' | 'frown';

export interface FaceStyle {
  /** 화면 기준 왼쪽 눈 / 오른쪽 눈 */
  eyes: [EyeShape, EyeShape];
  mouth: MouthShape;
  /** 볼터치 진하기 0~1 */
  blush: number;
  /** 말줄임표(생각 중) */
  dots?: boolean;
  /** 눈물 */
  tear?: boolean;
}

/** 표정 이름은 플레이스홀더 캐릭터(EXPRESSION_NAMES)와 같다 */
export const FACE_EXPRS: Record<string, FaceStyle> = {
  normal: { eyes: ['round', 'round'], mouth: 'teeth', blush: 0.45 },
  smile: { eyes: ['happy', 'happy'], mouth: 'teethSmile', blush: 0.75 },
  angry: { eyes: ['chevronL', 'chevronR'], mouth: 'pout', blush: 0.75 },
  surprised: { eyes: ['big', 'big'], mouth: 'o', blush: 0.45 },
  thinking: { eyes: ['small', 'small'], mouth: 'flat', blush: 0.4, dots: true },
  point: { eyes: ['round', 'happy'], mouth: 'teethSmile', blush: 0.55 },
  sad: { eyes: ['droopy', 'droopy'], mouth: 'frown', blush: 0.4, tear: true },
};

export function faceStyle(expr: string): FaceStyle {
  return FACE_EXPRS[expr] ?? FACE_EXPRS.normal;
}

export interface FaceState {
  expr: string;
  /** 시선 -1~1 (화면 기준 +X 오른쪽, +Y 아래) */
  gazeX: number;
  gazeY: number;
  /** 눈 뜬 정도 0~1 (깜빡임) */
  open: number;
  /** 입 벌림 0~1 (립싱크) */
  talk: number;
}

const q = (v: number, step: number) => Math.round(v / step);

/** 그림이 달라지는 만큼만 구분하는 키. 키가 같으면 다시 그리지 않는다 */
export function faceKey(s: FaceState) {
  return [s.expr, q(s.gazeX, 0.05), q(s.gazeY, 0.05), q(s.open, 0.1), q(s.talk, 0.08)].join('|');
}

// 시그니처 색
export const FACE_COLORS = {
  eye: '#ffc93a',
  eyeEdge: '#ffae1a',
  eyeGlow: '#ffb81f',
  eyeCore: '#fff4c0',
  teeth: '#ece7d6',
  dark: '#182226',
  /** 귀 컵과 같은 빨강 계열 */
  blush: '#ff6a52',
  tear: '#7fd0ff',
};

export function drawFace(ctx: CanvasRenderingContext2D, s: FaceState, opts: { panel?: boolean } = {}) {
  const C = FACE_COLORS;
  const st = faceStyle(s.expr);
  const W = FACE_W;
  const H = FACE_H;
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  if (opts.panel) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#1b2a31');
    g.addColorStop(1, '#0d1519');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(6, 6, W - 12, H - 12, 70);
    ctx.fill();
  }
  const line = opts.panel ? C.eye : C.dark;
  const ex = 124;
  const ey = 120 + s.gazeY * 14;
  const cx = W / 2 + s.gazeX * 18;
  const L = cx - ex;
  const R = cx + ex;
  const open = Math.min(1, Math.max(0, s.open));
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const glow = (on: boolean) => {
    ctx.shadowColor = C.eyeGlow;
    ctx.shadowBlur = on ? 22 : 0;
  };

  const stroke = (width: number, draw: () => void) => {
    glow(true);
    ctx.strokeStyle = C.eye;
    ctx.lineWidth = width;
    ctx.beginPath();
    draw();
    ctx.stroke();
    glow(false);
  };
  /** 감은 눈: 아래로 둥근 선 */
  const closed = (x: number) => stroke(18, () => ctx.arc(x, ey - 18, 40, Math.PI * 0.2, Math.PI * 0.8));
  const roundEye = (x: number, r: number, sy = 1) => {
    sy *= open;
    if (sy < 0.22) return closed(x);
    glow(true);
    const g = ctx.createRadialGradient(x, ey, r * 0.15, x, ey, r);
    g.addColorStop(0, C.eyeCore);
    g.addColorStop(0.55, C.eye);
    g.addColorStop(1, C.eyeEdge);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x, ey, r, r * sy, 0, 0, Math.PI * 2);
    ctx.fill();
    glow(false);
    // 반짝이 (흰 점 두 개)
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(x + r * 0.3, ey - r * 0.36 * sy, r * 0.24, r * 0.27 * Math.min(1, sy * 1.4), 0, 0, Math.PI * 2);
    ctx.fill();
    if (sy > 0.6) {
      ctx.beginPath();
      ctx.arc(x - r * 0.32, ey + r * 0.4 * sy, r * 0.11, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  const eye = (shape: EyeShape, x: number) => {
    switch (shape) {
      case 'big':
        return roundEye(x, 74);
      case 'small':
        return roundEye(x, 58);
      case 'droopy':
        return roundEye(x, 62, 0.8);
      case 'happy':
        return stroke(22, () => ctx.arc(x, ey + 22, 46, Math.PI * 1.1, Math.PI * 1.9));
      case 'chevronL':
      case 'chevronR': {
        const d = shape === 'chevronL' ? 1 : -1;
        return stroke(22, () => {
          ctx.moveTo(x - 34 * d, ey - 38);
          ctx.lineTo(x + 26 * d, ey);
          ctx.lineTo(x - 34 * d, ey + 38);
        });
      }
      default:
        return roundEye(x, 66);
    }
  };
  eye(st.eyes[0], L);
  eye(st.eyes[1], R);

  // 볼터치
  if (st.blush > 0) {
    ctx.globalAlpha = 0.25 + 0.5 * st.blush;
    ctx.fillStyle = C.blush;
    ctx.shadowColor = C.blush;
    ctx.shadowBlur = 20;
    for (const x of [L - 34, R + 34]) {
      ctx.beginPath();
      ctx.ellipse(x, ey + 86, 36, 15, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
  }

  // 입
  const my = ey + 100;
  const talk = Math.min(1, Math.max(0, s.talk));
  const teethShape = st.mouth === 'teeth' || st.mouth === 'teethSmile';
  if (talk > 0.06 && teethShape) {
    // 벌린 입: 짙은 입 안 + 위 이빨 줄
    const w = 104 + 12 * talk;
    const h = 22 + 46 * talk;
    const y = my - 18;
    ctx.beginPath();
    ctx.moveTo(cx - w / 2, y);
    ctx.lineTo(cx + w / 2, y);
    ctx.quadraticCurveTo(cx + w / 2, y + h, cx, y + h);
    ctx.quadraticCurveTo(cx - w / 2, y + h, cx - w / 2, y);
    ctx.closePath();
    ctx.fillStyle = C.dark;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = C.teeth;
    ctx.fillRect(cx - w / 2, y, w, 15);
    ctx.fillStyle = '#ff8a7a';
    ctx.beginPath();
    ctx.ellipse(cx, y + h, w * 0.3, h * 0.35, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = 5;
    ctx.strokeStyle = line;
    ctx.beginPath();
    ctx.moveTo(cx - w / 2, y);
    ctx.lineTo(cx + w / 2, y);
    ctx.quadraticCurveTo(cx + w / 2, y + h, cx, y + h);
    ctx.quadraticCurveTo(cx - w / 2, y + h, cx - w / 2, y);
    ctx.stroke();
  } else if (talk > 0.06) {
    // 다른 입 모양은 작은 동그라미로 말한다
    ctx.fillStyle = C.dark;
    ctx.beginPath();
    ctx.ellipse(cx, my, 14 + 10 * talk, 8 + 24 * talk, 0, 0, Math.PI * 2);
    ctx.fill();
    if (opts.panel) {
      ctx.strokeStyle = line;
      ctx.lineWidth = 6;
      ctx.stroke();
    }
  } else if (teethShape) {
    teeth(ctx, cx, my, st.mouth === 'teeth' ? 118 : 124, st.mouth === 'teeth' ? 38 : 34, st.mouth === 'teeth' ? 0 : 24);
  } else {
    ctx.strokeStyle = line;
    ctx.fillStyle = C.dark;
    ctx.lineWidth = 11;
    ctx.beginPath();
    switch (st.mouth) {
      case 'pout':
        ctx.moveTo(cx - 20, my + 6);
        ctx.quadraticCurveTo(cx, my - 12, cx + 20, my + 6);
        ctx.stroke();
        break;
      case 'o':
        ctx.ellipse(cx, my, 19, 24, 0, 0, Math.PI * 2);
        ctx.fill();
        if (opts.panel) ctx.stroke();
        break;
      case 'flat':
        ctx.moveTo(cx - 16, my);
        ctx.lineTo(cx + 12, my - 4);
        ctx.stroke();
        break;
      case 'frown':
        ctx.moveTo(cx - 18, my + 8);
        ctx.quadraticCurveTo(cx, my - 8, cx + 18, my + 8);
        ctx.stroke();
        break;
    }
  }

  if (st.dots) {
    ctx.fillStyle = opts.panel ? C.eye : '#e8eef0';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(W - 120 + i * 30, 48, 9, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (st.tear) {
    ctx.fillStyle = C.tear;
    ctx.beginPath();
    ctx.moveTo(R + 48, ey + 26);
    ctx.quadraticCurveTo(R + 66, ey + 58, R + 48, ey + 66);
    ctx.quadraticCurveTo(R + 30, ey + 58, R + 48, ey + 26);
    ctx.fill();
  }
  ctx.restore();
}

/** 시그니처 이빨 입을 작고 둥근 알약 모양으로. curve > 0 이면 아래가 둥글게 웃는 입 */
function teeth(ctx: CanvasRenderingContext2D, cx: number, y: number, w: number, h: number, curve: number) {
  const C = FACE_COLORS;
  ctx.beginPath();
  ctx.moveTo(cx - w / 2 + h / 2, y - h / 2);
  ctx.lineTo(cx + w / 2 - h / 2, y - h / 2);
  ctx.arc(cx + w / 2 - h / 2, y, h / 2, -Math.PI / 2, 0);
  ctx.quadraticCurveTo(cx + w / 2, y + h / 2 + curve, cx, y + h / 2 + curve);
  ctx.quadraticCurveTo(cx - w / 2, y + h / 2 + curve, cx - w / 2, y);
  ctx.arc(cx - w / 2 + h / 2, y, h / 2, Math.PI, Math.PI * 1.5);
  ctx.closePath();
  ctx.fillStyle = C.teeth;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = C.dark;
  ctx.stroke();
  ctx.save();
  ctx.clip();
  ctx.lineWidth = 4;
  ctx.strokeStyle = C.dark + '55';
  for (let i = 1; i < 4; i++) {
    const x = cx - w / 2 + (w * i) / 4;
    ctx.beginPath();
    ctx.moveTo(x, y - h);
    ctx.lineTo(x, y + h + curve);
    ctx.stroke();
  }
  ctx.restore();
}
