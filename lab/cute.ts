/**
 * 귀여운 방향 실험실 — 같은 리그(robot.glb)로 룩을 비교한다. 색(시그니처)은 모두 그대로 둔다.
 *   current : 지금 방송에 쓰는 모습
 *   A       : 얼굴 메시 유지 + 최소 수정 (이빨·눈썹 숨김, 머리 키우기, 볼터치, 표정값 조정)
 *   B       : 얼굴 메시 대신 머리에 직접 그린 얼굴 (src/stage/drawnFace.ts, 방송에 쓰는 안)
 *   C       : B 와 같은 얼굴을 어두운 화면 패널 위에
 * 실행: npx vite → http://localhost:5173/lab/cute.html
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { rigExpr, type RigParams } from '../src/stage/rigPose';
import { FACE_H as FH, FACE_W as FW, drawFace } from '../src/stage/drawnFace';

const W = 645;
const H = 860;
const EXPRS = ['normal', 'smile', 'angry', 'surprised', 'thinking', 'point', 'sad'] as const;
type Expr = (typeof EXPRS)[number];
type Look = 'current' | 'A' | 'B' | 'C';

/** 귀여운 룩에서 쓰는 표정값: 노려보기 대신 볼 부풀림, 고개 갸웃을 크게 */
const CUTE_EXPRS: Record<Expr, Partial<RigParams>> = {
  normal: { smile: 0.6, roll: 0.05 },
  smile: { smile: 1, eyeSmile: 0.8, roll: 0.14, pitch: -0.06 },
  angry: { smile: 0, eye: 0.9, pucker: 0.9, roll: -0.1, pitch: 0.02, yaw: 0.12 },
  surprised: { smile: 0, eye: 1, mouth: 0.35, pucker: 0.6, pitch: -0.14 },
  thinking: { smile: 0.3, eye: 0.95, gazeX: -0.6, gazeY: -0.7, roll: -0.2, yaw: 0.12, pucker: 0.3 },
  point: { smile: 0.9, eyeSmile: 0.4, gazeX: 0.5, yaw: -0.18, roll: 0.08, point: 1 },
  sad: { smile: 0, eye: 0.8, gazeY: 0.5, pitch: 0.12, roll: 0.16 },
};

function params(look: Look, e: Expr): RigParams {
  if (look === 'current') return rigExpr(e);
  return { ...rigExpr('normal'), ...CUTE_EXPRS[e] };
}

// ------------------------------------------------------------------ 3D
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.setClearColor(0x000000, 0);
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 0.95;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;
const key = new THREE.DirectionalLight('#fff1dc', 2.0);
key.position.set(1.6, 2.6, 2.4);
const rim = new THREE.DirectionalLight('#cfe0ff', 2.2);
rim.position.set(-1.2, 2.2, -2.2);
scene.add(key, rim, new THREE.HemisphereLight('#dbe6ff', '#2a2f3c', 0.5));
const camera = new THREE.PerspectiveCamera(24, W / H, 0.05, 30);

const gltf = await new GLTFLoader().loadAsync('/models/robot.glb');
const model = gltf.scene;
scene.add(model);
const bones: Record<string, THREE.Bone> = {};
const morphMeshes: THREE.Mesh[] = [];
const mats: Record<string, THREE.MeshStandardMaterial> = {};
model.traverse((o) => {
  if ((o as THREE.Bone).isBone) bones[o.name] = o as THREE.Bone;
  const m = o as THREE.Mesh;
  if (m.isMesh) {
    m.frustumCulled = false;
    if (m.morphTargetDictionary) morphMeshes.push(m);
    const mat = m.material as THREE.MeshStandardMaterial;
    mats[mat.name] = mat;
  }
});
model.updateMatrixWorld(true);
const rest: Record<
  string,
  { q: THREE.Quaternion; s: THREE.Vector3; parent: THREE.Quaternion; parentInv: THREE.Quaternion }
> = {};
for (const [n, b] of Object.entries(bones)) {
  const parent = b.parent!.getWorldQuaternion(new THREE.Quaternion());
  rest[n] = { q: b.quaternion.clone(), s: b.scale.clone(), parent, parentInv: parent.clone().invert() };
}
const orig: Record<string, { color: THREE.Color; emissive: THREE.Color; ei: number }> = {};
for (const [n, m] of Object.entries(mats))
  orig[n] = { color: m.color.clone(), emissive: m.emissive.clone(), ei: m.emissiveIntensity };

// 머리 뼈에 붙이는 추가 메시 (머리 정면 z=0.2, 얼굴 중심 y≈1.27)
const head = bones.head;
const headQInv = head.getWorldQuaternion(new THREE.Quaternion()).invert();
const attach = (obj: THREE.Object3D, x: number, y: number, z: number) => {
  obj.position.copy(head.worldToLocal(new THREE.Vector3(x, y, z)));
  obj.quaternion.copy(headQInv);
  head.add(obj);
};

// A: 볼터치
const blushTex = (() => {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  const gr = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, '#ff6a52ff');
  gr.addColorStop(0.55, '#ff6a5288');
  gr.addColorStop(1, '#ff6a5200');
  x.fillStyle = gr;
  x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();
const blush = new THREE.Group();
for (const s of [-1, 1]) {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(0.11, 0.055),
    new THREE.MeshBasicMaterial({ map: blushTex, transparent: true, depthWrite: false }),
  );
  m.position.set(s * 0.165, 0, 0);
  blush.add(m);
}
attach(blush, 0, 1.215, 0.203);

// B: 화면 얼굴
const faceCanvas = document.createElement('canvas');
faceCanvas.width = FW;
faceCanvas.height = FH;
const faceCtx = faceCanvas.getContext('2d')!;
const faceTex = new THREE.CanvasTexture(faceCanvas);
faceTex.colorSpace = THREE.SRGBColorSpace;
faceTex.anisotropy = 4;
const screen = new THREE.Mesh(
  new THREE.PlaneGeometry(0.44, 0.44 * (FH / FW)),
  new THREE.MeshBasicMaterial({ map: faceTex, transparent: true, toneMapped: false }),
);
attach(screen, 0, 1.275, 0.202);

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const poseBone = (name: string, x: number, y: number, z: number) => {
  const b = bones[name];
  const r = rest[name];
  if (!b) return;
  _q.setFromEuler(_e.set(x, y, z, 'YXZ'));
  b.quaternion.copy(r.parentInv).multiply(_q).multiply(r.parent).multiply(r.q);
};
const setMorph = (name: string, v: number) => {
  for (const m of morphMeshes) {
    const i = m.morphTargetDictionary![name];
    if (i !== undefined) m.morphTargetInfluences![i] = v;
  }
};

function applyLook(look: Look) {
  for (const [n, m] of Object.entries(mats)) {
    m.color.copy(orig[n].color);
    m.emissive.copy(orig[n].emissive);
    m.emissiveIntensity = orig[n].ei;
    m.visible = true;
  }
  blush.visible = look === 'A';
  screen.visible = look === 'B' || look === 'C';
  const headScale = look === 'current' ? 1 : 1.14;
  bones.head.scale.copy(rest.head.s).multiplyScalar(headScale);
  if (mats.EyeGlow) mats.EyeGlow.emissiveIntensity = 2.6;
  if (mats.EyeCore) mats.EyeCore.emissiveIntensity = 3.0;
  if (mats.Grille) mats.Grille.emissive.set('#d9ff7a');
  if (look === 'current') return;

  // 색은 그대로 둔다 (시그니처). 얼굴 요소만 바꾼다
  if (look === 'A') {
    mats.Teeth.visible = false;
    mats.Brow.visible = false;
  } else {
    for (const n of ['EyeGlow', 'EyeCore', 'Brow', 'MouthDark', 'Teeth']) mats[n].visible = false;
  }
}

function pose(look: Look, e: Expr) {
  const P = params(look, e);
  poseBone('hips', 0, P.yaw * 0.06, P.roll * 0.05);
  poseBone('chest', P.pitch * 0.1, P.yaw * 0.15, P.roll * 0.15);
  poseBone('neck', P.pitch * 0.35, P.yaw * 0.35, P.roll * 0.35);
  poseBone('head', P.pitch * 0.5, P.yaw * 0.5, P.roll * 0.5);
  const pt = P.point;
  poseBone('upperarm_L', 0.02, 0, 0.06);
  poseBone('upperarm_R', 0.02 - 0.75 * pt, 0.3 * pt, -0.06 - 1.25 * pt);
  poseBone('forearm_L', -0.18, 0, 0.02);
  poseBone('forearm_R', -0.18 - 0.7 * pt, 0, -0.02 - 0.3 * pt);
  for (const s of ['L', 'R']) {
    const b = bones['eye_' + s];
    b.position.set(0, 0, 0);
  }
  setMorph('blink_L', 1 - P.eye);
  setMorph('blink_R', 1 - P.eye);
  setMorph('eyeSmile', Math.min(P.eyeSmile, 0.8));
  setMorph('mouthOpen', P.mouth);
  setMorph('smile', P.smile);
  setMorph('pucker', P.pucker);
  setMorph('browUp', Math.max(0, P.brow));
  setMorph('browDown', Math.max(0, -P.brow));
  if (mats.Grille) mats.Grille.emissiveIntensity = P.glow;
  if (look === 'B' || look === 'C') {
    drawFace(faceCtx, { expr: e, gazeX: P.gazeX, gazeY: P.gazeY, open: P.eye, talk: 0 }, { panel: look === 'C' });
    faceTex.needsUpdate = true;
  }
  // 귀여운 룩은 카메라를 조금 가까이 (머리 비중↑)
  if (look === 'current') {
    camera.position.set(0.08, 1.12, 3.0);
    camera.lookAt(0, 1.0, 0);
  } else {
    camera.position.set(0.06, 1.25, 2.8);
    camera.lookAt(0, 1.15, 0);
  }
}

// 눈 뼈 원래 위치 저장 후 pose 에서 복원
const eyeRest = { L: bones.eye_L.position.clone(), R: bones.eye_R.position.clone() };
const LOOK_NAMES: Record<Look, string> = {
  current: 'Current',
  A: 'A: mesh face, no teeth/brows + blush, bigger head',
  B: 'B: drawn face on the head (yellow eyes, small rounded teeth)',
  C: 'C: drawn face on a dark screen panel',
};
const looks = (new URLSearchParams(location.search).get('looks') ?? 'current,A,B,C').split(',') as Look[];
const grid = document.getElementById('grid')!;
const CW = 258;
const CH = 300;
for (const look of looks) {
  const row = document.createElement('div');
  row.className = 'row';
  row.innerHTML = `<h2>${LOOK_NAMES[look]}</h2>`;
  const cells = document.createElement('div');
  cells.className = 'cells';
  row.append(cells);
  grid.append(row);
  applyLook(look);
  for (const e of EXPRS) {
    pose(look, e);
    bones.eye_L.position.copy(eyeRest.L);
    bones.eye_R.position.copy(eyeRest.R);
    const P = params(look, e);
    bones.eye_L.position.x += P.gazeX * 0.016;
    bones.eye_R.position.x += P.gazeX * 0.016;
    renderer.render(scene, camera);
    const c = document.createElement('canvas');
    c.width = CW * 2;
    c.height = CH * 2;
    const x = c.getContext('2d')!;
    // 상반신 위쪽만 잘라서 (머리~가슴)
    x.drawImage(renderer.domElement, 0, 0, W, W * (CH / CW), 0, 0, CW * 2, CH * 2);
    const fig = document.createElement('figure');
    fig.append(c);
    const cap = document.createElement('figcaption');
    cap.textContent = e;
    fig.append(cap);
    cells.append(fig);
  }
}
(window as unknown as { done: boolean }).done = true;
