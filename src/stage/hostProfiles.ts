import type { CharacterDef } from '../script/types';

/** 진행자 외형만 변경한다. 스크립트의 인물·목소리·AI 페르소나는 그대로 사용한다. */
export const HOST_PROFILES = [
  { id: 'original', label: '기본 로봇', preview: '/models/robot.glb' },
  { id: 'mod1', label: '모드 1 · 2D 리그', preview: '/rigs/mod1/assets/expr-smile.webp' },
  { id: 'mod2', label: '모드 2 · 2D 리그', preview: '/rigs/mod2/assets/expr-smile.webp' },
  { id: 'mod3', label: '모드 3 · 2D 리그', preview: '/rigs/mod3/assets/expr-smile.webp' },
  { id: 'illustration', label: '내장 2D', preview: '' },
] as const;

export type HostProfileId = (typeof HOST_PROFILES)[number]['id'];

export function hostProfileId(value: string | null): HostProfileId {
  return HOST_PROFILES.find((p) => p.id === value)?.id ?? 'original';
}

export function hostAppearance(host: CharacterDef, profile: string | null): CharacterDef {
  switch (hostProfileId(profile)) {
    case 'mod1':
      return { ...host, model: undefined, sprites: undefined, rig2: '/rigs/mod1/index.html?embed=1' };
    case 'mod2':
      return { ...host, model: undefined, sprites: undefined, rig2: '/rigs/mod1/index.html?embed=1&rig=mod2' };
    case 'mod3':
      return { ...host, model: undefined, sprites: undefined, rig2: '/rigs/mod1/index.html?embed=1&rig=mod3' };
    case 'illustration':
      return { ...host, model: undefined, sprites: undefined, rig2: undefined };
    default:
      return host;
  }
}
