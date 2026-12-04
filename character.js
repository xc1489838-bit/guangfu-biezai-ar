import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/GLTFLoader.js';

const TAU = Math.PI * 2;
const characterURL = new URL('./assets/character.glb', import.meta.url);
const crownURL = new URL('./assets/crown.glb', import.meta.url);
const trophyURL = new URL('./assets/trophy.glb', import.meta.url);

function sizeProp(scene, length, axis) {
  const bounds = new THREE.Box3().setFromObject(scene);
  const center = bounds.getCenter(new THREE.Vector3());
  center.y = bounds.min.y;
  const group = new THREE.Group();
  group.add(scene);
  scene.position.sub(center);
  group.scale.setScalar(length / bounds.getSize(new THREE.Vector3())[axis]);
  return group;
}

function makeBlessing(figure) {
  const card = new THREE.Group();
  card.visible = false;
  figure.add(card);

  const paper = new THREE.Shape();
  paper.moveTo(-0.195, -0.153);
  paper.lineTo(0.195, -0.153);
  paper.lineTo(0.195, 0.153);
  paper.lineTo(-0.195, 0.153);
  paper.closePath();
  const backing = new THREE.Mesh(new THREE.ExtrudeGeometry(paper, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 3,
  }), new THREE.MeshStandardMaterial({ color: 0xb67b3c, roughness: 0.42, metalness: 0.22 }));
  card.add(backing);

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 408;
  const ink = canvas.getContext('2d');
  const glaze = ink.createLinearGradient(0, 0, 512, 408);
  glaze.addColorStop(0, '#bb4d37');
  glaze.addColorStop(1, '#8c2c21');
  ink.fillStyle = glaze;
  ink.fillRect(0, 0, 512, 408);
  ink.strokeStyle = '#e4b86d';
  ink.lineWidth = 4;
  ink.strokeRect(14, 14, 484, 380);
  ink.lineWidth = 1.5;
  ink.strokeRect(23, 23, 466, 362);
  ink.fillStyle = '#ffe09a';
  ink.textAlign = 'center';
  ink.textBaseline = 'middle';
  ink.font = 'bold 286px KaiTi, STKaiti, "Songti SC", "Microsoft YaHei", serif';
  ink.fillText('福', 256, 220);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.390, 0.306),
    new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  face.position.z = 0.034;
  card.add(face);

  const sparkGeometry = new THREE.OctahedronGeometry(1);
  const sparkMaterial = new THREE.MeshBasicMaterial({ color: 0xf6cc76 });
  const sparks = Array.from({ length: 7 }, () => {
    const spark = new THREE.Mesh(sparkGeometry, sparkMaterial);
    spark.visible = false;
    figure.add(spark);
    return spark;
  });
  return { card, sparks };
}

function pulse(elapsed, duration) {
  return THREE.MathUtils.smoothstep(elapsed, 0, 0.28) *
    (1 - THREE.MathUtils.smoothstep(elapsed, duration - 0.46, duration));
}

function bindPart(scene, name) {
  const object = scene.getObjectByName(name);
  if (!object) throw new Error('鳖崽崽模型缺少部件 ' + name);
  return { object, rest: object.rotation.clone(), scale: object.scale.clone() };
}

function pose(part, x, y, z) {
  part.object.rotation.set(part.rest.x + x, part.rest.y + y, part.rest.z + z, part.rest.order);
}

export function createCharacter() {
  const root = new THREE.Group();
  root.name = '鳖崽崽';
  const figure = new THREE.Group();
  root.add(figure);

  const { card, sparks } = makeBlessing(figure);
  const handOrigin = new THREE.Vector3();
  const trophyOrigin = new THREE.Vector3();
  const trophyGrip = new THREE.Vector3();
  let awards;
  let awardPromise;
  const chest = new THREE.Vector3(0, 0.45, 0.50);
  let rig;
  const ready = new GLTFLoader().loadAsync(characterURL.href).then(({ scene }) => {
    rig = {
      armLeft: bindPart(scene, 'armLeft'),
      armRight: bindPart(scene, 'armRight'),
      legLeft: bindPart(scene, 'legLeft'),
      legRight: bindPart(scene, 'legRight'),
      eyes: [bindPart(scene, 'eyeLeft'), bindPart(scene, 'eyeRight')],
    };

    for (const name of ['armLeft', 'armRight']) {
      const part = rig[name];
      const arm = part.object;
      arm.userData.highFiveHand = name;
      arm.geometry.computeBoundingBox();
      const bounds = arm.geometry.boundingBox;
      part.tip = bounds.getCenter(new THREE.Vector3());
      part.tip.x = arm.position.x < 0 ? bounds.min.x : bounds.max.x;
    }
    const leftArmBounds = rig.armLeft.object.geometry.boundingBox;
    trophyGrip.copy(rig.armLeft.tip);
    trophyGrip.x += 0.025;
    trophyGrip.y = leftArmBounds.min.y + 0.033;
    trophyGrip.z += 0.012;
    const mouth = scene.getObjectByName('mouth');
    if (mouth) {
      const mouthBounds = new THREE.Box3().setFromObject(mouth);
      chest.set(0, Math.max(0.31, mouthBounds.min.y - 0.23), mouthBounds.max.z + 0.18);
    }
    figure.add(scene);
    animate(0);
  });

  function loadAward() {
    if (awardPromise) return awardPromise;
    const loader = new GLTFLoader();
    awardPromise = Promise.all([loader.loadAsync(crownURL.href), loader.loadAsync(trophyURL.href)])
      .then(([crownData, trophyData]) => {
        const crown = sizeProp(crownData.scene, 0.48, 'x');
        const trophy = sizeProp(trophyData.scene, 0.70, 'y');
        trophy.userData.awardTrophy = true;
        crown.visible = false;
        trophy.visible = false;
        figure.add(crown, trophy);
        awards = { crown, trophy };
      })
      .catch(error => {
        awardPromise = undefined;
        throw error;
      });
    return awardPromise;
  }

  function animate(time, action = 'idle', elapsed = 0, hand = 'armRight', awardAge = null) {
    if (!rig) return;
    const wave = action === 'wave' ? pulse(elapsed, 2.3) : 0;
    const dance = action === 'dance' ? pulse(elapsed, 3.5) : 0;
    const bless = action === 'bless' ? pulse(elapsed, 4.2) : 0;
    const highFive = action === 'highfive'
      ? THREE.MathUtils.smoothstep(elapsed, 0, 0.22) * (1 - THREE.MathUtils.smoothstep(elapsed, 0.58, 1.22)) : 0;
    const leftFive = hand === 'armLeft' ? highFive : 0;
    const rightFive = hand === 'armRight' ? highFive : 0;
    const award = !!awards && awardAge !== null;
    const celebration = award && action === 'cheer' ? pulse(elapsed, 2.1) : 0;
    const gather = award ? THREE.MathUtils.smoothstep(awardAge, 0.96, 1.70) : 0;
    const lift = gather * (1.68 + celebration * 0.22);
    const entranceHop = award && awardAge < 0.72 ? Math.sin(Math.PI * awardAge / 0.72) * 0.14 : 0;
    const beat = elapsed * TAU * 1.8;
    const sway = Math.sin(beat) * dance;
    const bounce = Math.pow(Math.abs(Math.sin(beat)), 0.85) * dance;
    const breath = Math.sin(time * 2.35);
    const bow = Math.sin(elapsed * Math.PI * 1.35) ** 4 * bless;

    figure.position.set(sway * 0.105, Math.max(0, breath) * 0.022 + bounce * 0.16 + highFive * 0.045 + entranceHop + celebration * 0.07, 0);
    figure.rotation.set(0.14 * bow - highFive * 0.10, breath * 0.045 + sway * 0.30, breath * 0.016 - sway * 0.14);

    pose(rig.armLeft, THREE.MathUtils.lerp(bless * -0.91 - leftFive * 0.8, -0.32, gather),
      THREE.MathUtils.lerp(bless * 0.19 + leftFive * 0.33, 0.12, gather),
      (-0.05 - breath * 0.07 - wave * 0.12 - dance * 0.53 + sway * 0.48 + bless * 0.82 - leftFive * 1.62) * (1 - gather) - lift);
    pose(rig.armRight, bless * -0.91 - rightFive * 0.8, bless * -0.19 - rightFive * 0.33,
      0.05 + breath * 0.07 + wave * (1.74 + Math.sin(elapsed * 12.8) * 0.33) +
      dance * 0.53 + sway * 0.48 - bless * 0.82 + rightFive * 1.62);
    pose(rig.legLeft, sway * -0.34, 0, sway * -0.21);
    pose(rig.legRight, sway * 0.34, 0, sway * -0.21);

    const blinkPhase = (time + 0.94) % 4.15;
    const blink = blinkPhase < 0.16 ? Math.sin(blinkPhase / 0.16 * Math.PI) : 0;
    for (const eye of rig.eyes) eye.object.scale.y = eye.scale.y * (1 - 0.87 * blink);

    card.visible = bless > 0.015;
    card.scale.setScalar(Math.max(bless, 0.001));
    card.position.copy(chest);
    card.position.y += Math.sin(elapsed * 5) * bless * 0.018;
    card.rotation.y = Math.sin(elapsed * 3.4) * bless * 0.15;
    card.rotation.z = Math.sin(elapsed * 5) * bless * 0.075;

    if (awards) {
      const { crown, trophy } = awards;
      crown.visible = award && awardAge > 0.20;
      trophy.visible = award && awardAge > 0.88;
      if (award) {
        const settle = THREE.MathUtils.smoothstep(awardAge, 0.25, 0.96);
        crown.position.set(0, 1.635 + (1 - settle) * 0.56, 0.225);
        crown.rotation.set(0.14, (1 - settle) * 1.9, (1 - settle) * 0.13);
        trophyOrigin.copy(trophyGrip);
        rig.armLeft.object.localToWorld(trophyOrigin);
        figure.worldToLocal(trophyOrigin);
        trophy.position.set(trophyOrigin.x - 0.245 - (1 - gather) * 0.19,
          trophyOrigin.y - 0.410 + (1 - gather) * 0.22, trophyOrigin.z + 0.105);
        trophy.rotation.set(-0.08 * celebration, (1 - gather) * 1.6 + celebration * 0.22, -0.07 * celebration);
      }
    }

    const burst = action === 'highfive'
      ? THREE.MathUtils.smoothstep(elapsed, 0.20, 0.32) * (1 - THREE.MathUtils.smoothstep(elapsed, 0.56, 1.05)) : 0;
    if (burst > 0.015) {
      const arm = rig[hand];
      handOrigin.copy(arm.tip);
      arm.object.localToWorld(handOrigin);
      figure.worldToLocal(handOrigin);
    }
    const entranceSpark = award
      ? THREE.MathUtils.smoothstep(awardAge, 1.20, 1.60) * (1 - THREE.MathUtils.smoothstep(awardAge, 1.95, 2.6)) : 0;
    const awardSpark = Math.max(entranceSpark, celebration);
    const origin = card.visible ? chest : burst > 0.015 ? handOrigin : trophyOrigin;
    const sparkle = card.visible ? bless : Math.max(burst, awardSpark);
    sparks.forEach((spark, index) => {
      const angle = index / sparks.length * TAU + elapsed * 1.04;
      const radius = card.visible ? 0.35 + 0.04 * Math.sin(elapsed * 4 + index) : awardSpark > 0.015 ? 0.28 + Math.sin(time * 4 + index) * 0.05 : 0.07 + Math.max(0, elapsed - 0.22) * 0.33;
      spark.visible = sparkle > 0.015;
      spark.position.set(origin.x + Math.cos(angle) * radius, origin.y + Math.sin(angle) * radius * 0.62, origin.z + 0.12);
      spark.rotation.set(elapsed * 2, elapsed + index, angle);
      spark.scale.setScalar(sparkle * (0.023 + Math.sin(elapsed * 6 + index) * 0.008));
    });
  }

  return { root, animate, ready, loadAward };
}