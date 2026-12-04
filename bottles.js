import * as THREE from './vendor/three.module.js';

const aspect = 4961 / 3508;
const targetCenterY = (0.29 + 0.70) / 2;
const roles = ['drum', 'rest', 'bless'];
const mediaURL = name => new URL('./assets/bottles-' + name, import.meta.url);

export function createBottleScene() {
  const root = new THREE.Group();
  root.name = '三瓶海报';
  root.visible = false;
  const layers = new Map();
  let loading;
  let bottleMask;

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

    root.add(mesh);

    const ends = [];
    let duration = 0;
    for (const delay of layout.durations ?? []) {
      duration += delay;
      ends.push(duration);
    }
    layers.set(name, { mesh, setFrame, ends, duration, startedAt: null, origin: mesh.position.clone() });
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
        const depth = [-0.21, 0.022, 0.028, 0.20][order];
        makeLayer(name, layout[name], images[index], depth, order);
        if (name === 'labels') {
          const image = images[index];
          const canvas = document.createElement('canvas');
          canvas.width = image.naturalWidth;
          canvas.height = image.naturalHeight;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(image, 0, 0);
          bottleMask = ctx.getImageData(0, 0, canvas.width, canvas.height);
        }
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
    for (const [name, layer] of layers) {
      if (!layer.setFrame) continue;
      layer.startedAt = roles.includes(name) ? null : now;
      layer.setFrame(0);
    }
  }

  function animate(now, still) {
    if (!root.visible) return;
    for (const [name, layer] of layers) {
      const { setFrame, ends, duration, startedAt } = layer;
      if (startedAt === null) continue;
      const character = roles.includes(name);
      const elapsed = Math.max(0, now - startedAt);
      if ((character && name !== 'drum' && elapsed >= duration) || (character && still && elapsed >= duration)) {
        layer.startedAt = null;
        setFrame(0);
        continue;
      }
      const frame = still && !character ? 0 : ends.findIndex(end => elapsed % duration < end);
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
    const hit = ray.intersectObject(layers.get('labels').mesh)[0];
    if (!hit?.uv || !bottleMask) return null;
    const { width, height, data } = bottleMask;
    const x = Math.min(width - 1, Math.floor(hit.uv.x * width));
    const y = Math.min(height - 1, Math.floor((1 - hit.uv.y) * height));
    if (data[(y * width + x) * 4 + 3] < 160) return null;
    return roles[hit.uv.x < 0.324 ? 0 : hit.uv.x < 0.651 ? 1 : 2];
  }

  return { root, load, show, animate, restart, pick };
}
