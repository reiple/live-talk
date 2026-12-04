import { store } from '../util';

/** 서버가 중계해 주는 실제 시청자 채팅 */
export interface RelayMessage {
  id: number;
  user: string;
  text: string;
  ts: number;
  nonce?: string;
}

const NICK_KEY = 'lt.nick';

/** 다른 시청자에게 보이는 내 닉네임 (처음 한 번 정해 저장) */
export function myNick(): string {
  const saved = store.get(NICK_KEY, { nick: '' }).nick;
  if (/^[\p{L}\p{N}_]{1,12}$/u.test(saved)) return saved;
  const nick = `시청자${Math.floor(1000 + Math.random() * 9000)}`;
  store.set(NICK_KEY, { nick });
  return nick;
}

export function isRelayMessage(v: unknown): v is RelayMessage {
  if (!v || typeof v !== 'object') return false;
  const m = v as Record<string, unknown>;
  return typeof m.id === 'number' && typeof m.user === 'string' && typeof m.text === 'string' && typeof m.ts === 'number';
}

/**
 * 같은 방송(script)을 보는 다른 시청자와 채팅을 주고받는다.
 * 서버가 없거나 연결이 끊겨도 방송은 그대로 진행되고, 내 채팅은 내 화면에만 보인다.
 */
export class LiveChat {
  private es: EventSource | null = null;
  private sent = new Set<string>();
  private seen = new Set<number>();
  readonly nick = myNick();

  constructor(
    private script: string,
    private onMessage: (m: RelayMessage) => void,
    private base = `${import.meta.env.BASE_URL}api/chat`,
  ) {}

  connect() {
    if (this.es || typeof EventSource !== 'function') return;
    const es = new EventSource(`${this.base}/stream?script=${encodeURIComponent(this.script)}`);
    this.es = es;
    es.addEventListener('snapshot', (e) => {
      const list = parse(e);
      if (Array.isArray(list)) list.filter(isRelayMessage).forEach((m) => this.receive(m));
    });
    es.addEventListener('msg', (e) => {
      const m = parse(e);
      if (isRelayMessage(m)) this.receive(m);
    });
  }

  close() {
    this.es?.close();
    this.es = null;
  }

  /** 내 채팅을 다른 시청자에게 보낸다 (내 화면에는 이미 표시했으므로 되돌아온 것은 무시) */
  send(text: string) {
    const nonce = Math.random().toString(36).slice(2, 12);
    this.sent.add(nonce);
    void fetch(this.base, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ script: this.script, user: this.nick, text, nonce }),
    }).catch(() => undefined);
  }

  private receive(m: RelayMessage) {
    // 다시 연결하면 최근 목록을 또 받으므로 이미 본 메시지는 건너뛴다
    if (this.seen.has(m.id)) return;
    this.seen.add(m.id);
    if (this.seen.size > 500) this.seen.delete(this.seen.values().next().value!);
    if (m.nonce && this.sent.delete(m.nonce)) return;
    this.onMessage(m);
  }
}

function parse(e: Event): unknown {
  try {
    return JSON.parse((e as MessageEvent<string>).data);
  } catch {
    return null;
  }
}
