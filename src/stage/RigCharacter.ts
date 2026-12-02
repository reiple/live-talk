import type { CharacterDef } from '../script/types';
import type { CharView } from './characters';
import { RIG_NEUTRAL, rigExpr, type RigParams } from './rigPose';
import { h, rand, reducedMotion } from '../util';

/**
 * 3D 리그 캐릭터 — Blender 로 만든 리그(glTF, reiple/robot-rig-1)를 three.js 로 그린다.
 * 뼈: hips / chest / neck / head / shoulder·upperarm·forearm_L·R / antenna / eye_L·R
 * 셰이프키: blink_L·R, eyeSmile, mouthOpen, smile, pucker, browUp, browDown
 *
 * three.js 는 이 캐릭터를 쓸 때만 따로 불러온다 (기본 번들에 포함되지 않음).
 */

type Three = typeof import('three');

/** 캔버스 크기 = .char 박스 (스테이지 px) */
const W = 645;
const H = 860;

const RATE: Record<keyof RigParams, number> = {
  yaw: 6,
  pitch: 6,
  roll: 6,
  eye: 30,
  gazeX: 14,
  gazeY: 14,
  brow: 10,
  mouth: 22,
  smile: 8,
  pucker: 10,
  eyeSmile: 10,
  point: 5,
  glow: 8,
};

/** 화면에 shownPx 폭으로 보일 때의 렌더링 배율 (캔버스 기본 폭 W 기준, 0.25~2) */
export function rigPixelRatio(shownPx: number, dpr: number) {
  return Math.round(Math.min(2, Math.max(0.25, (shownPx * dpr) / W)) * 100) / 100;
}

const damp = (a: number, b: number, rate: number, dt: number) => a + (b - a) * (1 - Math.exp(-rate * dt));
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const noise = (t: number, s: number) =>
  Math.sin(t * 0.71 + s) * 0.6 + Math.sin(t * 1.37 + s * 2.1) * 0.3 + Math.sin(t * 2.93 + s * 3.7) * 0.1;

export class RigCharacter implements CharView {
  el: HTMLElement;
  private canvas: HTMLCanvasElement;
  /** 3D 를 못 쓰면(WebGL 없음, 모델 로드 실패) 대신 보여줄 캐릭터 */
  private fallback?: CharView;
  private exprName = 'normal';
  private target: RigParams = rigExpr('normal');
  private p: RigParams = { ...RIG_NEUTRAL };
  private gaze: [number, number] = [0, 0];
  private talking = false;
  private driven = false;
  private level = 0;
  private blinkUntil = 0;
  private nextBlink = 0;
  private raf = 0;
  private dead = false;
  private dispose?: () => void;
  private frame?: (t: number, dt: number) => void;

  constructor(
    def: CharacterDef,
    private makeFallback: () => CharView,
  ) {
    this.el = h('div', 'char rig');
    this.canvas = h('canvas');
    this.canvas.width = W;
    this.canvas.height = H;
    this.el.append(this.canvas);
    this.init(def.model!).catch((err) => {
      console.warn('3D 캐릭터를 불러오지 못해 기본 캐릭터로 대신합니다:', err);
      this.useFallback();
    });
  }

  private useFallback() {
    if (this.dead || this.fallback) return;
    this.dispose?.();
    this.dispose = undefined;
    cancelAnimationFrame(this.raf);
    this.canvas.remove();
    const fb = this.makeFallback();
    this.fallback = fb;
    // 바깥 .char 박스는 그대로 두고 안쪽 그림만 바꾼다
    this.el.classList.remove('rig');
    this.el.append(...Array.from(fb.el.childNodes));
    fb.el = this.el;
    fb.setExpr(this.exprName);
    fb.setTalking(this.talking, this.driven);
    fb.lookAt?.(...this.gaze);
  }

  private async init(src: string) {
    const THREE: Three = await import('three');
    const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
    const { RoomEnvironment } = await import('three/examples/jsm/environments/RoomEnvironment.js');
    if (this.dead) return;

    const renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true });
    // 렌더링 해상도는 화면에 실제로 보이는 크기에 맞춘다 (스테이지가 축소되는 모바일에서 불필요한 연산을 줄임)
    let pixelRatio = 0;
    let nextFit = 0;
    const fitResolution = (t: number) => {
      if (t < nextFit) return;
      nextFit = t + 0.5;
      const shown = this.canvas.getBoundingClientRect().width;
      if (!(shown > 0)) return;
      const want = rigPixelRatio(shown, devicePixelRatio || 1);
      if (pixelRatio && Math.abs(want - pixelRatio) / pixelRatio < 0.15) return;
      pixelRatio = want;
      renderer.setPixelRatio(want);
      renderer.setSize(W, H, false);
    };
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(W, H, false);
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 0.95;

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.35;
    const key = new THREE.DirectionalLight('#fff1dc', 2.0);
    key.position.set(1.6, 2.6, 2.4);
    const rim = new THREE.DirectionalLight('#cfe0ff', 2.2);
    rim.position.set(-1.2, 2.2, -2.2);
    scene.add(key, rim, new THREE.HemisphereLight('#dbe6ff', '#2a2f3c', 0.5));

    // 상반신 구도 (머리~허리). .char 박스 아래쪽은 대사창에 가려진다
    const camera = new THREE.PerspectiveCamera(24, W / H, 0.05, 30);
    camera.position.set(0.08, 1.12, 3.0);
    camera.lookAt(0, 1.0, 0);

    const gltf = await new GLTFLoader().loadAsync(src);
    if (this.dead) {
      renderer.dispose();
      return;
    }
    const model = gltf.scene;
    scene.add(model);

    const bones: Record<string, import('three').Bone> = {};
    const morphMeshes: import('three').Mesh[] = [];
    const mats: Record<string, import('three').MeshStandardMaterial> = {};
    model.traverse((o) => {
      if ((o as import('three').Bone).isBone) bones[o.name] = o as import('three').Bone;
      const mesh = o as import('three').Mesh;
      if (mesh.isMesh) {
        mesh.frustumCulled = false;
        if (mesh.morphTargetDictionary) morphMeshes.push(mesh);
        const m = mesh.material as import('three').MeshStandardMaterial;
        if (m?.name) mats[m.name] = m;
      }
    });
    if (!bones.head) throw new Error('리그에 head 뼈가 없습니다');
    model.updateMatrixWorld(true);

    type Rest = {
      q: import('three').Quaternion;
      p: import('three').Vector3;
      parent: import('three').Quaternion;
      parentInv: import('three').Quaternion;
    };
    const rest: Record<string, Rest> = {};
    for (const [n, b] of Object.entries(bones)) {
      const parent = b.parent!.getWorldQuaternion(new THREE.Quaternion());
      rest[n] = { q: b.quaternion.clone(), p: b.position.clone(), parent, parentInv: parent.clone().invert() };
    }
    if (mats.EyeGlow) mats.EyeGlow.emissiveIntensity = 2.6;
    if (mats.EyeCore) mats.EyeCore.emissiveIntensity = 3.0;
    if (mats.Grille) mats.Grille.emissive.set('#d9ff7a');

    const _q = new THREE.Quaternion();
    const _q2 = new THREE.Quaternion();
    const _e = new THREE.Euler(0, 0, 0, 'YXZ');
    const _v = new THREE.Vector3();
    const _v2 = new THREE.Vector3();

    // 캐릭터 공간(정면 +Z, 위 +Y) 기준 회전을 뼈에 적용: local = P⁻¹·q·P·rest
    const poseBone = (name: string, x: number, y: number, z: number) => {
      const b = bones[name];
      const r = rest[name];
      if (!b) return;
      _q.setFromEuler(_e.set(x, y, z, 'YXZ'));
      b.quaternion.copy(r.parentInv).multiply(_q).multiply(r.parent).multiply(r.q);
    };
    const offsetBone = (name: string, x: number, y: number, z: number) => {
      const b = bones[name];
      const r = rest[name];
      if (!b) return;
      b.position.copy(r.p).add(_v.set(x, y, z).applyQuaternion(r.parentInv));
    };
    const setMorph = (name: string, v: number) => {
      for (const m of morphMeshes) {
        const i = m.morphTargetDictionary![name];
        if (i !== undefined) m.morphTargetInfluences![i] = v;
      }
    };

    // 스프링 본: 뼈 끝점을 감쇠 스프링으로 따라가게 해서 흔들림(2차 모션)을 만든다
    const spring = (name: string, k: number, c: number, len: number) => {
      const b = bones[name];
      if (!b) return null;
      const tip = new THREE.Vector3();
      const vel = new THREE.Vector3();
      let ready = false;
      return (dt: number) => {
        b.updateWorldMatrix(true, false);
        const root = b.getWorldPosition(new THREE.Vector3());
        const goal = b.localToWorld(_v2.set(0, len, 0)).clone();
        if (!ready) {
          tip.copy(goal);
          ready = true;
        }
        const acc = goal.clone().sub(tip).multiplyScalar(k).addScaledVector(vel, -c);
        vel.addScaledVector(acc, dt);
        tip.addScaledVector(vel, dt);
        tip.sub(root).setLength(len).add(root);
        const qw = _q.setFromUnitVectors(goal.sub(root).normalize(), tip.clone().sub(root).normalize());
        const world = b.getWorldQuaternion(_q2);
        const parentInv = b.parent!.getWorldQuaternion(new THREE.Quaternion()).invert();
        b.quaternion.copy(parentInv.multiply(qw.multiply(world)));
      };
    };
    const springs = [
      spring('antenna', 150, 7, 0.17),
      spring('upperarm_L', 70, 10, 0.2),
      spring('upperarm_R', 70, 10, 0.2),
    ].filter((s): s is (dt: number) => void => !!s);

    this.frame = (t, dt) => {
      const P = this.p;
      const calm = reducedMotion() ? 0 : 1;
      const breathe = Math.sin(t * 1.6) * calm;
      const yaw = P.yaw + noise(t * 0.5, 1) * 0.03 * calm;
      const pitch = P.pitch + noise(t * 0.5, 4) * 0.02 * calm;
      const roll = P.roll + noise(t * 0.4, 7) * 0.02 * calm;
      // 말할 때 살짝 끄덕임
      const nod = this.talking ? Math.sin(t * 7) * 0.018 * calm : 0;

      // 몸이 고개를 조금씩 따라감 (가슴 15% → 목 35% → 머리 50%)
      poseBone('hips', 0, yaw * 0.06, roll * 0.05 + noise(t * 0.3, 9) * 0.012 * calm);
      poseBone('chest', -0.012 * breathe + pitch * 0.1, yaw * 0.15, roll * 0.15);
      poseBone('neck', pitch * 0.35 + nod * 0.4, yaw * 0.35, roll * 0.35);
      poseBone('head', pitch * 0.5 + nod, yaw * 0.5, roll * 0.5);
      poseBone('shoulder_L', 0, 0, 0.012 * breathe);
      poseBone('shoulder_R', 0, 0, -0.012 * breathe);
      poseBone('upperarm_L', 0.02, 0, 0.06 + 0.01 * breathe);
      // point: 오른팔(화면 왼쪽)을 들어 앞쪽을 가리킨다
      const pt = P.point;
      poseBone('upperarm_R', 0.02 - 0.75 * pt, 0.3 * pt, -0.06 - 0.01 * breathe - 1.25 * pt);
      poseBone('forearm_L', -0.18, 0, 0.02);
      poseBone('forearm_R', -0.18 - 0.7 * pt, 0, -0.02 - 0.3 * pt);
      poseBone('antenna', 0, 0, 0);

      for (const s of ['L', 'R']) offsetBone('eye_' + s, P.gazeX * 0.016, -P.gazeY * 0.012, 0);

      setMorph('blink_L', 1 - clamp(P.eye, 0, 1));
      setMorph('blink_R', 1 - clamp(P.eye, 0, 1));
      setMorph('eyeSmile', clamp(P.eyeSmile, 0, 0.8));
      setMorph('mouthOpen', clamp(P.mouth, 0, 1));
      setMorph('smile', clamp(P.smile, 0, 1));
      setMorph('pucker', clamp(P.pucker * (1 - P.mouth * 0.6), 0, 1));
      setMorph('browUp', clamp(P.brow, 0, 1));
      setMorph('browDown', clamp(-P.brow, 0, 1));
      // 말하면 가슴 그릴이 빛난다
      if (mats.Grille) mats.Grille.emissiveIntensity = P.glow + P.mouth * 1.6 + 0.03 * Math.sin(t * 2.5);

      const sdt = Math.min(dt, 1 / 30);
      for (const s of springs) s(sdt);
      fitResolution(t);
      renderer.render(scene, camera);
    };

    this.dispose = () => {
      renderer.dispose();
      renderer.forceContextLoss();
      envTex.dispose();
      pmrem.dispose();
      model.traverse((o) => {
        const mesh = o as import('three').Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        const m = mesh.material as import('three').MeshStandardMaterial;
        m.map?.dispose();
        m.dispose();
      });
    };

    let last = performance.now();
    const loop = (now: number) => {
      if (this.dead) return;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      this.update(now / 1000, dt);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  /** 목표값(표정 + 시선 + 깜빡임 + 입) → 현재값을 부드럽게 따라가게 하고 그린다 */
  private update(t: number, dt: number) {
    const T = this.target;
    const [gx, gy] = this.gaze;

    // 자동 깜빡임 (가끔 두 번)
    if (t > this.nextBlink) {
      this.blinkUntil = t + 0.12;
      this.nextBlink = t + (Math.random() < 0.2 ? 0.28 : rand(2.2, 5.5));
    }
    const eye = t < this.blinkUntil ? 0 : T.eye;

    let mouth = T.mouth;
    if (this.talking) {
      const talk = this.driven
        ? clamp((this.level - 0.02) * 3, 0, 1)
        : 0.3 + 0.5 * Math.abs(Math.sin(t * 11)) * (0.6 + 0.4 * Math.sin(t * 3.1));
      mouth = Math.max(mouth, talk);
    }

    const goal: RigParams = {
      ...T,
      yaw: T.yaw + gx * 0.4,
      pitch: T.pitch + gy * 0.25,
      gazeX: clamp(T.gazeX + gx, -1, 1),
      gazeY: clamp(T.gazeY + gy, -1, 1),
      eye,
      mouth,
      brow: this.talking ? T.brow + 0.15 * Math.sin(t * 2) : T.brow,
    };
    for (const k in this.p) {
      const key = k as keyof RigParams;
      this.p[key] = damp(this.p[key], goal[key], RATE[key], dt);
    }
    this.frame?.(t, dt);
  }

  setExpr(name: string) {
    this.exprName = name;
    this.target = rigExpr(name);
    this.fallback?.setExpr(name);
  }

  lookAt(x: number, y: number) {
    this.gaze = [clamp(x, -1, 1), clamp(y, -1, 1)];
    this.fallback?.lookAt?.(x, y);
  }

  setTalking(on: boolean, driven = false) {
    this.talking = on;
    this.driven = on && driven;
    if (!on) this.level = 0;
    this.el.classList.toggle('talking', on);
    this.fallback?.setTalking(on, driven);
  }

  setMouthLevel(level: number) {
    this.level = level;
    this.fallback?.setMouthLevel?.(level);
  }

  destroy() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.fallback?.destroy();
    this.dispose?.();
    this.el.remove();
  }
}
