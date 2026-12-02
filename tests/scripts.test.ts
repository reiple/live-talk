import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Command, ScriptFile } from '../src/script/types';
import { EXPRESSION_NAMES } from '../src/stage/characters';
import { BG_PRESETS } from '../src/stage/Stage';
import { EMOTE_NAMES } from '../src/chat/emotes';

const DIR = join(__dirname, '../public/scripts');
const files = readdirSync(DIR).filter((f) => f.endsWith('.json'));
const cfg = JSON.parse(readFileSync(join(__dirname, '../public/broadcasts.json'), 'utf8')) as { selectable: boolean; broadcasts: string[] };
const list = cfg.broadcasts;

describe('방송 목록 (public/broadcasts.json)', () => {
  it('목록의 방송은 모두 스크립트 파일이 있고, 스크립트도 모두 목록에 있다', () => {
    expect([...list].sort()).toEqual(files.map((f) => f.replace(/\.json$/, '')).sort());
    expect(list[0]).toBe('demo');
  });

  it('방송 선택 기능은 기본으로 꺼져 있다', () => {
    expect(cfg.selectable).toBe(false);
  });
});

describe.each(files)('시나리오 %s', (file) => {
  const s: ScriptFile = JSON.parse(readFileSync(join(DIR, file), 'utf8'));
  const labels = new Set(s.script.filter((c) => c.cmd === 'label').map((c) => (c as { name: string }).name));

  it('meta / characters / ai 가 있다', () => {
    expect(s.meta.title).toBeTruthy();
    expect(s.meta.channel).toBeTruthy();
    expect(Object.keys(s.characters).length).toBeGreaterThan(0);
    if (s.ai) expect(s.ai.persona.length).toBeGreaterThan(20);
  });

  it('jump / call / 투표 / 트리거가 가리키는 label 이 모두 있다', () => {
    const targets: string[] = [];
    for (const c of s.script) {
      if (c.cmd === 'jump' || c.cmd === 'call') targets.push(c.to);
      if (c.cmd === 'vote') c.options.forEach((o) => o.jump && targets.push(o.jump));
    }
    (s.triggers ?? []).forEach((t) => targets.push(t.call));
    for (const t of targets) expect(labels.has(t), t).toBe(true);
  });

  it('트리거로 부르는 블록은 return 으로 끝난다', () => {
    for (const t of s.triggers ?? []) {
      const start = s.script.findIndex((c) => c.cmd === 'label' && c.name === t.call);
      const rest = s.script.slice(start + 1);
      const end = rest.findIndex((c) => c.cmd === 'return' || c.cmd === 'label' || c.cmd === 'end');
      expect(rest[end]?.cmd, t.call).toBe('return');
    }
  });

  it('캐릭터, 표정, 배경, 이모티콘 이름이 올바르다', () => {
    const exprs = new Set(EXPRESSION_NAMES);
    const emote = /:([^:\s]+):/g;
    const check = (c: Command) => {
      if ('who' in c && c.who) expect(s.characters[c.who], `${c.cmd} ${c.who}`).toBeDefined();
      if ('expr' in c && c.expr) expect(exprs.has(c.expr), c.expr).toBe(true);
      if (c.cmd === 'bg' && !c.src.includes('/')) expect(BG_PRESETS[c.src], c.src).toBeDefined();
      if (c.cmd === 'say') for (const r of c.reactions ?? []) for (const m of r.matchAll(emote)) expect(EMOTE_NAMES, m[1]).toContain(m[1]);
    };
    s.script.forEach(check);
    s.ai?.examples?.forEach((e) => e.expr && expect(exprs.has(e.expr), e.expr).toBe(true));
  });

  it('end 로 끝나는 본편이 있다', () => {
    expect(s.script.some((c) => c.cmd === 'end')).toBe(true);
  });
});
