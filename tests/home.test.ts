import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadBroadcastConfig, pickLive } from '../src/home';

const serve = (body: unknown, ok = true) =>
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok, json: async () => body }) as Response));

afterEach(() => vi.unstubAllGlobals());

describe('방송 설정 (broadcasts.json)', () => {
  it('selectable 은 true 일 때만 켜진다 (기본 꺼짐)', async () => {
    serve({ broadcasts: ['a', 'b'] });
    expect(await loadBroadcastConfig()).toEqual({ selectable: false, broadcasts: ['a', 'b'] });
    serve({ selectable: 'yes', broadcasts: ['a'] });
    expect((await loadBroadcastConfig()).selectable).toBe(false);
    serve({ selectable: true, broadcasts: ['a'] });
    expect((await loadBroadcastConfig()).selectable).toBe(true);
  });

  it('파일이 없거나 목록이 비면 demo 하나로 동작한다', async () => {
    serve(null, false);
    expect(await loadBroadcastConfig()).toEqual({ selectable: false, broadcasts: ['demo'] });
    serve({ broadcasts: [] });
    expect((await loadBroadcastConfig()).broadcasts).toEqual(['demo']);
  });

  it('id 에서 경로 문자를 걸러낸다', async () => {
    serve({ broadcasts: ['../etc', 'pump'] });
    expect((await loadBroadcastConfig()).broadcasts).toEqual(['etc', 'pump']);
  });
});

describe('라이브 무작위 재생', () => {
  it('목록 중 하나를 고른다', () => {
    const ids = ['demo', 'vacuum', 'pump', 'safety'];
    expect(pickLive(ids, () => 0)).toBe('demo');
    expect(pickLive(ids, () => 0.99)).toBe('safety');
    expect(pickLive(ids, () => 0.5)).toBe('pump');
    expect(pickLive([], () => 0.5)).toBe('demo');
  });
});
