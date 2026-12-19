import { describe, expect, it } from 'vitest';
import { HOST_PROFILES, hostProfileId, hostAppearance } from '../src/stage/hostProfiles';
import type { CharacterDef } from '../src/script/types';

const host: CharacterDef = { name: '똑똑이', model: '/models/robot.glb', face: 'drawn', voice: 'blip_mid' };

describe('방송 진행자 외형', () => {
  it('기본값 및 잘못된 선택은 원래 방송 캐릭터를 그대로 사용한다', () => {
    expect(hostProfileId('unknown')).toBe('original');
    expect(hostProfileId('mod1')).toBe('mod1');
    expect(hostAppearance(host, 'original')).toBe(host);
    expect(hostAppearance(host, 'invalid')).toBe(host);
  });

  it('mod1은 기존 진행자 이름과 음성을 유지하고 2D 리그를 사용한다', () => {
    const selected = hostAppearance(host, 'mod1');
    expect(selected.name).toBe('똑똑이');
    expect(selected.voice).toBe('blip_mid');
    expect(selected.model).toBeUndefined();
    expect(selected.sprites).toBeUndefined();
    expect(selected.rig2).toBe('/rigs/mod1/index.html?embed=1');
    expect(host.model).toBe('/models/robot.glb');
  });

  it('mod2는 이름과 음성을 유지하면서 자체 일러스트 리그를 사용한다', () => {
    const selected = hostAppearance(host, 'mod2');
    expect(hostProfileId('mod2')).toBe('mod2');
    expect(selected.name).toBe(host.name);
    expect(selected.voice).toBe(host.voice);
    expect(selected.model).toBeUndefined();
    expect(selected.sprites).toBeUndefined();
    expect(selected.rig2).toBe('/rigs/mod1/index.html?embed=1&rig=mod2');
    expect(HOST_PROFILES.map((p) => p.id)).toEqual(['original', 'mod1', 'mod2', 'mod3', 'illustration']);
  });

  it('mod3은 이름과 음성을 유지하면서 자체 일러스트 리그를 사용한다', () => {
    const selected = hostAppearance(host, 'mod3');
    expect(hostProfileId('mod3')).toBe('mod3');
    expect(selected.name).toBe(host.name);
    expect(selected.voice).toBe(host.voice);
    expect(selected.model).toBeUndefined();
    expect(selected.sprites).toBeUndefined();
    expect(selected.rig2).toBe('/rigs/mod1/index.html?embed=1&rig=mod3');
  });

  it('내장 2D 캐릭터는 방송 진행자 설정을 유지하면서 모델을 제거한다', () => {
    const selected = hostAppearance(host, 'illustration');
    expect(selected.model).toBeUndefined();
    expect(selected.sprites).toBeUndefined();
    expect(selected.rig2).toBeUndefined();
    expect(selected.name).toBe(host.name);
  });
});
