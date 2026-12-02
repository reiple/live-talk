import { emoteUrl } from './chat/emotes';
import type { ScriptFile } from './script/types';
import { BG_PRESETS } from './stage/Stage';
import { $, fmtNum, h, nameColor } from './util';

/**
 * 방송(시나리오) 목록과 선택 화면.
 * 설정은 public/broadcasts.json:
 *  - broadcasts: 방송(시나리오) id 목록. 제목·태그 등은 각 스크립트의 meta 에서 읽는다
 *  - selectable: true 면 홈에서 방송을 골라 볼 수 있다. false(기본)면 선택 화면 없이
 *    접속할 때마다 목록 중 하나를 골라 라이브로 바로 보여 준다
 */

export interface BroadcastConfig {
  selectable: boolean;
  broadcasts: string[];
}

export interface Broadcast {
  id: string;
  meta: ScriptFile['meta'];
  /** 썸네일 배경: 스크립트의 첫 bg 명령 */
  bg: string;
  viewers: number;
}

const BASE = import.meta.env.BASE_URL;

export const broadcastUrl = (id: string) => `${location.pathname}?script=${encodeURIComponent(id)}`;

/** 방송마다 고정된 가짜 시청자 수 (새로고침해도 크게 바뀌지 않게) */
function fakeViewers(id: string) {
  let x = 7;
  for (const c of id) x = (x * 31 + c.charCodeAt(0)) >>> 0;
  return 400 + (x % 2000);
}

export async function loadBroadcastConfig(): Promise<BroadcastConfig> {
  const r = await fetch(`${BASE}broadcasts.json`).catch(() => null);
  const raw = r?.ok ? ((await r.json().catch(() => null)) as Partial<BroadcastConfig> | null) : null;
  const ids = (Array.isArray(raw?.broadcasts) ? raw.broadcasts : [])
    .map((id) => String(id).replace(/[^\w-]/g, ''))
    .filter(Boolean);
  return { selectable: raw?.selectable === true, broadcasts: ids.length ? ids : ['demo'] };
}

/** 라이브(선택 화면 없음)에서 틀 방송: 목록 중 하나를 무작위로 */
export function pickLive(ids: string[], random = Math.random) {
  return ids[Math.floor(random() * ids.length)] ?? 'demo';
}

export async function loadBroadcasts(broadcasts: string[]): Promise<Broadcast[]> {
  const all = await Promise.all(
    broadcasts.map(async (id): Promise<Broadcast | null> => {
      const res = await fetch(`${BASE}scripts/${encodeURIComponent(id)}.json`).catch(() => null);
      if (!res?.ok) return null;
      const s = (await res.json().catch(() => null)) as ScriptFile | null;
      if (!s?.meta) return null;
      const bg = s.script.find((c) => c.cmd === 'bg');
      return { id, meta: s.meta, bg: bg?.cmd === 'bg' ? bg.src : 'studio', viewers: fakeViewers(id) };
    }),
  );
  return all.filter((b): b is Broadcast => !!b);
}

function thumbBackground(bg: string) {
  return BG_PRESETS[bg] ?? `center / cover no-repeat url("${encodeURI(bg)}")`;
}

/** 홈: 방송 선택 화면 */
export function renderHome(root: HTMLElement, list: Broadcast[]) {
  root.replaceChildren();
  const head = h('div', 'home-head');
  head.append(h('h1', '', '지금 라이브 중'), h('p', '', '보고 싶은 방송을 골라 주세요. 채팅으로 질문하면 캐릭터가 직접 대답해요.'));
  root.append(head);

  if (!list.length) {
    root.append(h('p', 'home-empty', '진행 중인 방송이 없습니다.'));
    return;
  }
  const grid = h('div', 'bc-grid');
  const face = emoteUrl('똑똑웃음');
  for (const b of list) {
    const card = h('a', 'bc-card');
    card.href = broadcastUrl(b.id);
    card.dataset.id = b.id;

    const thumb = h('div', 'bc-thumb');
    thumb.style.background = thumbBackground(b.bg);
    if (face) {
      const img = h('img', 'bc-face');
      img.src = face;
      img.alt = '';
      thumb.append(img);
    }
    thumb.append(h('span', 'live-badge', 'LIVE'), h('span', 'bc-viewers', `${fmtNum(b.viewers)}명`));

    const body = h('div', 'bc-body');
    const av = h('span', 'avatar', b.meta.channel.slice(0, 1));
    av.style.background = nameColor(b.meta.channel);
    const meta = h('div', 'bc-meta');
    const title = h('b', 'bc-title', b.meta.title);
    title.title = b.meta.title;
    meta.append(title, h('span', 'bc-ch', [b.meta.channel, b.meta.category].filter(Boolean).join(' · ')));
    const tags = h('div', 'tags');
    (b.meta.tags ?? []).slice(0, 4).forEach((t) => tags.append(h('span', 'tag', t)));
    meta.append(tags);
    body.append(av, meta);

    card.append(thumb, body);
    grid.append(card);
  }
  root.append(grid);
}

/** 사이드바: 방송 목록 (current 는 지금 보고 있는 방송) */
export function renderBroadcastNav(list: Broadcast[], current?: string) {
  const ul = $('#bc-list');
  ul.replaceChildren();
  for (const b of list) {
    const li = h('li', b.id === current ? 'live current' : 'live');
    const a = h('a', 'sb-link');
    a.href = broadcastUrl(b.id);
    if (b.id === current) a.setAttribute('aria-current', 'page');
    const av = h('span', 'avatar', b.meta.channel.slice(0, 1));
    av.style.background = nameColor(b.meta.channel);
    const meta = h('div', 'sb-meta');
    const title = h('b', '', b.meta.title.replace(/^【[^】]*】\s*/, ''));
    title.title = b.meta.title;
    meta.append(title, h('small', '', b.meta.channel));
    a.append(av, meta, h('span', 'sb-v', fmtNum(b.viewers)));
    li.append(a);
    ul.append(li);
  }
}
