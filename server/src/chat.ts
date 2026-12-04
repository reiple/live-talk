/**
 * 시청자 채팅 중계 (방송별 방).
 *
 * 방송 화면은 브라우저마다 따로 재생되지만, 실제 시청자가 입력한 채팅은
 * 같은 방송(script)을 보는 다른 시청자에게도 보이도록 서버가 나눠 준다.
 * 연결은 SSE(GET /api/chat/stream), 입력은 POST /api/chat.
 */

export interface RelayMessage {
  id: number;
  user: string;
  text: string;
  ts: number;
  /** 보낸 브라우저가 붙인 일회용 값. 자기 메시지가 되돌아올 때 중복 표시를 막는다 */
  nonce?: string;
}

type Listener = (m: RelayMessage) => void;

export const MAX_TEXT = 100;
export const MAX_NICK = 12;
const HISTORY = 50;

/** 제어 문자, 폭 없는 문자, 글자 방향을 뒤집는 문자 */
function isInvisible(c: number) {
  return c < 0x20 || (c >= 0x7f && c <= 0x9f) || (c >= 0x200b && c <= 0x200f) || (c >= 0x2028 && c <= 0x202e) || (c >= 0x2066 && c <= 0x2069);
}

/** 제어 문자 제거, 공백 정리, 길이 제한. 비면 '' */
export function cleanText(v: unknown, max = MAX_TEXT): string {
  if (typeof v !== 'string') return '';
  return [...[...v].map((ch) => (isInvisible(ch.codePointAt(0)!) ? ' ' : ch)).join('').replace(/\s+/g, ' ').trim()]
    .slice(0, max)
    .join('')
    .trim();
}

/** 닉네임: 한글/영문/숫자/_ 만. 방장·매니저·시스템처럼 보이는 이름이나 '(나)' 는 막는다 */
export function cleanNick(v: unknown): string {
  const n = cleanText(v, MAX_NICK).replace(/[^\p{L}\p{N}_]/gu, '');
  if (!n || /방장|매니저|운영|관리자|시스템|admin|system/i.test(n)) return '';
  return n;
}

export function isRoomName(v: unknown): v is string {
  return typeof v === 'string' && /^[\w-]{1,40}$/.test(v);
}

export class ChatHub {
  private rooms = new Map<string, { history: RelayMessage[]; listeners: Set<Listener> }>();
  /** 서버가 다시 시작해도 메시지 번호가 겹치지 않도록 시작 시각부터 센다 */
  private seq: number;
  private now: () => number;
  readonly maxListeners: number;

  constructor(now: () => number = Date.now, maxListeners = 1000) {
    this.now = now;
    this.maxListeners = maxListeners;
    this.seq = now();
  }

  private room(name: string) {
    let r = this.rooms.get(name);
    if (!r) this.rooms.set(name, (r = { history: [], listeners: new Set() }));
    return r;
  }

  get listenerCount() {
    let n = 0;
    for (const r of this.rooms.values()) n += r.listeners.size;
    return n;
  }

  /** 최근 메시지 (새로 들어온 시청자에게 먼저 보여 줌) */
  history(name: string): RelayMessage[] {
    return [...(this.rooms.get(name)?.history ?? [])];
  }

  /** 구독. 해제 함수를 돌려준다. 동시 접속이 너무 많으면 null */
  subscribe(name: string, f: Listener): (() => void) | null {
    if (this.listenerCount >= this.maxListeners) return null;
    const r = this.room(name);
    r.listeners.add(f);
    return () => {
      r.listeners.delete(f);
      if (!r.listeners.size && !r.history.length) this.rooms.delete(name);
    };
  }

  /** 메시지 올리기. 형식이 맞지 않으면 null */
  post(name: string, body: { user?: unknown; text?: unknown; nonce?: unknown }): RelayMessage | null {
    const user = cleanNick(body.user);
    const text = cleanText(body.text);
    if (!user || !text) return null;
    const nonce = typeof body.nonce === 'string' && /^[\w-]{1,40}$/.test(body.nonce) ? body.nonce : undefined;
    const m: RelayMessage = { id: ++this.seq, user, text, ts: this.now(), ...(nonce ? { nonce } : {}) };
    const r = this.room(name);
    r.history.push(m);
    if (r.history.length > HISTORY) r.history.splice(0, r.history.length - HISTORY);
    for (const f of r.listeners) {
      try {
        f(m);
      } catch {
        /* 끊긴 연결은 close 이벤트에서 정리된다 */
      }
    }
    return m;
  }
}
