import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/* =========================
   BASIC SETUP
   ========================= */
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0a12);
scene.fog = new THREE.FogExp2(0x0a0a12, 0.035);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
const DEFAULT_CAM_POS = new THREE.Vector3(0.2, 2.2, 4.6);
const DEFAULT_TARGET = new THREE.Vector3(0, 0.85, 0);
camera.position.copy(DEFAULT_CAM_POS);

const controls = new OrbitControls(camera, canvas);
controls.target.copy(DEFAULT_TARGET);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 2.2;
controls.maxDistance = 7;
controls.maxPolarAngle = Math.PI * 0.49;
controls.minPolarAngle = Math.PI * 0.18;
controls.enablePan = false;

/* =========================
   LIGHTING (dark neon purple/turquoise)
   ========================= */
scene.add(new THREE.AmbientLight(0x8a7aff, 0.35));
const keyLight = new THREE.DirectionalLight(0xfff1dd, 1.1);
keyLight.position.set(2.5, 4.5, 3.5);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
keyLight.shadow.camera.near = 0.5;
keyLight.shadow.camera.far = 15;
keyLight.shadow.camera.left = -4; keyLight.shadow.camera.right = 4;
keyLight.shadow.camera.top = 4; keyLight.shadow.camera.bottom = -4;
scene.add(keyLight);
const purpleLight = new THREE.PointLight(0x8b5cf6, 18, 12);
purpleLight.position.set(-2.8, 2.2, 1.5); scene.add(purpleLight);
const cyanLight = new THREE.PointLight(0x35e0d0, 14, 10);
cyanLight.position.set(2.8, 1.8, 1.2); scene.add(cyanLight);
const rimLight = new THREE.SpotLight(0x7c5cff, 12, 10, Math.PI * 0.35, 0.5, 1);
rimLight.position.set(-1.5, 3.5, -2.5); rimLight.target.position.set(0, 0.8, 0);
scene.add(rimLight); scene.add(rimLight.target);
const screenGlow = new THREE.PointLight(0x7a6dff, 2.5, 3, 2);
screenGlow.position.set(0, 1.25, -0.35); scene.add(screenGlow);

const floorGeo = new THREE.CircleGeometry(6, 64);
const floorMat = new THREE.MeshStandardMaterial({ color: 0x12121a, roughness: 0.95, metalness: 0.1 });
const floor = new THREE.Mesh(floorGeo, floorMat);
floor.rotation.x = -Math.PI / 2; floor.position.y = -0.01; floor.receiveShadow = true; scene.add(floor);
const grid = new THREE.GridHelper(12, 24, 0x3a2a6a, 0x1a1830);
grid.position.y = 0.001; grid.material.transparent = true; grid.material.opacity = 0.25; scene.add(grid);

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
loader.load(
  '../../models/prop/workspace.glb',
  (gltf) => {
    const model = gltf.scene;
    model.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        if (obj.material && obj.material.isMeshStandardMaterial) {
          obj.material.envMapIntensity = 0.6;
          obj.material.needsUpdate = true;
        }
      }
    });
    scene.add(model);

    // Center/ground model
    const box = new THREE.Box3().setFromObject(model);
    const center = box.getCenter(new THREE.Vector3());
    model.position.x -= center.x;
    model.position.z -= center.z;
    model.position.y -= box.min.y;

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
    // screen glow reference
    if (interactables['screen'] && interactables['screen'].meshes.length) {
      screenMesh = interactables['screen'].meshes[0];
      screenMesh.material = screenMesh.material.clone();
      screenMesh.material.emissive = new THREE.Color(0x2a2566);
      screenMesh.material.emissiveIntensity = 0.8;
      screenMesh.material.needsUpdate = true;
      screenMesh.userData._origEmissive = screenMesh.material.emissive.clone();
      screenMesh.userData._origEmissiveIntensity = 0.8;
    }
    // position glow near monitor
    if (interactables['monitor']) {
      const b = new THREE.Box3().setFromObject(interactables['monitor'].root);
      const c = b.getCenter(new THREE.Vector3());
      screenGlow.position.set(c.x, c.y, c.z + 0.3);
    }

    hideLoading();
    showMobileTip();
    console.log('Interactables:', Object.keys(interactables));
  },
  (xhr) => {
    const total = xhr.total || 176740;
    const pct = Math.min(100, Math.round((xhr.loaded / total) * 100));
    loadingFill.style.width = pct + '%';
    loadingPercent.textContent = pct + '%';
  },
  (err) => {
    console.error('GLB load error', err);
    loadingPercent.textContent = 'Ошибка загрузки 3D-модели';
    loadingFill.style.width = '100%';
    loadingFill.style.background = '#ff6b7a';
  }
);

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
    const mat = m.material;
    if (!mat || !mat.emissive) return;
    if (on) {
      mat.emissive.setHex(0x35e0d0);
      mat.emissiveIntensity = 0.35;
    } else {
      mat.emissive.copy(m.userData._origEmissive || new THREE.Color(0x000000));
      mat.emissiveIntensity = m.userData._origEmissiveIntensity ?? 0;
    }
    mat.needsUpdate = true;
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
  screenGlow.intensity = 2.2 + Math.sin(now * 0.0015) * 0.25;
  renderer.render(scene, camera);
});

// cleanup temp files note: main2-5 were merged into main.js
console.log('3D room ready');