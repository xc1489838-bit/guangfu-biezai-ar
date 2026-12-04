import * as THREE from './vendor/three.module.js';

const aspect = 4961 / 3508;
const targetCenterY = (0.29 + 0.70) / 2;
const roles = ['drum', 'rest', 'bless'];
const mediaURL = name => new URL('./assets/bottles-' + name, import.meta.url);

export function createBottleScene() {
  const root = new THREE.Group();
  root.visible = false;
  const layers = new Map();
  let loading;

  function makeLayer(name, layout, image, depth, order) {
    const [left, top, width, height] = layout.rect;
    let texture;
    let setFrame;
    if (layout.frame) {
      const [w, h, cols] = layout.frame;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      texture = new THREE.CanvasTexture(canvas);
      let displayedFrame = -1;
      setFrame = frame => {
        if (frame === displayedFrame) return;
        displayedFrame = frame;
        ctx.clearRect(0, 0, w, h);
        ctx.drawImage(image, (frame % cols) * w, Math.floor(frame / cols) * h, w, h, 0, 0, w, h);
        texture.needsUpdate = true;
      };
      setFrame(0);
    } else {
      texture = new THREE.Texture(image);
      texture.needsUpdate = true;
    }
    texture.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height * aspect),
      new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }));
    mesh.position.set(left + width / 2 - 0.5, (targetCenterY - top - height / 2) * aspect, depth);
    mesh.renderOrder = order;
    mesh.userData.bottleRole = name;
    root.add(mesh);

    const ends = [];
    let duration = 0;
    for (const delay of layout.durations ?? []) {
      duration += delay;
      ends.push(duration);
    }
    layers.set(name, { mesh, setFrame, ends, duration, startedAt: 0, origin: mesh.position.clone() });
  }

  function load() {
    if (!loading) loading = (async () => {
      const response = await fetch(mediaURL('layout.json'));
      if (!response.ok) throw new Error('Bottle scene layout unavailable');
      const layout = await response.json();
      const names = ['hills', 'labels', ...roles, 'foreground'];
      const images = await Promise.all(names.map(async name => {
        const image = new Image();
        image.src = mediaURL(name + '.webp').href;
        await image.decode();
        return image;
      }));
      names.forEach((name, index) => {
        const order = name === 'hills' ? 0 : name === 'labels' ? 1 : name === 'foreground' ? 3 : 2;
        const depth = [-0.002, 0, 0.002, 0.006][order];
        makeLayer(name, layout[name], images[index], depth, order);
      });
    })().catch(error => {
      loading = undefined;
      throw error;
    });
    return loading;
  }

  function restart(name, now) {
    const layer = layers.get(name);
    if (!layer?.setFrame) return false;
    layer.startedAt = now;
    layer.setFrame(0);
    return true;
  }

  function show(now) {
    root.visible = true;
    for (const name of layers.keys()) restart(name, now);
  }

  function animate(now, still) {
    if (!root.visible) return;
    for (const { setFrame, ends, duration, startedAt } of layers.values()) {
      if (!setFrame) continue;
      const elapsed = Math.max(0, now - startedAt);
      const frame = still ? 0 : ends.findIndex(end => elapsed % duration < end);
      setFrame(frame);
    }
    const hills = layers.get('hills');
    const foreground = layers.get('foreground');
    if (still || !hills || !foreground) return;
    hills.mesh.position.y = hills.origin.y + Math.sin(now / 1300) * 0.006;
    foreground.mesh.position.x = foreground.origin.x + Math.sin(now / 1900) * 0.008;
    foreground.mesh.position.y = foreground.origin.y + Math.sin(now / 2400) * 0.004;
  }

  function pick(ray) {
    if (!root.visible) return null;
    const hit = ray.intersectObjects(roles.map(name => layers.get(name).mesh))[0];
    return hit?.object.userData.bottleRole ?? null;
  }

  return { root, load, show, animate, restart, pick };
}
