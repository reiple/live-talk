import { describe, expect, it } from 'vitest';
import { ChatHub, cleanNick, cleanText, isRoomName } from '../src/chat.ts';

describe('ChatHub', () => {
  it('같은 방의 다른 시청자에게 채팅이 전달되고, 다른 방에는 가지 않는다', () => {
    const hub = new ChatHub(() => 1000);
    const a: string[] = [];
    const b: string[] = [];
    const other: string[] = [];
    hub.subscribe('demo', (m) => a.push(`${m.user}:${m.text}`));
    hub.subscribe('demo', (m) => b.push(`${m.user}:${m.text}`));
    hub.subscribe('pump', (m) => other.push(m.text));
    const m = hub.post('demo', { user: '시청자1234', text: '안녕하세요', nonce: 'abc' });
    expect(m).toMatchObject({ user: '시청자1234', text: '안녕하세요', nonce: 'abc', ts: 1000 });
    expect(a).toEqual(['시청자1234:안녕하세요']);
    expect(b).toEqual(['시청자1234:안녕하세요']);
    expect(other).toEqual([]);
  });

  it('새로 들어온 시청자는 최근 채팅(최대 50개)을 받는다', () => {
    const hub = new ChatHub();
    for (let i = 0; i < 60; i++) hub.post('demo', { user: 'u', text: `m${i}` });
    const h = hub.history('demo');
    expect(h).toHaveLength(50);
    expect(h[0].text).toBe('m10');
    expect(h.at(-1)!.text).toBe('m59');
  });

  it('구독 해제 후에는 받지 않고, 메시지 번호는 계속 증가한다', () => {
    const hub = new ChatHub(() => 5);
    const got: number[] = [];
    const off = hub.subscribe('demo', (m) => got.push(m.id))!;
    hub.post('demo', { user: 'u', text: '1' });
    off();
    hub.post('demo', { user: 'u', text: '2' });
    expect(got).toEqual([6]);
    expect(hub.history('demo').map((m) => m.id)).toEqual([6, 7]);
  });

  it('동시 접속 한도를 넘으면 구독을 거절한다', () => {
    const hub = new ChatHub(Date.now, 2);
    expect(hub.subscribe('a', () => {})).toBeTruthy();
    expect(hub.subscribe('b', () => {})).toBeTruthy();
    expect(hub.subscribe('a', () => {})).toBeNull();
  });

  it('닉네임이나 내용이 비면 올리지 않는다', () => {
    const hub = new ChatHub();
    expect(hub.post('demo', { user: '', text: 'hi' })).toBeNull();
    expect(hub.post('demo', { user: 'u', text: '   ' })).toBeNull();
    expect(hub.post('demo', { user: 'u', text: 3 })).toBeNull();
    expect(hub.post('demo', { user: 'u', text: 'ok', nonce: '<x>' })?.nonce).toBeUndefined();
  });
});

describe('입력 정리', () => {
  it('제어 문자·줄바꿈을 지우고 100자로 자른다', () => {
    expect(cleanText('a\nb\u0000c‮d')).toBe('a b c d');
    expect(cleanText('가'.repeat(150))).toHaveLength(100);
  });

  it('닉네임: 기호 제거, 방장/매니저/시스템 사칭 거절', () => {
    expect(cleanNick('시청자<b>12</b>')).toBe('시청자b12b');
    expect(cleanNick('방장')).toBe('');
    expect(cleanNick('진짜매니저')).toBe('');
    expect(cleanNick('System')).toBe('');
    expect(cleanNick('아주아주아주아주긴닉네임입니다')).toHaveLength(12);
  });

  it('방 이름은 스크립트 이름 형식만', () => {
    expect(isRoomName('demo')).toBe(true);
    expect(isRoomName('../etc')).toBe(false);
    expect(isRoomName('')).toBe(false);
  });
});
