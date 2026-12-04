import * as THREE from './vendor/three.module.js';
import { createCharacter } from './character.js?v=award4';
import { createBottleScene } from './bottles.js?v=bottles2';

const stage = document.querySelector('#stage');
const startButton = document.querySelector('#start-ar');
const previewButton = document.querySelector('#preview');
const exitButton = document.querySelector('#exit-mode');
const status = document.querySelector('#status');
const blessing = document.querySelector('#blessing');
const actionButtons = [...document.querySelectorAll('[data-action]')];
const arLabel = document.querySelector('.scene-ar-label');
const captureButton = document.querySelector('#capture-ar');
const photoSheet = document.querySelector('#photo-sheet');
const photoImage = document.querySelector('#photo-image');
const photoSave = document.querySelector('#photo-save');
const photoClose = document.querySelector('#photo-close');

const actions = {
  wave: { duration: 2.3, label: '鳖仔仔在跟你打招呼' },
  dance: { duration: 3.5, label: '鳖仔仔跳起舞了' },
  bless: { duration: 4.2, label: '鳖仔仔送来一份祝福' },
  highfive: { duration: 1.26, label: '好掂！击个掌' },
  cheer: { duration: 2.15, label: '举杯庆祝，好掂！' },
};
const names = ['wave', 'dance', 'bless'];
const blessings = ['顺顺利利，掂过碌蔗！', '日日开心，万事都掂！', '好事成双，福气满满！'];
const targetURL = new URL('./assets/target.mind?v=bottles1', import.meta.url);
const fallbackTargetURL = new URL('./assets/target.png', import.meta.url);
const posterTargetURL = new URL('./assets/poster-target.jpg', import.meta.url);
const posterIndex = 1;
const bottleIndex = 2;
const bottleTargetURL = new URL('./assets/bottle-target.jpg', import.meta.url);
const bottleLabels = { drum: '敲鼓', rest: '伸懒腰', bless: '送祝福' };
const bottleHint = '点瓶子播放 · 单指转动 · 双指缩放';
const scanTargetHint = '对准徽章卡、冠军角色或三瓶海报';

let mode = 'home';
let tracking = 'searching';
let nextAction = 0;
let nextBlessing = 0;
let currentAction = 'idle';
let currentHand = 'armRight';
let photoURL;
let actionStart = 0;
let statusTimer;
let session;
let renderer;
const view = { yaw: -0.14, pitch: 0, zoom: 1 };
const goal = { ...view };
const pointers = new Map();
let gesture;
let previousFrame = performance.now();
const startedAt = performance.now();
const seconds = () => (performance.now() - startedAt) / 1000;
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
const appleMobile = /iPhone|iPad|iPod/i.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const ray = new THREE.Raycaster();
const cursor = new THREE.Vector2();
const previewScene = new THREE.Scene();
const previewCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 30);
const arScene = new THREE.Scene();
const arCamera = new THREE.PerspectiveCamera();
const marker = new THREE.Group();
const poseMatrix = new THREE.Matrix4();
const posePosition = new THREE.Vector3();
const poseRotation = new THREE.Quaternion();
const poseScale = new THREE.Vector3();
const scanHint = '单指转动 · 双指缩放 · 轻点互动';
const portal = new THREE.Group();
const modelPlacement = new THREE.Group();
const character = createCharacter();

function lightScene(scene) {
  const sky = new THREE.HemisphereLight(0xfef9eb, 0x6d827e, 2.45);
  const key = new THREE.DirectionalLight(0xffefd4, 2.5);
  key.position.set(-3, 4, 5);
  const rim = new THREE.DirectionalLight(0xdaf7ff, 1.65);
  rim.position.set(3, 2.2, -4);
  scene.add(sky, key, rim);
}
lightScene(previewScene);
lightScene(arScene);
previewScene.add(modelPlacement);
modelPlacement.add(character.root);
arScene.add(marker);
const bottleScene = createBottleScene();
marker.add(portal, bottleScene.root);
marker.visible = false;

function makePlatform() {
  const base = new THREE.Group();
  const jade = new THREE.MeshStandardMaterial({ color: 0x28574d, roughness: 0.72 });
  const top = new THREE.MeshStandardMaterial({ color: 0x54867a, roughness: 0.74 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xc59a58, metalness: 0.4, roughness: 0.37 });
  const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.77, 0.10, 64), [jade, top, jade]);
  stone.position.y = -0.056;
  base.add(stone);
  for (const [radius, y, thickness] of [[0.821, -0.023, 0.011], [0.69, -0.004, 0.005]]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(radius, thickness, 8, 64), gold);
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = y;
    base.add(rim);
  }
  const textureCanvas = document.createElement('canvas');
  textureCanvas.width = textureCanvas.height = 64;
  const ctx = textureCanvas.getContext('2d');
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 31);
  gradient.addColorStop(0, 'rgba(11,34,29,.59)');
  gradient.addColorStop(.55, 'rgba(11,34,29,.32)');
  gradient.addColorStop(1, 'rgba(11,34,29,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.45, 1.07),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(textureCanvas), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.002, 0.1);
  base.add(shadow);
  return base;
}
const platform = makePlatform();
modelPlacement.add(platform);

const portalImage = new THREE.TextureLoader().load('./assets/background.jpg');
portalImage.colorSpace = THREE.SRGBColorSpace;
portalImage.anisotropy = 4;
const portrait = new THREE.Mesh(
  new THREE.PlaneGeometry(1.18, 1.574),
  new THREE.MeshBasicMaterial({ map: portalImage, toneMapped: false, side: THREE.DoubleSide }),
);
portrait.position.z = 0.013;
const portraitFrame = new THREE.Mesh(
  new THREE.BoxGeometry(1.225, 1.617, 0.025),
  new THREE.MeshBasicMaterial({ color: 0xc8aa74, toneMapped: false }),
);
portraitFrame.position.z = -0.006;
const backdrop = new THREE.Group();
backdrop.add(portraitFrame, portrait);
portal.add(backdrop);

function setStatus(message, temporary = false) {
  clearTimeout(statusTimer);
  status.textContent = message;
  if (temporary) {
    statusTimer = setTimeout(() => {
      if (mode === 'ar') status.textContent = marker.visible ? (session?.targetIndex === posterIndex ? '点奖杯举杯庆祝' : scanHint) : scanTargetHint;
      else status.textContent = mode === 'preview' ? scanHint : '';
    }, 3700);
  }
}

function setTracking(value) {
  tracking = value;
  document.body.dataset.tracking = value;
  marker.visible = mode === 'ar' && value === 'found';
  if (mode === 'ar' && !marker.visible) clearGesture();
  const poster = marker.visible && session?.targetIndex === posterIndex;
  const bottles = marker.visible && session?.targetIndex === bottleIndex;
  portal.visible = !bottles;
  backdrop.visible = !poster;
  if (!bottles) bottleScene.root.visible = false;
  document.body.dataset.target = bottles ? 'bottles' : poster ? 'poster' : marker.visible ? 'badge' : '';
  arLabel.textContent = bottles ? '三瓶鳖仔仔' : poster ? '冠军登场' : marker.visible ? '徽章 AR' : '实物 AR';
  captureButton.disabled = !marker.visible || (session?.targetIndex === bottleIndex && !bottleScene.root.visible);
  for (const button of actionButtons) {
    button.disabled = (mode === 'ar' && !marker.visible)
      || (button.dataset.action === 'cheer' && !(poster && session.awardReady));
  }
}

function resetAction() {
  currentAction = 'idle';
  for (const button of actionButtons) button.setAttribute('aria-pressed', 'false');
  blessing.hidden = true;
  blessing.classList.remove('visible');
}

function updateMode(nextMode) {
  closePhoto(false);
  mode = nextMode;
  document.body.dataset.mode = mode;
  document.body.dataset.state = 'ready';
  resetAction();
  nextAction = 0;
  modelPlacement.scale.setScalar(mode === 'ar' ? 0.49 : 1);
  modelPlacement.position.set(0, mode === 'ar' ? -0.49 : 0, mode === 'ar' ? 0.17 : 0);
  modelPlacement.rotation.set(0, -0.14, 0, 'YXZ');
  (mode === 'ar' ? portal : previewScene).add(modelPlacement);
  setTracking('searching');
  clearGesture();
  Object.assign(view, { yaw: -0.14, pitch: 0, zoom: 1 });
  Object.assign(goal, view);
  resize();
}

function animateAction(name, hand = 'armRight') {
  if (!actions[name] || mode === 'home' || (mode === 'ar' && tracking !== 'found')) return;
  if (name === 'cheer' && !(session?.targetIndex === posterIndex && session.awardReady)) return;
  if (name === 'highfive' && session?.targetIndex === posterIndex) hand = 'armRight';
  resetAction();
  currentAction = name;
  currentHand = hand;
  actionStart = seconds();
  if (names.includes(name)) nextAction = (names.indexOf(name) + 1) % names.length;
  actionButtons.find(button => button.dataset.action === name)?.setAttribute('aria-pressed', 'true');
  setStatus(actions[name].label, true);
  if (name === 'bless') {
    const phrase = blessings[nextBlessing++ % blessings.length];
    const text = blessing.querySelector('[data-blessing-text]') ?? blessing;
    text.textContent = phrase;
    blessing.hidden = false;
    blessing.classList.add('visible');
  }
}

function resize() {
  if (!renderer) return;
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  if (!width || !height) return;
  renderer.setSize(width, height, false);
  const aspect = width / height;
  const span = Math.max(mode === 'home' ? 2.65 : 3.15, 2.34 / aspect);
  previewCamera.left = -span * aspect / 2;
  previewCamera.right = span * aspect / 2;
  previewCamera.top = span / 2;
  previewCamera.bottom = -span / 2;
  previewCamera.updateProjectionMatrix();
  previewCamera.position.set(0, mode === 'home' ? 1.56 : 1.72, 5);
  previewCamera.lookAt(0, mode === 'home' ? 0.99 : 0.91, 0);
  if (mode === 'ar' && session?.projection) updateCameraFit(session, width, height);
}

function updateCameraFit(active, width, height) {
  const videoWidth = active.video.videoWidth;
  const videoHeight = active.video.videoHeight;
  const cover = Math.max(width / videoWidth, height / videoHeight);
  const zoom = new THREE.Matrix4().makeScale(videoWidth * cover / width, videoHeight * cover / height, 1);
  arCamera.projectionMatrix.multiplyMatrices(zoom, active.projection);
  arCamera.projectionMatrixInverse.copy(arCamera.projectionMatrix).invert();
}

function render(now) {
  const dt = Math.min(0.05, Math.max(0, (now - previousFrame) / 1000));
  previousFrame = now;
  const ease = 1 - Math.exp(-22 * dt);
  view.yaw = THREE.MathUtils.lerp(view.yaw, goal.yaw, ease);
  view.pitch = THREE.MathUtils.lerp(view.pitch, goal.pitch, ease);
  view.zoom = THREE.MathUtils.lerp(view.zoom, goal.zoom, ease);
  modelPlacement.rotation.set(view.pitch + (mode === 'ar' ? 0.025 : 0), view.yaw, 0, 'YXZ');
  const poster = mode === 'ar' && session?.targetIndex === posterIndex;
  modelPlacement.scale.setScalar(view.zoom * (poster ? 0.32 : mode === 'ar' ? 0.49 : 1));
  const time = (now - startedAt) / 1000;
  const elapsed = time - actionStart;
  if (currentAction !== 'idle' && elapsed >= actions[currentAction].duration) resetAction();
  const awardAge = poster && session.awardAt !== undefined
    ? (motionPreference.matches ? 2.7 : Math.max(0, time - session.awardAt)) : null;
  character.animate(motionPreference.matches && currentAction === 'idle' ? 0 : time, currentAction, elapsed, currentHand, awardAge);
  if (mode === 'ar') {
    if (marker.visible) {
      marker.position.lerp(posePosition, 1 - Math.exp(-15 * dt));
      marker.quaternion.slerp(poseRotation, 1 - Math.exp(-12 * dt));
      marker.scale.lerp(poseScale, 1 - Math.exp(-15 * dt));
      const age = Math.max(0, time - session.foundAt);
      const lift = motionPreference.matches ? 1 : 1 - Math.pow(1 - Math.min(age / 0.42, 1), 3);
      portal.scale.setScalar(0.86 + 0.14 * lift);
      if (bottleScene.root.visible) {
        bottleScene.root.scale.setScalar(view.zoom);
        bottleScene.root.rotation.set(view.pitch, view.yaw + 0.14, 0, 'YXZ');
        bottleScene.animate(now, motionPreference.matches);
      }
    }
    renderer.render(arScene, arCamera);
  } else {
    renderer.render(previewScene, previewCamera);
  }
}

function makeVideo() {
  const video = document.createElement('video');
  video.className = 'ar-camera-feed';
  video.defaultMuted = true;
  video.muted = true;
  video.autoplay = true;
  video.playsInline = true;
  video.setAttribute('webkit-playsinline', '');
  video.setAttribute('aria-hidden', 'true');
  Object.assign(video.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', objectFit: 'cover', zIndex: '0', pointerEvents: 'none' });
  stage.prepend(video);
  return video;
}

function stopSession() {
  const active = session;
  session = null;
  if (!active) return;
  active.abort.abort();
  active.controller?.stopProcessVideo();
  // An in-progress tracking frame can finish before its worker is disposed.
  if (active.controller) setTimeout(() => active.controller.dispose(), 160);
  for (const track of active.video.srcObject?.getTracks() ?? []) track.stop();
  active.video.srcObject = null;
  active.video.remove();
}

function closeMode() {
  stopSession();
  updateMode('home');
  setStatus('');
}

async function getTarget(Compiler, signal) {
  const response = await fetch(targetURL, { signal });
  if (response.ok && !response.headers.get('content-type')?.includes('text/html')) return response.arrayBuffer();
  const images = await Promise.all([fallbackTargetURL, posterTargetURL, bottleTargetURL].map(async url => {
    const image = new Image();
    image.src = url.href;
    await image.decode();
    return image;
  }));
  ensureActive(signal);
  const compiler = new Compiler();
  await compiler.compileImageTargets(images, progress => {
    if (!signal.aborted) setStatus('正在准备图案识别 · ' + Math.round(progress) + '%');
  });
  ensureActive(signal);
  return compiler.exportData();
}

function ensureActive(signal) {
  if (signal.aborted) throw new DOMException('Scan stopped', 'AbortError');
}

function startVideo(video, signal) {
  ensureActive(signal);
  return new Promise((resolve, reject) => {
    const finish = error => {
      clearInterval(poll);
      clearTimeout(timeout);
      signal.removeEventListener('abort', onAbort);
      if (error) reject(error);
      else resolve();
    };
    const onAbort = () => finish(new DOMException('Scan stopped', 'AbortError'));
    const checkFrame = () => {
      if (video.videoWidth && video.videoHeight && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) finish();
    };
    const poll = setInterval(checkFrame, 60);
    const timeout = setTimeout(() => finish(new DOMException('No camera frame', 'TimeoutError')), 12000);
    signal.addEventListener('abort', onAbort, { once: true });
    Promise.resolve(video.play()).catch(finish);
    checkFrame();
  });
}

function cameraError(error, phase) {
  if (error?.name === 'NotAllowedError') return '请在浏览器的网站设置里允许本页使用摄像头，然后再点「开始扫描」。';
  if (error?.name === 'TimeoutError') return '摄像头没有送出画面，请用 Safari 重新打开页面后再试。';
  if (phase === 'tracking') return '摄像头已打开，但识别启动失败。请刷新网页重试。';
  if (error?.name === 'NotFoundError') return '没有找到摄像头，可以先打开 3D 预览。';
  if (error?.name === 'NotReadableError') return '摄像头暂时无法使用，关闭占用摄像头的应用后再试。';
  return 'AR 启动失败，请刷新网页重试，也可以先打开 3D 预览。';
}

async function startAR() {
  if (mode === 'ar') return;
  if (!renderer) {
    setStatus('需要支持 WebGL 的浏览器，请使用 Safari、Chrome 或 Edge。');
    return;
  }
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    setStatus('请在 Safari 打开 HTTPS 扫描页。若出现证书提示，回设置页完成证书信任。');
    return;
  }

  updateMode('ar');
  document.body.dataset.state = 'loading';
  setStatus('正在打开摄像头…');
  const active = { abort: new AbortController(), video: makeVideo(), foundAt: 0 };
  session = active;
  const { signal } = active.abort;
  const abortIfStopped = () => ensureActive(signal);
  let phase = 'camera';

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: {
      facingMode: { ideal: 'environment' }, width: { ideal: appleMobile ? 720 : 960 }, height: { ideal: appleMobile ? 540 : 720 },
    } });
    if (signal.aborted) for (const track of stream.getTracks()) track.stop();
    abortIfStopped();
    active.video.srcObject = stream;
    await startVideo(active.video, signal);
    abortIfStopped();
    active.video.width = active.video.videoWidth;
    active.video.height = active.video.videoHeight;

    phase = 'tracking';
    setStatus('正在准备徽章和海报识别…');
    const { Controller, Compiler } = await import('./vendor/mindar-image.prod.js');
    abortIfStopped();
    const buffer = await getTarget(Compiler, signal);
    abortIfStopped();
    let offsets;
    character.loadAward().then(() => {
      if (signal.aborted) return;
      active.awardReady = true;
      if (active.targetIndex === posterIndex) announceAward(active);
    }).catch(error => {
      if (signal.aborted) return;
      active.awardFailed = true;
      if (active.targetIndex === posterIndex) setStatus('皇冠和奖杯暂未加载，请重新打开扫描。');
      console.error('Award props failed to load', error);
    });
    active.controller = new Controller({
      inputWidth: active.video.videoWidth,
      inputHeight: active.video.videoHeight,
      maxTrack: 1,
      warmupTolerance: 5,
      missTolerance: 8,
      onUpdate({ type, targetIndex, worldMatrix }) {
        if (signal.aborted || type !== 'updateMatrix' || !offsets?.[targetIndex]) return;
        if (!worldMatrix) {
          if (active.targetIndex === targetIndex) {
            active.targetIndex = undefined;
            resetAction();
            setTracking('searching');
            setStatus(scanTargetHint);
          }
          return;
        }
        poseMatrix.fromArray(worldMatrix).multiply(offsets[targetIndex]).decompose(posePosition, poseRotation, poseScale);
        poseRotation.normalize();
        // Preserve uniform target scale when the estimated transform has mild shear.
        poseScale.setScalar((poseScale.x + poseScale.y + poseScale.z) / 3);
        if (active.targetIndex !== targetIndex || tracking !== 'found') {
          if (tracking === 'found') {
            resetAction();
            clearGesture();
          }
          active.targetIndex = targetIndex;
          marker.position.copy(posePosition);
          marker.quaternion.copy(poseRotation);
          marker.scale.copy(poseScale);
          active.foundAt = seconds();
          modelPlacement.position.set(targetIndex === posterIndex ? 0.16 : 0, -0.49, 0.17);
          setTracking('found');
          if (targetIndex === bottleIndex) showBottles(active);
          else if (targetIndex === posterIndex) announceAward(active);
          else setStatus(scanHint);
        }
      },
    });
    const { dimensions } = active.controller.addImageTargetsFromBuffer(buffer);
    if (dimensions.length !== 3) throw new Error('Three image targets are required.');
    offsets = dimensions.map(([width, height]) => new THREE.Matrix4().makeScale(width, width, width).setPosition(width / 2, height / 2, 0));
    active.projection = new THREE.Matrix4().fromArray(active.controller.getProjectionMatrix());
    resize();
    active.controller.dummyRun(active.video);
    active.controller.processVideo(active.video);
    document.body.dataset.state = 'ready';
    setStatus(scanTargetHint);
  } catch (error) {
    if (signal.aborted) return;
    console.error('AR initialization failed', error);
    closeMode();
    setStatus(cameraError(error, phase));
  }
}

async function showBottles(active) {
  setStatus('正在加载三瓶动画…');
  try {
    await bottleScene.load();
    if (session !== active || active.targetIndex !== bottleIndex) return;
    bottleScene.show(performance.now());
    setTracking('found');
    setStatus(bottleHint);
  } catch (error) {
    if (session !== active || active.targetIndex !== bottleIndex) return;
    console.error('Bottle scene failed to load', error);
    setStatus('三瓶动画未加载成功，请移开镜头再扫一次。');
  }
}

function replayBottle(role) {
  if (!role || session?.targetIndex !== bottleIndex) return;
  if (bottleScene.restart(role, performance.now())) setStatus(bottleLabels[role] + ' · ' + bottleHint);
}

function aimRay(event) {
  const bounds = stage.getBoundingClientRect();
  cursor.set(
    ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
    -((event.clientY - bounds.top) / bounds.height) * 2 + 1,
  );
  ray.setFromCamera(cursor, mode === 'ar' ? arCamera : previewCamera);
}

function announceAward(active) {
  if (active.awardReady) {
    const firstAppearance = active.awardAt === undefined;
    if (firstAppearance) active.awardAt = seconds();
    setTracking('found');
    setStatus(firstAppearance ? '冠军鳖仔仔登场！' : '点奖杯举杯庆祝', firstAppearance);
  } else {
    setStatus(active.awardFailed ? '皇冠和奖杯暂未加载，请重新打开扫描。' : '正在准备皇冠和奖杯…');
  }
}

function pickCharacter(event) {
  aimRay(event);
  for (const hit of ray.intersectObject(character.root, true)) {
    let object = hit.object;
    let hand;
    let trophy = false;
    while (object && object !== character.root && object.visible) {
      hand ||= object.userData.highFiveHand;
      trophy ||= !!object.userData.awardTrophy;
      object = object.parent;
    }
    if (object === character.root) return { hand, trophy };
  }
  return null;
}

function closePhoto(restoreFocus = true) {
  if (!photoSheet.hasAttribute('open')) return;
  if (typeof photoSheet.close === 'function') photoSheet.close();
  else photoSheet.removeAttribute('open');
  clearPhoto();
  if (restoreFocus && !captureButton.disabled) captureButton.focus();
}

function clearPhoto() {
  if (photoURL) URL.revokeObjectURL(photoURL);
  photoURL = undefined;
  photoImage.removeAttribute('src');
  photoSave.removeAttribute('href');
}

async function captureAR() {
  const active = session;
  const video = active?.video;
  if (!marker.visible || !video?.videoWidth || captureButton.disabled || photoSheet.hasAttribute('open')) return;
  captureButton.disabled = true;
  try {
    const { clientWidth: width, clientHeight: height } = stage;
    const output = document.createElement('canvas');
    const scale = Math.min(window.devicePixelRatio || 1, 1600 / Math.max(width, height));
    output.width = Math.round(width * scale);
    output.height = Math.round(height * scale);
    const ctx = output.getContext('2d');
    const cover = Math.max(output.width / video.videoWidth, output.height / video.videoHeight);
    const frameWidth = video.videoWidth * cover;
    const frameHeight = video.videoHeight * cover;
    ctx.drawImage(video, (output.width - frameWidth) / 2, (output.height - frameHeight) / 2, frameWidth, frameHeight);
    renderer.render(arScene, arCamera);
    ctx.drawImage(renderer.domElement, 0, 0, output.width, output.height);
    const blob = await new Promise(resolve => output.toBlob(resolve, 'image/jpeg', 0.91));
    if (active !== session) return;
    if (!blob) throw new Error('Photo encoding failed');
    photoURL = URL.createObjectURL(blob);
    photoImage.src = photoURL;
    photoSave.href = photoURL;
    photoSave.download = '鳖仔仔-AR合影.jpg';
    if (typeof photoSheet.showModal === 'function') photoSheet.showModal();
    else photoSheet.setAttribute('open', '');
  } catch (error) {
    clearPhoto();
    if (active === session) setStatus('合影暂未生成，点「合影」再试一次。', true);
    console.error('AR photo failed', error);
  } finally {
    captureButton.disabled = !marker.visible || (session?.targetIndex === bottleIndex && !bottleScene.root.visible);
  }
}

captureButton.addEventListener('click', captureAR);
photoClose.addEventListener('click', () => closePhoto());
photoSheet.addEventListener('close', () => { if (!photoSheet.hasAttribute('open')) clearPhoto(); });
startButton.addEventListener('click', startAR);
previewButton.addEventListener('click', () => {
  if (!renderer) return;
  stopSession();
  updateMode('preview');
  setStatus(scanHint);
});
exitButton.addEventListener('click', closeMode);
for (const button of actionButtons) button.addEventListener('click', () => animateAction(button.dataset.action));
function canTransform() {
  return mode === 'preview' || (mode === 'ar' && tracking === 'found' && (session?.targetIndex !== bottleIndex || bottleScene.root.visible));
}

function clearGesture() {
  for (const id of pointers.keys()) {
    if (stage.hasPointerCapture(id)) stage.releasePointerCapture(id);
  }
  pointers.clear();
  gesture = undefined;
}

function startGesture(moved = false) {
  const [first, second] = pointers.values();
  gesture = {
    x: first.x, y: first.y, yaw: goal.yaw, pitch: goal.pitch, zoom: goal.zoom,
    distance: second ? Math.max(1, Math.hypot(first.x - second.x, first.y - second.y)) : 0,
    moved,
  };
}

function setZoom(value) {
  goal.zoom = THREE.MathUtils.clamp(value, 0.55, 1.85);
}

stage.addEventListener('pointerdown', event => {
  if (!renderer || event.button !== 0 || event.target.closest('button, a') || pointers.size >= 2) return;
  if (mode === 'ar' && tracking !== 'found') return;
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  stage.setPointerCapture(event.pointerId);
  startGesture(pointers.size > 1);
});

stage.addEventListener('pointermove', event => {
  if (!pointers.has(event.pointerId) || !gesture) return;
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  const [first, second] = pointers.values();
  if (second) {
    if (canTransform()) setZoom(gesture.zoom * Math.hypot(first.x - second.x, first.y - second.y) / gesture.distance);
    return;
  }
  const dx = first.x - gesture.x;
  const dy = first.y - gesture.y;
  if (Math.hypot(dx, dy) > 7) gesture.moved = true;
  if (gesture.moved && canTransform()) {
    const yaw = gesture.yaw + dx * 0.012;
    goal.yaw = session?.targetIndex === bottleIndex ? THREE.MathUtils.clamp(yaw, -0.82, 0.54) : yaw;
    goal.pitch = THREE.MathUtils.clamp(gesture.pitch + dy * 0.009, -0.55, 0.55);
  }
});

function finishPointer(event, cancelled = false) {
  if (!pointers.has(event.pointerId)) return;
  pointers.delete(event.pointerId);
  if (pointers.size) {
    startGesture(true);
    return;
  }
  const tap = !cancelled && !gesture.moved;
  gesture = undefined;
  if (!tap) return;
  if (session?.targetIndex === bottleIndex) {
    aimRay(event);
    replayBottle(bottleScene.pick(ray));
    return;
  }
  const hit = pickCharacter(event);
  if (!hit) return;
  if (mode === 'home') updateMode('preview');
  if (hit.trophy) animateAction('cheer');
  else if (hit.hand) animateAction('highfive', hit.hand);
  else animateAction(names[nextAction]);
}

stage.addEventListener('pointerup', event => finishPointer(event));
stage.addEventListener('pointercancel', event => finishPointer(event, true));
stage.addEventListener('lostpointercapture', event => finishPointer(event, true));
stage.addEventListener('wheel', event => {
  if (!canTransform()) return;
  event.preventDefault();
  const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? stage.clientHeight : 1);
  setZoom(goal.zoom * Math.exp(-delta * 0.001));
}, { passive: false });
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  if (photoSheet.hasAttribute('open')) {
    event.preventDefault();
    closePhoto();
  } else if (mode !== 'home') closeMode();
});
window.addEventListener('pagehide', closeMode);

async function startViewer() {
  startButton.disabled = true;
  previewButton.disabled = true;
  setStatus('正在加载鳖仔仔模型…');
  
  try {
    await character.ready;
  } catch (error) {
    console.error('Character loading failed', error);
    document.body.dataset.state = 'error';
    setStatus('模型加载失败，请从启动器打开网页后刷新重试。');
  }
  
  if (document.body.dataset.state !== 'error') {
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, appleMobile ? 1.35 : 1.75));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.98;
      renderer.setClearColor(0x000000, 0);
      renderer.domElement.className = 'model-canvas';
      renderer.domElement.setAttribute('aria-hidden', 'true');
      Object.assign(renderer.domElement.style, { position: 'absolute', inset: '0', zIndex: '1', width: '100%', height: '100%', pointerEvents: 'none' });
      stage.append(renderer.domElement);
      new ResizeObserver(resize).observe(stage);
      updateMode('home');
      renderer.setAnimationLoop(render);
      setStatus('');
      startButton.disabled = false;
      previewButton.disabled = false;
      if (!appleMobile && new URL(location.href).searchParams.get('scan') === '1') void startAR();
    } catch (error) {
      console.error('WebGL initialization failed', error);
      document.body.dataset.state = 'error';
      setStatus('3D 预览需要支持 WebGL 的浏览器。');
    }
  }
}

void startViewer();
