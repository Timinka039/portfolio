import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/* =========================
   BASIC SETUP
   ========================= */
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.35;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const fogColor = new THREE.Color(0x090713);
scene.background = fogColor;
scene.fog = new THREE.FogExp2(fogColor, 0.035); // soft cinematic haze

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 120);
// Will be recalculated after model load (bounding box). Safe fallback:
const DEFAULT_CAM_POS = new THREE.Vector3(4.8, 3.4, 6.2);
const DEFAULT_TARGET = new THREE.Vector3(0, 0.85, 0);
camera.position.copy(DEFAULT_CAM_POS);

const controls = new OrbitControls(camera, canvas);
controls.target.copy(DEFAULT_TARGET);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 3.5;
controls.maxDistance = 14;
controls.maxPolarAngle = Math.PI * 0.49;
controls.minPolarAngle = Math.PI * 0.2;
controls.enablePan = false;

/* =========================
   LIGHTING (studio + neon) / ENVIRONMENT
   ========================= */
// Procedural environment for realistic plastic/metal reflections
try {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
  scene.environmentIntensity = 0.4;
  if (roomEnv && typeof roomEnv.dispose === 'function') roomEnv.dispose();
  pmrem.dispose();
} catch (e) {
  console.warn('RoomEnvironment init failed, fallback to direct lights only:', e);
  scene.environment = null;
}

// Soft fill (cool blue-violet)
const hemiLight = new THREE.HemisphereLight(0x9db7ff, 0x2a1f3a, 0.55);
hemiLight.position.set(0, 4, 0);
scene.add(hemiLight);

// Key light: main shaping light from above-side with soft shadows
const keyLight = new THREE.DirectionalLight(0xfff2df, 1.8);
keyLight.position.set(3.5, 6.5, 4.5);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.near = 0.5;
keyLight.shadow.camera.far = 20;
keyLight.shadow.camera.left = -6;
keyLight.shadow.camera.right = 6;
keyLight.shadow.camera.top = 6;
keyLight.shadow.camera.bottom = -6;
keyLight.shadow.bias = -0.0005;
keyLight.shadow.normalBias = 0.02;
scene.add(keyLight);
scene.add(keyLight.target);

// Subtle rim to separate dark shapes from background
const rimLight = new THREE.DirectionalLight(0x8b7dff, 0.6);
rimLight.position.set(-4, 4, -3);
scene.add(rimLight);

// Neon accent: turquoise near PC front panel (position refined after model load)
const pcNeon = new THREE.PointLight(0x06b6d4, 10, 5, 2);
pcNeon.position.set(1.2, 1.0, 1.2);
scene.add(pcNeon);

// Neon accent: purple from lamp/back side (position refined after model load)
const lampNeon = new THREE.PointLight(0x8b5cf6, 12, 6, 2);
lampNeon.position.set(-1.8, 2.0, -0.8);

scene.add(lampNeon);

// Fake volumetric "RTX-like" light rays (cheap, no postprocessing dependency)
const rayGroup = new THREE.Group();
scene.add(rayGroup);
function makeLightRay({ color, opacity=0.08, sx=1, sy=1, sz=1 }) {
  const geo = new THREE.ConeGeometry(0.55, 3.8, 48, 1, true);
  const mat = new THREE.MeshBasicMaterial({
    color, transparent: true, opacity,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(geo, mat);
  m.scale.set(sx, sy, sz);
  m.renderOrder = 2;
  rayGroup.add(m);
  return m;
}
const warmRay = makeLightRay({ color: 0xffd9a8, opacity: 0.05, sx: 1.5, sy: 1.4, sz: 1.5 });
const pcRay   = makeLightRay({ color: 0x63f2ff, opacity: 0.035, sx: 0.8, sy: 0.9, sz: 0.8 });
const lampRay = makeLightRay({ color: 0xa77bff, opacity: 0.045, sx: 1.0, sy: 1.2, sz: 1.0 });
warmRay.position.set(2.4, 3.2, 2.4); warmRay.rotation.set(Math.PI*0.98, 0.2, -0.35);
pcRay.position.set(-0.2, 1.7, 1.2);   pcRay.rotation.set(Math.PI*0.55, 0.0, 0.15);
lampRay.position.set(-1.6, 2.8, -0.4); lampRay.rotation.set(Math.PI*0.95, -0.2, 0.35);
// subtle dust/haze panel
const hazeGeo = new THREE.PlaneGeometry(12, 7);
const hazeMat = new THREE.MeshBasicMaterial({ color: 0x8b6cff, transparent: true, opacity: 0.016, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
const haze = new THREE.Mesh(hazeGeo, hazeMat);
haze.position.set(0, 2.3, -1.5);
rayGroup.add(haze);


// Screen glow (kept as separate accent; intensity animated in render loop)
const screenGlow = new THREE.PointLight(0x7a8cff, 2.0, 3.5, 2);
screenGlow.position.set(0, 1.25, 0.2);
scene.add(screenGlow);
let screenGlowBase = 2.0;

const floorGeo = new THREE.CircleGeometry(8, 64);
const floorMat = new THREE.MeshStandardMaterial({ color: 0x171724, roughness: 0.92, metalness: 0.06 });
const floor = new THREE.Mesh(floorGeo, floorMat);
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.01;
floor.receiveShadow = true;
scene.add(floor);

const grid = new THREE.GridHelper(16, 32, 0x3a2a6a, 0x19162a);
grid.position.y = 0.001;
grid.material.transparent = true;
grid.material.opacity = 0.18;
scene.add(grid);

/* =========================
   STATE
   ========================= */
const interactables = {}; // key -> { root, meshes, label }
const hoverableKeys = ['Mug', 'Mouse', 'Keyboard', 'PC', 'monitor'];
let hoveredKey = null;
let focusedKey = null;
let camAnim = null;
let screenMesh = null;
const pointer = new THREE.Vector2(9999, 9999);
const raycaster = new THREE.Raycaster();

/* UI refs */
const loadingEl = document.getElementById('loading');
const loadingFill = document.getElementById('loadingFill');
const loadingPercent = document.getElementById('loadingPercent');
const labelEl = document.getElementById('objectLabel');
const callout = document.getElementById('callout');
const calloutTag = document.getElementById('calloutTag');
const calloutTitle = document.getElementById('calloutTitle');
const calloutBody = document.getElementById('calloutBody');
const calloutActions = document.getElementById('calloutActions');
const hudHintText = document.getElementById('hudHintText');
const searchPanel = document.getElementById('searchPanel');
const osOverlay = document.getElementById('osOverlay');
const btnReset = document.getElementById('btnReset');
const mobileTip = document.getElementById('mobileTip');

function showMobileTip() {
  if (window.matchMedia('(max-width: 900px), (pointer: coarse)').matches) mobileTip.classList.add('show');
}
document.getElementById('mobileTipClose').addEventListener('click', () => mobileTip.classList.remove('show'));

/* =========================
   LOAD MODEL
   ========================= */
const loader = new GLTFLoader();
function loadModel() {
  const base = new URL('.', import.meta.url);
  const candidates = [
    new URL('../../models/prop/workspace.glb', base).href,
    new URL('./workspace.glb', base).href,
    new URL('/portfolio/assets/models/prop/workspace.glb', window.location.origin).href,
  ];
  let attempt = 0;

  const tryLoad = () => {
    const url = candidates[attempt];
    loader.load(
      url,
      (gltf) => { try {
    const model = gltf.scene;

    // First pass: shadows/material defaults
    model.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        const mat = obj.material;
        if (mat && mat.isMeshStandardMaterial) {
          mat.envMapIntensity = 0.9;
          // keep colors vivid but not washed out under ACES
          if (typeof mat.roughness === 'number') mat.roughness = Math.min(0.85, Math.max(0.15, mat.roughness));
          if (typeof mat.metalness === 'number') mat.metalness = Math.min(0.6, mat.metalness);
          mat.needsUpdate = true;
        }
      }
    });
    scene.add(model);

    // Auto-center / ground using bounding box
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= box.min.y;

    // Recompute after centering
    const box2 = new THREE.Box3().setFromObject(model);
    const size2 = box2.getSize(new THREE.Vector3());
    const center2 = box2.getCenter(new THREE.Vector3());

    // Frame the whole desk from an isometric-like angle (~35-40deg elevation)
    const maxDim = Math.max(size2.x, size2.y, size2.z);
    const fov = camera.fov * (Math.PI / 180);
    const fitDist = (maxDim / 2) / Math.tan(fov / 2);
    const dist = fitDist * 2.05; // pulled back: full desk + room visible
    const elev = THREE.MathUtils.degToRad(32); // cinematic angle
    const yaw = THREE.MathUtils.degToRad(35);  // front-right 3/4 view
    DEFAULT_CAM_POS.set(
      Math.sin(yaw) * Math.cos(elev) * dist,
      Math.max(size2.y * 1.15, center2.y + Math.sin(elev) * dist),
      Math.cos(yaw) * Math.cos(elev) * dist
    );
    DEFAULT_TARGET.set(0, Math.max(0.55, size2.y * 0.42), 0); // desk center, slightly toward monitor/desk surface

    camera.position.copy(DEFAULT_CAM_POS);
    camera.near = Math.max(0.05, dist / 100);
    camera.far = Math.max(50, dist * 20);
    camera.updateProjectionMatrix();
    controls.target.copy(DEFAULT_TARGET);
    controls.minDistance = Math.max(2.2, maxDim * 0.95);
    controls.maxDistance = Math.max(14, dist * 2.8);
    controls.update();
    camera.lookAt(DEFAULT_TARGET);

    // Fit shadow camera to model
    const d = Math.max(size2.x, size2.z, 2) * 0.75;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = Math.max(20, dist * 4);
    keyLight.shadow.camera.updateProjectionMatrix();
    keyLight.target.position.copy(DEFAULT_TARGET);
    keyLight.target.updateMatrixWorld();

    const wanted = ['Mug', 'Mouse', 'Keyboard', 'PC', 'monitor', 'Mousepad', 'screen', 'screen_housing', 'stand', 'Desk', 'Lamp'];
    model.traverse((obj) => {
      if (wanted.includes(obj.name)) {
        const meshes = [];
        obj.traverse((c) => { if (c.isMesh) meshes.push(c); });
        interactables[obj.name] = { root: obj, meshes };
        meshes.forEach((m) => {
          const mat = m.material;
          if (mat) {
            m.userData._origEmissive = mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000);
            m.userData._origEmissiveIntensity = mat.emissiveIntensity != null ? mat.emissiveIntensity : 0;
          }
        });
      }
    });

    // Mousepad belongs to Mouse hover group
    if (interactables['Mouse'] && interactables['Mousepad']) {
      interactables['Mouse'].meshes.push(...interactables['Mousepad'].meshes);
    }

    // Screen: make it a real glowing display
    if (interactables['screen'] && interactables['screen'].meshes.length) {
      screenMesh = interactables['screen'].meshes[0];
      const applyScreenMat = (mat) => {
        const m = mat.clone();
        if ('emissive' in m) {
          m.emissive = new THREE.Color(0x6f7cff);
          m.emissiveIntensity = 1.2;
        }
        m.needsUpdate = true;
        return m;
      };
      if (Array.isArray(screenMesh.material)) {
        screenMesh.material = screenMesh.material.map((mat) => mat ? applyScreenMat(mat) : mat);
      } else if (screenMesh.material) {
        screenMesh.material = applyScreenMat(screenMesh.material);
      }
      // store base emissive on mesh for hover restore fallback
      const sm = Array.isArray(screenMesh.material) ? screenMesh.material[0] : screenMesh.material;
      screenMesh.userData._origEmissive = (sm && sm.emissive) ? sm.emissive.clone() : new THREE.Color(0x6f7cff);
      screenMesh.userData._origEmissiveIntensity = (sm && typeof sm.emissiveIntensity === 'number') ? sm.emissiveIntensity : 1.2;
    }

    // Emissive accents on PC/Lamp (light strips/screen) for realistic glow
    const emissiveNameHints = ['light', 'lamp', 'screen', 'glow', 'emit', 'bulb', 'led', 'panel', 'strip'];
    model.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const name = (obj.name || '').toLowerCase();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const isHinted = emissiveNameHints.some(h => name.includes(h));
      mats.forEach((mat) => {
        if (!mat || !mat.emissive) return;
        const e = mat.emissive;
        const strength = e.r + e.g + e.b;
        if (isHinted || strength > 0.05) {
          mat.emissiveIntensity = Math.max(mat.emissiveIntensity || 0, 2.0);
          mat.needsUpdate = true;
        }
      });
    });

    // Explicit boost for PC and Lamp meshes (strips/screen) so they read as light sources
    ['PC', 'Lamp'].forEach((key) => {
      const item = interactables[key];
      if (!item) return;
      item.meshes.forEach((m) => {
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mat) => {
          if (!mat || !mat.emissive) return;
          const strength = mat.emissive.r + mat.emissive.g + mat.emissive.b;
          const name = ((m.name || '') + ' ' + (mat.name || '')).toLowerCase();
          const hinted = /light|lamp|screen|glow|emit|bulb|led|strip|panel/.test(name);
          if (strength > 0.02 || hinted) {
            // If it's a lamp/screen-like part but emissive is black, give it a warm/cool glow
            if (strength <= 0.02 && hinted) {
              mat.emissive.set(key === 'Lamp' ? 0xffd28a : 0x7af2e8);
            }
            mat.emissiveIntensity = Math.max(mat.emissiveIntensity || 0, 2.0);
            mat.needsUpdate = true;
          }
        });
      });
    });
    // Refresh stored original emissive values (after emissive enhancement pass)
    Object.values(interactables).forEach((item) => {
      item.meshes.forEach((m) => {
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mat) => {
          if (!mat) return;
          mat.userData = mat.userData || {};
          if (mat.emissive && typeof mat.emissive.clone === 'function') {
            mat.userData._baseEmissive = mat.emissive.clone();
            mat.userData._baseEmissiveIntensity = mat.emissiveIntensity != null ? mat.emissiveIntensity : 0;
          } else {
            mat.userData._baseEmissive = new THREE.Color(0x000000);
            mat.userData._baseEmissiveIntensity = 0;
          }
        });
      });
    });

    // Position accent lights based on actual object bounds
    if (interactables['monitor']) {
      const b = new THREE.Box3().setFromObject(interactables['monitor'].root);
      const c = b.getCenter(new THREE.Vector3());
      screenGlow.position.set(c.x, c.y, c.z + 0.4);
      screenGlowBase = 2.2;
      screenGlow.intensity = screenGlowBase;

      // Nudge focus slightly toward monitor / desk surface center
      DEFAULT_TARGET.x = c.x * 0.25;
      DEFAULT_TARGET.y = Math.max(0.55, Math.min(c.y * 0.62, size2.y * 0.55));
      DEFAULT_TARGET.z = c.z * 0.15;
      controls.target.copy(DEFAULT_TARGET);
      camera.lookAt(DEFAULT_TARGET);
      controls.update();
    } else {
      camera.lookAt(DEFAULT_TARGET);
    }
    // Ensure the stored default matches the final framed view
    DEFAULT_CAM_POS.copy(camera.position);
    DEFAULT_TARGET.copy(controls.target);

    if (interactables['PC']) {
      const b = new THREE.Box3().setFromObject(interactables['PC'].root);
      const c = b.getCenter(new THREE.Vector3());
      const s = b.getSize(new THREE.Vector3());
      // front panel side (toward camera / +Z)
      pcNeon.position.set(c.x, c.y + s.y * 0.1, b.max.z + s.z * 0.35);
      pcNeon.intensity = 10;
    } else {
      pcNeon.position.set(center2.x + size2.x * 0.25, size2.y * 0.45, center2.z + size2.z * 0.35);
    }
    if (interactables['Lamp']) {
      const b = new THREE.Box3().setFromObject(interactables['Lamp'].root);
      const c = b.getCenter(new THREE.Vector3());
      const s = b.getSize(new THREE.Vector3());
      lampNeon.position.set(c.x, b.max.y + s.y * 0.15, c.z);
      lampNeon.intensity = 12;
    } else {
      lampNeon.position.set(center2.x - size2.x * 0.3, size2.y * 0.9, center2.z - size2.z * 0.2);
    }

    // Position fake rays relative to actual scene bounds
    warmRay.position.set(center2.x + size2.x * 0.55, Math.max(3.0, size2.y * 1.8), center2.z + size2.z * 0.9);
    warmRay.rotation.set(Math.PI * 0.98, 0.25, -0.35);
    if (interactables['PC']) {
      const b = new THREE.Box3().setFromObject(interactables['PC'].root);
      const c = b.getCenter(new THREE.Vector3());
      pcRay.position.set(c.x + 0.2, c.y + 0.2, c.z + 0.8);
      pcRay.rotation.set(Math.PI * 0.52, 0.0, 0.15);
    }
    if (interactables['Lamp']) {
      const b = new THREE.Box3().setFromObject(interactables['Lamp'].root);
      const c = b.getCenter(new THREE.Vector3());
      lampRay.position.set(c.x, b.max.y + 0.3, c.z + 0.2);
      lampRay.rotation.set(Math.PI * 0.96, -0.2, 0.35);
    }
    haze.position.set(center2.x, Math.max(2.0, size2.y * 1.1), center2.z - size2.z * 0.8);
    haze.scale.set(Math.max(1, size2.x * 1.2), Math.max(1, size2.y * 1.2), 1);

    hideLoading();
    showMobileTip();
    console.log('Interactables:', Object.keys(interactables));
    console.log('Model size:', size2, 'center:', center2);
      } catch (e) {
        console.error('Scene setup error after GLB load:', e);
        window.__roomError = e;
        const msg = (e && (e.message || e.stack || e.toString())) ? (e.message || e.stack || e.toString()) : 'unknown';
        loadingPercent.textContent = 'Ошибка инициализации сцены: ' + msg;
        loadingFill.style.width = '100%';
        loadingFill.style.background = '#ff6b7a';
        const hint = document.createElement('div');
        hint.style.cssText = 'margin-top:10px;font-size:12px;color:#ffb3bd;line-height:1.5;word-break:break-word;';
        hint.textContent = 'Откройте консоль (F12) для деталей.';
        loadingPercent.insertAdjacentElement('afterend', hint);
      }
      },
      (xhr) => {
        const total = xhr.total || 176740;
        const pct = Math.min(100, Math.round((xhr.loaded / total) * 100));
        loadingFill.style.width = pct + '%';
        loadingPercent.textContent = pct + '%';
      },
      (err) => {
        console.warn('GLB load failed for', url, err);
        attempt += 1;
        if (attempt < candidates.length) {
          loadingPercent.textContent = 'Пробую другой путь к модели...';
          tryLoad();
          return;
        }
        console.error('GLB load error', err);
        const msg = (err && (err.message || err.toString())) ? (err.message || err.toString()) : 'unknown';
        loadingPercent.textContent = 'Ошибка загрузки 3D-модели';
        loadingFill.style.width = '100%';
        loadingFill.style.background = '#ff6b7a';
        const hint = document.createElement('div');
        hint.style.cssText = 'margin-top:10px;font-size:12px;color:#ffb3bd;line-height:1.5;word-break:break-word;';
        hint.textContent = msg + ' (путь: ' + url + '). Откройте через локальный сервер / GitHub Pages (не file://).';
        loadingPercent.insertAdjacentElement('afterend', hint);
      }
    );
  };

  tryLoad();
}

loadModel();

function hideLoading() {
  loadingFill.style.width = '100%';
  loadingPercent.textContent = '100%';
  setTimeout(() => loadingEl.classList.add('hidden'), 350);
}

/* =========================
   RAYCAST / HOVER
   ========================= */
function getInteractiveKey(object) {
  let cur = object;
  while (cur) {
    for (const key of hoverableKeys) {
      const item = interactables[key];
      if (!item) continue;
      if (cur === item.root) return key;
      // also match by checking if cur is inside root
      if (item.root === cur) return key;
    }
    // direct name match fallback
    if (hoverableKeys.includes(cur.name)) return cur.name;
    // Mousepad maps to Mouse
    if (cur.name === 'Mousepad') return 'Mouse';
    // screen/stand/housing inside monitor
    if (['screen', 'screen_housing', 'stand'].includes(cur.name)) return 'monitor';
    cur = cur.parent;
  }
  return null;
}

function setHover(key) {
  if (hoveredKey === key) return;
  // clear previous
  if (hoveredKey && interactables[hoveredKey]) {
    applyHighlight(hoveredKey, false);
  }
  hoveredKey = key;
  if (hoveredKey && interactables[hoveredKey]) {
    applyHighlight(hoveredKey, true);
    canvas.style.cursor = 'pointer';
    const labels = { Mug: 'Кружка', Mouse: 'Мышка', Keyboard: 'Клавиатура', PC: 'Системный блок', monitor: 'Монитор' };
    labelEl.textContent = labels[hoveredKey] || hoveredKey;
    labelEl.classList.add('show');
  } else {
    canvas.style.cursor = 'grab';
    labelEl.classList.remove('show');
  }
}

function applyHighlight(key, on) {
  const item = interactables[key];
  if (!item) return;
  item.meshes.forEach((m) => {
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    mats.forEach((mat) => {
      if (!mat || !mat.emissive) return;
      const base = mat.userData && mat.userData._baseEmissive ? mat.userData._baseEmissive : (m.userData._origEmissive || new THREE.Color(0x000000));
      const baseI = (mat.userData && typeof mat.userData._baseEmissiveIntensity === 'number') ? mat.userData._baseEmissiveIntensity : (m.userData._origEmissiveIntensity ?? 0);
      if (on) {
        mat.emissive.setHex(0x35e0d0);
        mat.emissiveIntensity = Math.max(baseI, 0.45);
      } else {
        mat.emissive.copy(base);
        mat.emissiveIntensity = baseI;
      }
      mat.needsUpdate = true;
    });
  });
}

function updatePointer(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
}

function pick(clientX, clientY) {
  updatePointer(clientX, clientY);
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(scene.children, true);
  for (const hit of hits) {
    const key = getInteractiveKey(hit.object);
    if (key) return { key, hit };
  }
  return null;
}

canvas.addEventListener('pointermove', (e) => {
  if (osOverlay.classList.contains('show')) { setHover(null); return; }
  updatePointer(e.clientX, e.clientY);
  labelEl.style.left = e.clientX + 'px';
  labelEl.style.top = e.clientY + 'px';
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(scene.children, true);
  let found = null;
  for (const hit of hits) { found = getInteractiveKey(hit.object); if (found) break; }
  setHover(found);
});

canvas.addEventListener('pointerleave', () => setHover(null));

canvas.addEventListener('click', (e) => {
  if (osOverlay.classList.contains('show')) return;
  const result = pick(e.clientX, e.clientY);
  if (result) {
    focusOn(result.key);
  }
});

/* =========================
   CAMERA ANIMATION
   ========================= */
function easeInOutCubic(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

function animateCamera(toPos, toTarget, duration = 1000, onDone) {
  const fromPos = camera.position.clone();
  const fromTarget = controls.target.clone();
  const start = performance.now();
  camAnim = { fromPos, toPos: toPos.clone(), fromTarget, toTarget: toTarget.clone(), start, duration, onDone };
  controls.enabled = false;
}

function updateCameraAnim(now) {
  if (!camAnim) return;
  const t = Math.min(1, (now - camAnim.start) / camAnim.duration);
  const k = easeInOutCubic(t);
  camera.position.lerpVectors(camAnim.fromPos, camAnim.toPos, k);
  controls.target.lerpVectors(camAnim.fromTarget, camAnim.toTarget, k);
  controls.update();
  if (t >= 1) {
    const done = camAnim.onDone;
    camAnim = null;
    controls.enabled = true;
    if (done) done();
  }
}

function getObjectCenter(key) {
  const item = interactables[key];
  if (!item) return new THREE.Vector3(0, 0.9, 0);
  const box = new THREE.Box3().setFromObject(item.root);
  return box.getCenter(new THREE.Vector3());
}

const CAMERA_PRESETS = {
  Mug:      { offset: new THREE.Vector3(0.6, 0.55, 0.9),  lookAtOffset: new THREE.Vector3(0, -0.05, 0) },
  Mouse:    { offset: new THREE.Vector3(0.5, 0.55, 0.8),  lookAtOffset: new THREE.Vector3(0, -0.05, 0) },
  Keyboard: { offset: new THREE.Vector3(0, 0.8, 1.0),    lookAtOffset: new THREE.Vector3(0, -0.05, 0) },
  PC:       { offset: new THREE.Vector3(1.0, 0.5, 0.8),   lookAtOffset: new THREE.Vector3(0, 0.1, 0) },
  monitor:  { offset: new THREE.Vector3(0, 0.15, 1.15),  lookAtOffset: new THREE.Vector3(0, -0.02, 0) },
};

function focusOn(key) {
  if (!interactables[key]) return;
  focusedKey = key;
  const center = getObjectCenter(key);
  const preset = CAMERA_PRESETS[key] || { offset: new THREE.Vector3(0.6, 0.6, 1), lookAtOffset: new THREE.Vector3() };
  const toPos = center.clone().add(preset.offset);
  const toTarget = center.clone().add(preset.lookAtOffset);
  hudHintText.textContent = 'Нажми «Общий вид» или Esc, чтобы вернуться';
  animateCamera(toPos, toTarget, 950, () => {
    showPanelFor(key);
  });
}

function resetView() {
  focusedKey = null;
  hideAllPanels();
  hudHintText.textContent = 'Кликни на объект на столе';
  animateCamera(DEFAULT_CAM_POS, DEFAULT_TARGET, 900);
}

btnReset.addEventListener('click', resetView);
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (osOverlay.classList.contains('show')) { closeOS(true); return; }
    if (searchPanel.classList.contains('show') || callout.classList.contains('show') || focusedKey) { resetView(); return; }
  }
});

/* =========================
   PANELS / CONTENT
   ========================= */
function hideAllPanels() {
  callout.classList.remove('show');
  searchPanel.classList.remove('show');
  closeOS(false);
}

function showPanelFor(key) {
  hideAllPanels();
  if (key === 'monitor') { openOS(); return; }
  if (key === 'Keyboard') { showKeyboardPanel(); return; }
  if (key === 'Mug') { showMugPanel(); return; }
  if (key === 'Mouse') { showMousePanel(); return; }
  if (key === 'PC') { showPCPanel(); return; }
}

function showMugPanel() {
  calloutTag.textContent = 'Кружка';
  calloutTitle.textContent = 'Небольшая пауза';
  calloutBody.innerHTML = `<p>В свободное время я пью чай, отдыхаю от рендеров и придумываю новые идеи.</p>`;
  calloutActions.innerHTML = `<button class="btn-secondary" id="calloutBack">← К сцене</button>`;
  callout.classList.add('show');
  document.getElementById('calloutBack').onclick = resetView;
}

function showMousePanel() {
  calloutTag.textContent = 'Мышка';
  calloutTitle.textContent = '3D и анимация';
  calloutBody.innerHTML = `<p>Делаю 3D-модели в стиле Low-Poly, Minecraft, пиксель-арт и 3D-анимации на заказ.</p>
    <div class="callout-specs">
      <div class="callout-spec"><span>Стили</span><span>Low-poly, voxel, stylized</span></div>
      <div class="callout-spec"><span>Формат</span><span>Модели, рендеры, анимации</span></div>
      <div class="callout-spec"><span>Для чего</span><span>Игры, promo, контент</span></div>
    </div>`;
  calloutActions.innerHTML = `
    <a class="btn-primary" href="https://t.me/Kot039t" target="_blank" rel="noopener">Заказать в Telegram</a>
    <button class="btn-secondary" id="calloutBack">← К сцене</button>`;
  callout.classList.add('show');
  document.getElementById('calloutBack').onclick = resetView;
}

function showPCPanel() {
  calloutTag.textContent = 'Системный блок';
  calloutTitle.textContent = 'Мой ПК / Обо мне';
  calloutBody.innerHTML = `
    <p><strong>Характеристики:</strong> люблю хорошую солнечную погоду, очень нравятся котики. Я преданный, если вы обидите меня — я не буду долго злиться на вас. Не обижайте меня пожалуйста 🥺</p>
    <div class="callout-specs">
      <div class="callout-spec"><span>Люблю</span><span>Хорошую солнечную погоду</span></div>
      <div class="callout-spec"><span>Очень нравятся</span><span>Котики</span></div>
      <div class="callout-spec"><span>Характер</span><span>Преданный</span></div>
    </div>
    <div class="cat-photo-slot">
      <span class="cat-emoji">🐱</span>
      <div><strong>Место для фото котика</strong><small>Положите файл cat.jpg в папку 3d-room и замените этот блок на img</small></div>
    </div>`;
  calloutActions.innerHTML = `
    <a class="btn-primary" href="../../../index.html" target="_blank" rel="noopener">Открыть портфолио</a>
    <button class="btn-secondary" id="calloutBack">← К сцене</button>`;
  callout.classList.add('show');
  document.getElementById('calloutBack').onclick = resetView;
}

/* =========================
   KEYBOARD / SEARCH PANEL
   ========================= */
function showKeyboardPanel() {
  searchPanel.classList.add('show');
  const input = document.getElementById('searchInput');
  setTimeout(() => input.focus({ preventScroll: true }), 250);
}

const searchForm = document.getElementById('searchForm');
const searchInput = document.getElementById('searchInput');
const searchResult = document.getElementById('searchResult');

const SEARCH_ANSWERS = [
  { keys: ['котик', 'кот', 'cat', 'коты'], html: `<div class="search-answer"><strong>Результат:</strong> котики одобряют это портфолио. 🐱<br><span style="color:#a8a8b8">Факт: хороший котик повышает продуктивность на 100% (неофициально).</span></div>` },
  { keys: ['чай', 'tea', 'кружка', 'mug'], html: `<div class="search-answer"><strong>Результат:</strong> идеальный рендер начинается с чашки чая. ☕<br><span style="color:#a8a8b8">Статус: чай заварен, идеи генерируются.</span></div>` },
  { keys: ['timonit', 'тимонит', 'кто ты', 'who'], html: `<div class="search-answer"><strong>Timonit</strong> — 3D-художник и веб-разработчик. Делаю product-визуал, промо-сайты и анимации. <a href="https://t.me/Kot039t" target="_blank" rel="noopener">Написать в Telegram</a></div>` },
  { keys: ['3d', 'blender', 'модель', 'model', 'рендер'], html: `<div class="search-answer"><strong>3D-направление:</strong> product-визуал, Low-Poly, Minecraft/voxel, пиксель-арт, анимации. <a href="../../../index.html" target="_blank" rel="noopener">Смотреть работы</a></div>` },
  { keys: ['заказ', 'order', 'цена', 'price', 'стоит'], html: `<div class="search-answer"><strong>Заказ:</strong> напишите в Telegram — обсудим задачу, сроки и стоимость. <a href="https://t.me/Kot039t" target="_blank" rel="noopener">@Kot039t</a></div>` },
  { keys: ['пасхал', 'easter', 'секрет', 'secret'], html: `<div class="search-answer"><strong>🥚 Пасхалка найдена!</strong> Ты любопытный — это хорошее качество для разработчика. Напиши «котики» или «чай».</div>` },
  { keys: ['привет', 'hello', 'hi', 'хай'], html: `<div class="search-answer"><strong>Привет!</strong> Добро пожаловать в Timonit OS. Кликни по иконкам на мониторе — там игры и обо мне :)</div>` },
];

function handleSearch(query) {
  const q = query.trim().toLowerCase();
  if (!q) return;
  const found = SEARCH_ANSWERS.find(a => a.keys.some(k => q.includes(k)));
  if (found) {
    searchResult.innerHTML = found.html;
  } else {
    searchResult.innerHTML = `<div class="search-answer"><strong>По запросу «${escapeHtml(query)}»</strong> ничего особенного не нашлось. Но ты можешь написать мне напрямую: <a href="https://t.me/Kot039t" target="_blank" rel="noopener">@Kot039t</a></div>`;
  }
}
function escapeHtml(s) { return s.replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m])); }

searchForm.addEventListener('submit', (e) => { e.preventDefault(); handleSearch(searchInput.value); });
searchPanel.addEventListener('click', (e) => {
  const chip = e.target.closest('[data-q]');
  if (chip) { searchInput.value = chip.dataset.q; handleSearch(chip.dataset.q); }
});


/* =========================
   MONITOR / TIMONIT OS
   ========================= */
const osClock = document.getElementById('osClock');
const osDesktop = document.getElementById('osDesktop');
const osWindows = document.getElementById('osWindows');
const osTaskbarApps = document.getElementById('osTaskbarApps');
const osStartMenu = document.getElementById('osStartMenu');
const osStartBtn = document.getElementById('osStartBtn');
const osClose = document.getElementById('osClose');

let zTop = 20;
const appState = {}; // id -> { open, minimized }

function openOS() {
  osOverlay.classList.add('show');
  updateClock();
}
function closeOS(resetCam = true) {
  osOverlay.classList.remove('show');
  osStartMenu.classList.remove('show');
  flappyPause();
  if (resetCam && focusedKey === 'monitor') resetView();
}
osClose.addEventListener('click', () => closeOS(true));
osOverlay.addEventListener('click', (e) => {
  if (e.target === osOverlay) closeOS(true);
});

function updateClock() {
  const d = new Date();
  osClock.textContent = String(d.getHours()).padStart(2,'0') + ':' + String(d.getMinutes()).padStart(2,'0');
}
setInterval(updateClock, 15000);
updateClock();

/* Start menu */
osStartBtn.addEventListener('click', (e) => { e.stopPropagation(); osStartMenu.classList.toggle('show'); });
osDesktop.addEventListener('click', (e) => {
  if (!e.target.closest('.os-start-menu') && !e.target.closest('.os-start')) osStartMenu.classList.remove('show');
});
osStartMenu.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-app]');
  if (btn) { openApp(btn.dataset.app); osStartMenu.classList.remove('show'); }
});

/* Desktop icons */
document.querySelectorAll('.os-icon[data-app]').forEach((btn) => {
  btn.addEventListener('click', () => openApp(btn.dataset.app));
});

/* App windows */
const APP_TITLES = {
  about: 'Мой ПК / Обо мне',
  flappy: 'Flappy Bird',
  chess: 'Шахматы',
  tictactoe: 'Крестики-нолики',
  mines: 'Сапёр',
};

function openApp(id) {
  const win = document.getElementById('app-' + id);
  if (!win) return;
  win.classList.add('open');
  win.classList.remove('minimized');
  win.style.display = 'flex';
  bringToFront(win);
  appState[id] = { open: true, minimized: false };
  renderTaskbar();
  if (id === 'flappy') flappyEnsureRunning();
}

function closeApp(id) {
  const win = document.getElementById('app-' + id);
  if (!win) return;
  win.classList.remove('open', 'minimized');
  win.style.display = 'none';
  appState[id] = { open: false, minimized: false };
  renderTaskbar();
  if (id === 'flappy') flappyPause();
}

function minimizeApp(id) {
  const win = document.getElementById('app-' + id);
  if (!win) return;
  win.classList.add('minimized');
  win.style.display = 'none';
  appState[id] = { open: true, minimized: true };
  renderTaskbar();
  if (id === 'flappy') flappyPause();
}

function bringToFront(win) {
  zTop += 1;
  win.style.zIndex = zTop;
  // mark active
  document.querySelectorAll('.os-app').forEach(w => w.classList.remove('active'));
  win.classList.add('active');
  renderTaskbar();
}

function renderTaskbar() {
  osTaskbarApps.innerHTML = '';
  Object.keys(APP_TITLES).forEach((id) => {
    const st = appState[id];
    if (!st || !st.open) return;
    const btn = document.createElement('button');
    btn.className = 'os-taskbar-app' + (!st.minimized ? ' active' : '');
    btn.textContent = APP_TITLES[id];
    btn.addEventListener('click', () => {
      const win = document.getElementById('app-' + id);
      if (!win) return;
      if (st.minimized) {
        win.classList.remove('minimized');
        win.style.display = 'flex';
        st.minimized = false;
        bringToFront(win);
        if (id === 'flappy') flappyEnsureRunning();
      } else {
        // if already front, minimize; else bring to front
        const isFront = Number(win.style.zIndex) === zTop;
        if (isFront) minimizeApp(id);
        else bringToFront(win);
      }
      renderTaskbar();
    });
    osTaskbarApps.appendChild(btn);
  });
}

/* Window controls */
document.querySelectorAll('.os-app').forEach((win) => {
  const id = win.dataset.app;
  win.addEventListener('mousedown', () => bringToFront(win));
  win.querySelectorAll('[data-action]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const action = btn.dataset.action;
      if (action === 'close') closeApp(id);
      if (action === 'minimize') minimizeApp(id);
    });
  });
  // Drag
  const bar = win.querySelector('.os-app-bar');
  let drag = null;
  bar.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.os-app-btn')) return;
    bringToFront(win);
    drag = { startX: e.clientX, startY: e.clientY, left: win.offsetLeft, top: win.offsetTop };
    bar.setPointerCapture(e.pointerId);
  });
  bar.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const parent = osDesktop.getBoundingClientRect();
    const maxLeft = parent.width - 120;
    const maxTop = parent.height - 120;
    win.style.left = Math.max(-40, Math.min(maxLeft, drag.left + dx)) + 'px';
    win.style.top = Math.max(0, Math.min(maxTop, drag.top + dy)) + 'px';
  });
  bar.addEventListener('pointerup', () => { drag = null; });
  bar.addEventListener('pointercancel', () => { drag = null; });
});

/* =========================
   FLAPPY BIRD
   ========================= */
const flappyCanvas = document.getElementById('flappyCanvas');
const fctx = flappyCanvas.getContext('2d');
const flappyScoreEl = document.getElementById('flappyScore');
const flappyBestEl = document.getElementById('flappyBest');
const flappyRestart = document.getElementById('flappyRestart');

let flappy = null;
let flappyRAF = null;
let flappyRunning = false;
let flappyBest = 0;

function flappyReset() {
  flappy = {
    bird: { x: 70, y: 220, vy: 0, r: 14 },
    pipes: [],
    score: 0,
    over: false,
    started: false,
    tick: 0,
  };
  flappyScoreEl.textContent = '0';
  flappyDraw();
}

function flappySpawnPipe() {
  const gap = 130;
  const minTop = 50;
  const maxTop = flappyCanvas.height - gap - 90;
  const top = minTop + Math.random() * (maxTop - minTop);
  flappy.pipes.push({ x: flappyCanvas.width + 40, top, gap, w: 56, passed: false });
}

function flappyStep() {
  if (!flappy || flappy.over) return;
  flappy.tick++;
  if (flappy.started) {
    flappy.bird.vy += 0.45;
    flappy.bird.y += flappy.bird.vy;
    if (flappy.tick % 90 === 0) flappySpawnPipe();
    flappy.pipes.forEach(p => p.x -= 2.4);
    flappy.pipes = flappy.pipes.filter(p => p.x + p.w > -10);
    // collisions
    const b = flappy.bird;
    if (b.y - b.r < 0 || b.y + b.r > flappyCanvas.height) flappyGameOver();
    for (const p of flappy.pipes) {
      if (b.x + b.r > p.x && b.x - b.r < p.x + p.w) {
        if (b.y - b.r < p.top || b.y + b.r > p.top + p.gap) flappyGameOver();
      }
      if (!p.passed && p.x + p.w < b.x) {
        p.passed = true; flappy.score++; flappyScoreEl.textContent = String(flappy.score);
        if (flappy.score > flappyBest) { flappyBest = flappy.score; flappyBestEl.textContent = String(flappyBest); }
      }
    }
  }
}

function flappyDraw() {
  const w = flappyCanvas.width, h = flappyCanvas.height;
  // bg
  const g = fctx.createLinearGradient(0,0,0,h);
  g.addColorStop(0,'#1a1f3a'); g.addColorStop(1,'#2a1f4a');
  fctx.fillStyle = g; fctx.fillRect(0,0,w,h);
  // stars
  fctx.fillStyle = 'rgba(255,255,255,0.5)';
  for (let i=0;i<30;i++){ fctx.fillRect((i*37)%w, (i*53)% (h-80), 2, 2); }
  // ground
  fctx.fillStyle = '#2f2742'; fctx.fillRect(0,h-40,w,40);
  fctx.fillStyle = '#7c5cff'; fctx.fillRect(0,h-40,w,4);

  if (!flappy) return;
  // pipes
  flappy.pipes.forEach(p => {
    fctx.fillStyle = '#5fd6c8';
    fctx.fillRect(p.x, 0, p.w, p.top);
    fctx.fillRect(p.x, p.top + p.gap, p.w, h - (p.top + p.gap) - 40);
    fctx.fillStyle = '#8beee3';
    fctx.fillRect(p.x - 3, p.top - 16, p.w + 6, 16);
    fctx.fillRect(p.x - 3, p.top + p.gap, p.w + 6, 16);
    fctx.fillStyle = 'rgba(0,0,0,0.15)';
    fctx.fillRect(p.x + p.w - 10, 0, 10, p.top);
    fctx.fillRect(p.x + p.w - 10, p.top + p.gap, 10, h - (p.top + p.gap) - 40);
  });

  // bird
  const b = flappy.bird;
  fctx.save();
  fctx.translate(b.x, b.y);
  fctx.rotate(Math.max(-0.5, Math.min(0.6, b.vy * 0.06)));
  fctx.fillStyle = '#ffd86b';
  fctx.beginPath(); fctx.ellipse(0,0,b.r+4,b.r,0,0,Math.PI*2); fctx.fill();
  fctx.fillStyle = '#fff';
  fctx.beginPath(); fctx.arc(6,-4,5,0,Math.PI*2); fctx.fill();
  fctx.fillStyle = '#2a2540';
  fctx.beginPath(); fctx.arc(8,-4,2.2,0,Math.PI*2); fctx.fill();
  fctx.fillStyle = '#ff9f6b';
  fctx.beginPath(); fctx.moveTo(10,2); fctx.lineTo(22,6); fctx.lineTo(10,10); fctx.closePath(); fctx.fill();
  fctx.fillStyle = '#f2b94a';
  fctx.beginPath(); fctx.ellipse(-6,4,7,4,-0.3,0,Math.PI*2); fctx.fill();
  fctx.restore();

  // messages
  fctx.fillStyle = '#fff'; fctx.textAlign = 'center';
  if (!flappy.started && !flappy.over) {
    fctx.font = 'bold 22px Manrope, sans-serif';
    fctx.fillText('Flappy Bird', w/2, h/2 - 30);
    fctx.font = '14px Manrope, sans-serif';
    fctx.fillStyle = '#d8d6e6';
    fctx.fillText('Нажми пробел / клик / тап', w/2, h/2 + 5);
  }
  if (flappy.over) {
    fctx.fillStyle = 'rgba(10,10,16,0.55)'; fctx.fillRect(0,0,w,h);
    fctx.fillStyle = '#fff'; fctx.font = 'bold 28px Manrope, sans-serif';
    fctx.fillText('Игра окончена', w/2, h/2 - 10);
    fctx.font = '16px Manrope, sans-serif';
    fctx.fillStyle = '#d8d6e6';
    fctx.fillText('Счёт: ' + flappy.score + '  •  Рекорд: ' + flappyBest, w/2, h/2 + 24);
    fctx.fillText('Нажми «Заново» или пробел', w/2, h/2 + 50);
  }
}

function flappyLoop() {
  if (!flappyRunning) return;
  flappyStep();
  flappyDraw();
  flappyRAF = requestAnimationFrame(flappyLoop);
}

function flappyEnsureRunning() {
  if (!flappy) flappyReset();
  if (flappyRunning) return;
  flappyRunning = true;
  flappyRAF = requestAnimationFrame(flappyLoop);
}
function flappyPause() {
  flappyRunning = false;
  if (flappyRAF) cancelAnimationFrame(flappyRAF);
  flappyRAF = null;
}
function flappyGameOver() { flappy.over = true; flappy.started = false; }
function flappyFlap() {
  if (!flappy) flappyReset();
  if (flappy.over) { flappyReset(); }
  flappy.started = true;
  flappy.bird.vy = -7.2;
}

flappyRestart.addEventListener('click', () => { flappyReset(); flappyEnsureRunning(); });
flappyCanvas.addEventListener('pointerdown', (e) => { e.preventDefault(); flappyEnsureRunning(); flappyFlap(); });
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && osOverlay.classList.contains('show')) {
    const flappyWin = document.getElementById('app-flappy');
    const isFlappyActive = flappyWin && flappyWin.style.display !== 'none' && !flappyWin.classList.contains('minimized');
    if (isFlappyActive) { e.preventDefault(); flappyFlap(); }
  }
});


/* =========================
   TIC-TAC-TOE
   ========================= */
const tttBoardEl = document.getElementById('tttBoard');
const tttStatus = document.getElementById('tttStatus');
const tttRestart = document.getElementById('tttRestart');
let ttt = { board: Array(9).fill(null), over: false };

function tttRender() {
  tttBoardEl.querySelectorAll('.ttt-cell').forEach((cell) => {
    const i = Number(cell.dataset.i);
    const v = ttt.board[i];
    cell.textContent = v || '';
    cell.classList.toggle('o', v === 'O');
    cell.classList.toggle('win', false);
    cell.disabled = !!v || ttt.over;
  });
}
function tttWinner(board) {
  const lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  for (const [a,b,c] of lines) if (board[a] && board[a]===board[b] && board[a]===board[c]) return { who: board[a], line:[a,b,c] };
  if (board.every(Boolean)) return { who: 'draw', line: [] };
  return null;
}
function tttSetStatus(msg) { tttStatus.textContent = msg; }
function tttBotMove() {
  if (ttt.over) return;
  const b = ttt.board;
  // try to win
  let move = tttFindBest('O');
  if (move == null) move = tttFindBest('X');
  if (move == null && b[4] === null) move = 4;
  if (move == null) {
    const corners = [0,2,6,8].filter(i => b[i] === null);
    if (corners.length) move = corners[Math.floor(Math.random()*corners.length)];
  }
  if (move == null) {
    const empty = b.map((v,i)=>v?null:i).filter(v=>v!==null);
    move = empty[Math.floor(Math.random()*empty.length)];
  }
  if (move == null) return;
  b[move] = 'O';
  const res = tttWinner(b);
  if (res) endTTT(res); else { tttSetStatus('Ваш ход (X)'); tttRender(); }
}
function tttFindBest(player) {
  const lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  for (const [a,b,c] of lines) {
    const vals = [ttt.board[a], ttt.board[b], ttt.board[c]];
    if (vals.filter(v=>v===player).length===2 && vals.filter(v=>v===null).length===1) {
      return [a,b,c][vals.indexOf(null)];
    }
  }
  return null;
}
function endTTT(res) {
  ttt.over = true;
  tttRender();
  if (res.who === 'draw') { tttSetStatus('Ничья!'); return; }
  res.line.forEach(i => tttBoardEl.querySelector(`[data-i="${i}"]`).classList.add('win'));
  tttSetStatus(res.who === 'X' ? 'Вы победили! 🎉' : 'Бот победил');
}
tttBoardEl.addEventListener('click', (e) => {
  const cell = e.target.closest('.ttt-cell');
  if (!cell || ttt.over) return;
  const i = Number(cell.dataset.i);
  if (ttt.board[i]) return;
  ttt.board[i] = 'X';
  const res = tttWinner(ttt.board);
  if (res) { endTTT(res); return; }
  tttRender();
  tttSetStatus('Ход бота...');
  setTimeout(tttBotMove, 320);
});
function tttReset() { ttt = { board: Array(9).fill(null), over: false }; tttSetStatus('Ваш ход (X)'); tttRender(); }
tttRestart.addEventListener('click', tttReset);
tttReset();

/* =========================
   MINESWEEPER
   ========================= */
const minesBoardEl = document.getElementById('minesBoard');
const minesCountEl = document.getElementById('minesCount');
const minesStatusEl = document.getElementById('minesStatus');
const minesRestart = document.getElementById('minesRestart');
const MROWS = 9, MCOLS = 9, MMINES = 10;
let mines = null;

function minesReset() {
  mines = {
    grid: Array.from({length:MROWS}, () => Array.from({length:MCOLS}, () => ({ mine:false, revealed:false, flagged:false, n:0 }))),
    over: false, won: false, revealedCount: 0, flags: 0, seeded: false
  };
  minesRender();
  minesStatusEl.textContent = 'Удачи!';
  minesCountEl.textContent = String(MMINES);
}
function minesSeed(safeR, safeC) {
  let placed = 0;
  while (placed < MMINES) {
    const r = Math.floor(Math.random()*MROWS);
    const c = Math.floor(Math.random()*MCOLS);
    if (mines.grid[r][c].mine) continue;
    if (Math.abs(r-safeR) <= 1 && Math.abs(c-safeC) <= 1) continue;
    mines.grid[r][c].mine = true; placed++;
  }
  for (let r=0;r<MROWS;r++) for (let c=0;c<MCOLS;c++) {
    if (mines.grid[r][c].mine) continue;
    let n=0;
    for (let dr=-1;dr<=1;dr++) for (let dc=-1;dc<=1;dc++) {
      const rr=r+dr, cc=c+dc;
      if (rr>=0&&rr<MROWS&&cc>=0&&cc<MCOLS&&mines.grid[rr][cc].mine) n++;
    }
    mines.grid[r][c].n = n;
  }
  mines.seeded = true;
}
function minesReveal(r,c) {
  const cell = mines.grid[r][c];
  if (cell.revealed || cell.flagged) return;
  cell.revealed = true; mines.revealedCount++;
  if (cell.mine) { mines.over = true; minesStatusEl.textContent = 'Бум! Вы проиграли'; minesRevealAll(); minesRender(); return; }
  if (cell.n === 0) {
    for (let dr=-1;dr<=1;dr++) for (let dc=-1;dc<=1;dc++) {
      const rr=r+dr, cc=c+dc;
      if (rr>=0&&rr<MROWS&&cc>=0&&cc<MCOLS) minesReveal(rr,cc);
    }
  }
  if (mines.revealedCount === MROWS*MCOLS - MMINES) { mines.over=true; mines.won=true; minesStatusEl.textContent='Победа! 🎉'; minesRevealAll(); }
}
function minesRevealAll() { for (let r=0;r<MROWS;r++) for (let c=0;c<MCOLS;c++) mines.grid[r][c].revealed = true; }
function minesRender() {
  minesBoardEl.innerHTML = '';
  for (let r=0;r<MROWS;r++) for (let c=0;c<MCOLS;c++) {
    const cell = mines.grid[r][c];
    const btn = document.createElement('button');
    btn.className = 'mine-cell';
    btn.dataset.r = r; btn.dataset.c = c;
    if (cell.revealed) {
      btn.classList.add('revealed');
      if (cell.mine) { btn.classList.add('mine'); btn.textContent = '💣'; }
      else if (cell.n > 0) { btn.textContent = String(cell.n); btn.classList.add('n'+cell.n); }
    } else if (cell.flagged) {
      btn.classList.add('flagged'); btn.textContent = '🚩';
    }
    btn.addEventListener('click', () => {
      if (mines.over) return;
      if (!mines.seeded) minesSeed(r,c);
      minesReveal(r,c);
      minesRender();
    });
    btn.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      if (mines.over || cell.revealed) return;
      if (!mines.seeded) minesSeed(r,c);
      cell.flagged = !cell.flagged;
      mines.flags += cell.flagged ? 1 : -1;
      minesCountEl.textContent = String(Math.max(0, MMINES - mines.flags));
      minesRender();
    });
    minesBoardEl.appendChild(btn);
  }
}
minesRestart.addEventListener('click', minesReset);
minesReset();


/* =========================
   CHESS (simple legal moves + random capture-preferring bot)
   ========================= */
const chessBoardEl = document.getElementById('chessBoard');
const chessStatus = document.getElementById('chessStatus');
const chessRestart = document.getElementById('chessRestart');

const PIECES = {
  wK:'♔', wQ:'♕', wR:'♖', wB:'♗', wN:'♘', wP:'♙',
  bK:'♚', bQ:'♛', bR:'♜', bB:'♝', bN:'♞', bP:'♟'
};
let chess = null;

function chessInit() {
  // board[rank][file], rank 0 = 8th rank (black back), rank 7 = 1st rank (white back)
  const back = ['R','N','B','Q','K','B','N','R'];
  const board = Array.from({length:8}, () => Array(8).fill(null));
  for (let f=0; f<8; f++) { board[0][f] = 'b'+back[f]; board[1][f] = 'bP'; board[6][f] = 'wP'; board[7][f] = 'w'+back[f]; }
  chess = { board, turn: 'w', selected: null, legal: [], over: false, last: null };
  chessRender();
  chessStatus.textContent = 'Белые: ваш ход';
}

function inBounds(r,c){ return r>=0 && r<8 && c>=0 && c<8; }
function colorOf(p){ return p ? p[0] : null; }
function typeOf(p){ return p ? p[1] : null; }

function cloneBoard(b){ return b.map(row => row.slice()); }

function findKing(board, color) {
  for (let r=0;r<8;r++) for (let c=0;c<8;c++) if (board[r][c] === color+'K') return {r,c};
  return null;
}

function isSquareAttacked(board, r, c, byColor) {
  // pawns
  const dir = byColor === 'w' ? 1 : -1; // white pawns attack "up" (towards decreasing r? wait)
  // White pawns are on rank 6 moving to decreasing r (toward 0). So white attacks r-1, c+-1 from its position.
  // That means square (r,c) is attacked by white pawn if there's a white pawn at (r+1, c+-1) or (r+1,c+1)
  const pawnRow = r + (byColor === 'w' ? 1 : -1);
  for (const dc of [-1,1]) {
    const rr = pawnRow, cc = c + dc;
    if (inBounds(rr,cc) && board[rr][cc] === byColor+'P') return true;
  }
  // knights
  const kn = [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]];
  for (const [dr,dc] of kn){ const rr=r+dr, cc=c+dc; if(inBounds(rr,cc)&&board[rr][cc]===byColor+'N') return true; }
  // king
  for (let dr=-1;dr<=1;dr++) for (let dc=-1;dc<=1;dc++){ if(!dr&&!dc) continue; const rr=r+dr,cc=c+dc; if(inBounds(rr,cc)&&board[rr][cc]===byColor+'K') return true; }
  // sliders
  const dirsB = [[-1,-1],[-1,1],[1,-1],[1,1]];
  const dirsR = [[-1,0],[1,0],[0,-1],[0,1]];
  for (const [dr,dc] of dirsB) {
    let rr=r+dr, cc=c+dc;
    while(inBounds(rr,cc)){ const p=board[rr][cc]; if(p){ if(colorOf(p)===byColor && (typeOf(p)==='B'||typeOf(p)==='Q')) return true; break; } rr+=dr; cc+=dc; }
  }
  for (const [dr,dc] of dirsR) {
    let rr=r+dr, cc=c+dc;
    while(inBounds(rr,cc)){ const p=board[rr][cc]; if(p){ if(colorOf(p)===byColor && (typeOf(p)==='R'||typeOf(p)==='Q')) return true; break; } rr+=dr; cc+=dc; }
  }
  return false;
}

function inCheck(board, color) {
  const k = findKing(board, color);
  if (!k) return false;
  return isSquareAttacked(board, k.r, k.c, color === 'w' ? 'b' : 'w');
}

function pseudoMoves(board, r, c) {
  const p = board[r][c];
  if (!p) return [];
  const color = colorOf(p), type = typeOf(p);
  const moves = [];
  const add = (rr,cc) => {
    if (!inBounds(rr,cc)) return false;
    const t = board[rr][cc];
    if (!t) { moves.push({r:rr,c:cc,capture:false}); return true; }
    if (colorOf(t) !== color) moves.push({r:rr,c:cc,capture:true});
    return false;
  };
  if (type === 'P') {
    const dir = color === 'w' ? -1 : 1;
    const startRank = color === 'w' ? 6 : 1;
    if (inBounds(r+dir,c) && !board[r+dir][c]) {
      moves.push({r:r+dir,c, capture:false});
      if (r === startRank && !board[r+2*dir][c]) moves.push({r:r+2*dir,c,capture:false});
    }
    for (const dc of [-1,1]) {
      const rr=r+dir, cc=c+dc;
      if (inBounds(rr,cc) && board[rr][cc] && colorOf(board[rr][cc]) !== color) moves.push({r:rr,c:cc,capture:true});
    }
    return moves;
  }
  if (type === 'N') {
    [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]].forEach(([dr,dc])=>add(r+dr,c+dc));
    return moves;
  }
  if (type === 'K') {
    for (let dr=-1;dr<=1;dr++) for (let dc=-1;dc<=1;dc++){ if(dr||dc) add(r+dr,c+dc); }
    return moves;
  }
  const dirs = [];
  if (type==='B'||type==='Q') dirs.push([-1,-1],[-1,1],[1,-1],[1,1]);
  if (type==='R'||type==='Q') dirs.push([-1,0],[1,0],[0,-1],[0,1]);
  for (const [dr,dc] of dirs) {
    let rr=r+dr, cc=c+dc;
    while(inBounds(rr,cc)) {
      const t = board[rr][cc];
      if (!t) { moves.push({r:rr,c:cc,capture:false}); rr+=dr; cc+=dc; continue; }
      if (colorOf(t)!==color) moves.push({r:rr,c:cc,capture:true});
      break;
    }
  }
  return moves;
}

function legalMoves(board, r, c) {
  const p = board[r][c];
  if (!p) return [];
  const color = colorOf(p);
  const moves = pseudoMoves(board, r, c).filter(m => {
    const b2 = cloneBoard(board);
    b2[m.r][m.c] = b2[r][c];
    b2[r][c] = null;
    // auto-promote to queen
    if (typeOf(b2[m.r][m.c]) === 'P' && (m.r === 0 || m.r === 7)) b2[m.r][m.c] = color + 'Q';
    return !inCheck(b2, color);
  });
  return moves;
}

function allLegalMoves(board, color) {
  const res = [];
  for (let r=0;r<8;r++) for (let c=0;c<8;c++) {
    if (colorOf(board[r][c]) === color) {
      const ms = legalMoves(board, r, c);
      for (const m of ms) res.push({ from:{r,c}, to:m });
    }
  }
  return res;
}

function makeMove(move) {
  const {from,to} = move;
  const p = chess.board[from.r][from.c];
  chess.board[to.r][to.c] = p;
  chess.board[from.r][from.c] = null;
  // promotion
  if (typeOf(p) === 'P' && (to.r === 0 || to.r === 7)) chess.board[to.r][to.c] = colorOf(p) + 'Q';
  chess.last = { from, to };
  chess.turn = chess.turn === 'w' ? 'b' : 'w';
}

function chessCheckGameEnd() {
  const moves = allLegalMoves(chess.board, chess.turn);
  if (moves.length === 0) {
    if (inCheck(chess.board, chess.turn)) {
      chess.over = true;
      chessStatus.textContent = chess.turn === 'w' ? 'Мат. Бот победил.' : 'Мат! Вы победили! 🎉';
    } else {
      chess.over = true;
      chessStatus.textContent = 'Пат. Ничья.';
    }
    return true;
  }
  if (inCheck(chess.board, chess.turn)) {
    chessStatus.textContent = (chess.turn === 'w' ? 'Белые' : 'Чёрные') + ': шах! Ваш ход';
  } else {
    chessStatus.textContent = chess.turn === 'w' ? 'Белые: ваш ход' : 'Ход бота...';
  }
  return false;
}

function chessBotMove() {
  if (chess.over || chess.turn !== 'b') return;
  const moves = allLegalMoves(chess.board, 'b');
  if (moves.length === 0) { chessCheckGameEnd(); chessRender(); return; }
  // prefer captures, then center, slight randomness
  const scored = moves.map(m => {
    let s = Math.random() * 2;
    const target = chess.board[m.to.r][m.to.c];
    if (target) {
      const vals = {P:1,N:3,B:3,R:5,Q:9,K:100};
      s += (vals[typeOf(target)] || 0) * 10;
    }
    // avoid moving into attacked square naively
    const b2 = cloneBoard(chess.board);
    b2[m.to.r][m.to.c] = b2[m.from.r][m.from.c]; b2[m.from.r][m.from.c] = null;
    if (isSquareAttacked(b2, m.to.r, m.to.c, 'w')) s -= 2;
    // small bonus for developing
    if (typeOf(chess.board[m.from.r][m.from.c]) !== 'P') s += 0.3;
    return {m,s};
  });
  scored.sort((a,b)=>b.s-a.s);
  const pick = scored[0].m;
  makeMove(pick);
  chessCheckGameEnd();
  chessRender();
}

function chessRender() {
  chessBoardEl.innerHTML = '';
  for (let r=0;r<8;r++) for (let c=0;c<8;c++) {
    const sq = document.createElement('div');
    sq.className = 'chess-sq ' + (((r+c)%2===0) ? 'light' : 'dark');
    sq.dataset.r = r; sq.dataset.c = c;
    const p = chess.board[r][c];
    if (p) {
      const span = document.createElement('span');
      span.className = 'chess-piece';
      span.textContent = PIECES[p] || p;
      sq.appendChild(span);
    }
    if (chess.selected && chess.selected.r===r && chess.selected.c===c) sq.classList.add('selected');
    if (chess.last && ((chess.last.from.r===r && chess.last.from.c===c) || (chess.last.to.r===r && chess.last.to.c===c))) sq.classList.add('last');
    const isLegal = chess.legal.some(m => m.r===r && m.c===c);
    if (isLegal) {
      if (chess.board[r][c]) sq.classList.add('capture'); else sq.classList.add('move');
    }
    sq.addEventListener('click', () => onChessClick(r,c));
    chessBoardEl.appendChild(sq);
  }
}

function onChessClick(r,c) {
  if (chess.over || chess.turn !== 'w') return;
  const p = chess.board[r][c];
  const isLegalTarget = chess.legal.some(m => m.r===r && m.c===c);
  if (chess.selected && isLegalTarget) {
    makeMove({ from: chess.selected, to: {r,c} });
    chess.selected = null; chess.legal = [];
    chessRender();
    if (!chessCheckGameEnd()) {
      setTimeout(() => { chessBotMove(); }, 350);
    }
    return;
  }
  if (p && colorOf(p) === 'w') {
    chess.selected = {r,c};
    chess.legal = legalMoves(chess.board, r, c);
    chessRender();
  } else {
    chess.selected = null; chess.legal = [];
    chessRender();
  }
}

chessRestart.addEventListener('click', chessInit);
chessInit();


/* =========================
   RENDER LOOP / RESIZE
   ========================= */
function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}
window.addEventListener('resize', onResize);

renderer.setAnimationLoop((now) => {
  updateCameraAnim(now);
  controls.update();
  // subtle pulse for screen glow
  screenGlow.intensity = screenGlowBase + Math.sin(now * 0.0015) * 0.25;
  renderer.render(scene, camera);
});

// cleanup temp files note: main2-5 were merged into main.js
console.log('3D room v4 loaded');
