/**
 * 오리지널 채팅 이모티콘 (CHT-05)
 * 채팅에서 `:이름:` 으로 입력하면 이미지로 바뀐다. 모두 코드로 그린 SVG.
 * SVG 이미지 안에서는 웹폰트를 쓸 수 없으므로 글자도 path 로 그린다.
 */

/** 똑똑이 얼굴: 안테나 + 둥근 사각 머리 + 빨간 귀 + 빛나는 눈(눈은 표정마다 그린다) */
const FACE = (inner: string) => `
  <path d="M32 6 V14" stroke="#3a4148" stroke-width="3" stroke-linecap="round"/>
  <circle cx="32" cy="6" r="4" fill="#d9483b"/>
  <rect x="2" y="26" width="8" height="18" rx="3" fill="#d9483b"/>
  <rect x="54" y="26" width="8" height="18" rx="3" fill="#d9483b"/>
  <rect x="7" y="14" width="50" height="44" rx="10" fill="#3f6773"/>
  <rect x="7" y="14" width="50" height="8" rx="4" fill="#4f7f8c"/>
  ${inner}`;

const EYE = '#ffd9a0';
const GLOW = '#ff9b3d';
const INK = '#1d2238';
/** 이빨 모양 입 (닫힘) */
const TEETH = (y: number) =>
  `<rect x="20" y="${y}" width="24" height="9" rx="2" fill="${INK}"/><path d="M21 ${y + 4.5} H43 M26 ${y + 1} V${y + 8} M32 ${y + 1} V${y + 8} M38 ${y + 1} V${y + 8}" stroke="#f4efe2" stroke-width="2.4"/>`;
const ROUND_EYES = (r: number) =>
  `<circle cx="22" cy="34" r="${r + 2}" fill="${GLOW}" opacity=".45"/><circle cx="42" cy="34" r="${r + 2}" fill="${GLOW}" opacity=".45"/>
   <circle cx="22" cy="34" r="${r}" fill="${EYE}"/><circle cx="42" cy="34" r="${r}" fill="${EYE}"/>`;

const SVGS: Record<string, string> = {
  똑똑웃음: FACE(`
    <path d="M16 36 Q22 28 28 36 M36 36 Q42 28 48 36" fill="none" stroke="${EYE}" stroke-width="4" stroke-linecap="round"/>
    <path d="M20 44 Q32 56 44 44 Z" fill="${INK}"/><path d="M23 46 H41" stroke="#f4efe2" stroke-width="2.4"/>`),
  똑똑놀람: FACE(`
    ${ROUND_EYES(6)}
    <rect x="25" y="44" width="14" height="10" rx="4" fill="${INK}"/>
    <path d="M58 10 Q62 17 60 21 Q56 23 55 19 Q55 15 58 10Z" fill="#a8dcff"/>`),
  똑똑눈물: FACE(`
    <path d="M15 31 L28 29 M36 29 L49 31" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>
    ${ROUND_EYES(4)}
    <path d="M20 40 Q17 50 21 54 Q25 50 22 40Z M44 40 Q41 50 45 54 Q49 50 46 40Z" fill="#7cc8ff"/>
    <path d="M25 51 Q32 45 39 51" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>`),
  똑똑화남: FACE(`
    <path d="M14 26 L28 31 M50 26 L36 31" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/>
    ${ROUND_EYES(4)}
    ${TEETH(45)}
    <path d="M50 4 l4 4 m0 -4 l-4 4 M57 1 l3 3" stroke="#ff5d5d" stroke-width="3" stroke-linecap="round"/>`),
  하트: `
    <path d="M32 56 C10 41 4 28 11 18 C18 9 29 12 32 21 C35 12 46 9 53 18 C60 28 54 41 32 56Z" fill="#ff5c8a"/>
    <ellipse cx="20" cy="22" rx="5" ry="3" fill="#fff" opacity=".55" transform="rotate(-35 20 22)"/>`,
  웨이퍼: `
    <circle cx="32" cy="32" r="27" fill="#b9c3d6"/>
    <circle cx="32" cy="32" r="24" fill="#7d8db3"/>
    <path d="M29 5 H35 V8 H29Z" fill="#2a3350"/>
    <g fill="#9fd8ff" opacity=".85">
      <rect x="16" y="16" width="9" height="9" rx="1"/><rect x="27.5" y="16" width="9" height="9" rx="1"/><rect x="39" y="16" width="9" height="9" rx="1"/>
      <rect x="16" y="27.5" width="9" height="9" rx="1"/><rect x="27.5" y="27.5" width="9" height="9" rx="1"/><rect x="39" y="27.5" width="9" height="9" rx="1"/>
      <rect x="16" y="39" width="9" height="9" rx="1"/><rect x="27.5" y="39" width="9" height="9" rx="1"/><rect x="39" y="39" width="9" height="9" rx="1"/>
    </g>
    <path d="M14 20 Q22 10 34 9" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".6"/>`,
  ㅋㅋ: `
    <rect x="4" y="12" width="56" height="40" rx="12" fill="#ffd84d"/>
    <path d="M18 52 L14 60 L26 52Z" fill="#ffd84d"/>
    <path d="M13 22 H28 V43 M15 32.5 H28 M36 22 H51 V43 M38 32.5 H51" fill="none" stroke="#3b2a00" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`,
  박수: `
    <circle cx="32" cy="32" r="26" fill="#33e0a8"/>
    <path d="M20 40 L28 22 Q31 18 33 22 L31 30 L40 20 Q43 17 45 20 L38 32 L44 28 Q47 27 47 30 L38 44 Q32 50 24 46Z" fill="#fff"/>
    <path d="M14 18 l-4 -4 M18 12 l-1 -5 M50 46 l5 3" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`,
};

export const EMOTE_NAMES = Object.keys(SVGS);

const cache = new Map<string, string>();
export function emoteUrl(name: string): string | undefined {
  const svg = SVGS[name];
  if (!svg) return undefined;
  let url = cache.get(name);
  if (!url) {
    url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${svg}</svg>`,
    )}`;
    cache.set(name, url);
  }
  return url;
}

export type Segment = { type: 'text'; text: string } | { type: 'emote'; name: string };

/** 채팅 문자열을 텍스트/이모티콘 조각으로 나눈다. 모르는 :코드: 는 텍스트 그대로. */
export function splitEmotes(text: string): Segment[] {
  const out: Segment[] = [];
  const re = /:([^\s:]{1,12}):/g;
  let last = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (!(m[1] in SVGS)) {
      re.lastIndex = m.index + 1; // ':a:하트:' 처럼 겹치는 경우를 위해 한 글자만 전진
      continue;
    }
    if (m.index > last) out.push({ type: 'text', text: text.slice(last, m.index) });
    out.push({ type: 'emote', name: m[1] });
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push({ type: 'text', text: text.slice(last) });
  return out;
}

/** 세그먼트를 DOM 으로. 텍스트는 textContent 로만 넣는다 (XSS 방지). */
export function renderSegments(target: HTMLElement, segs: Segment[]) {
  const onlyEmotes = segs.length > 0 && segs.every((s) => s.type === 'emote' || !s.text.trim());
  for (const s of segs) {
    if (s.type === 'text') target.append(document.createTextNode(s.text));
    else {
      const img = document.createElement('img');
      img.className = onlyEmotes ? 'emote big' : 'emote';
      img.src = emoteUrl(s.name)!;
      img.alt = `:${s.name}:`;
      img.title = s.name;
      img.draggable = false;
      target.append(img);
    }
  }
}
