import * as THREE from 'three';
import { LAKE, PATHS, PATH_WIDTH, WORLD_SIZE, getTerrainColor, getTerrainHeight, shoreRadius } from './world/terrain.js';
import { landmarks, placeInWorld } from './world/landmarks.js';
import { TREES } from './world/scatter.js';

// Corner map: the ground is drawn once, the player arrow on top every frame. North is up.
export function createMinimap(canvas) {
  const size = canvas.clientWidth;
  const ratio = Math.min(devicePixelRatio, 2);
  canvas.width = size * ratio;
  canvas.height = size * ratio;
  const context = canvas.getContext('2d');
  const scale = size / WORLD_SIZE;
  const at = (v) => (v + WORLD_SIZE / 2) * scale;

  const background = document.createElement('canvas');
  background.width = canvas.width;
  background.height = canvas.height;
  paint(background.getContext('2d'));

  function paint(ctx) {
    // Ground, one pixel per 2 m, shaded by slope
    const cells = WORLD_SIZE / 2;
    const ground = document.createElement('canvas');
    ground.width = cells;
    ground.height = cells;
    const g = ground.getContext('2d');
    const image = g.createImageData(cells, cells);
    const color = new THREE.Color();
    const rgb = { r: 0, g: 0, b: 0 };
    for (let j = 0; j < cells; j++) {
      for (let i = 0; i < cells; i++) {
        const x = i * 2 + 1 - WORLD_SIZE / 2;
        const z = j * 2 + 1 - WORLD_SIZE / 2;
        getTerrainColor(x, z, color).getRGB(rgb, THREE.SRGBColorSpace);
        const slope = getTerrainHeight(x + 1, z + 1) - getTerrainHeight(x - 1, z - 1);
        const light = 255 * (1.05 + THREE.MathUtils.clamp(slope * 0.35, -0.35, 0.35));
        image.data.set([rgb.r * light, rgb.g * light, rgb.b * light, 255], (j * cells + i) * 4);
      }
    }
    g.putImageData(image, 0, 0);
    ctx.scale(ratio, ratio);
    ctx.drawImage(ground, 0, 0, size, size);

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#a98a64';
    ctx.lineWidth = Math.max(PATH_WIDTH * scale, 2);
    for (const path of Object.values(PATHS)) {
      ctx.beginPath();
      path.forEach(([x, z]) => ctx.lineTo(at(x), at(z)));
      ctx.stroke();
    }

    ctx.fillStyle = '#2c3d28';
    for (const { x, z } of TREES) {
      ctx.beginPath();
      ctx.arc(at(x), at(z), Math.max(1.6 * scale, 0.9), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.beginPath();
    for (let a = 0; a < Math.PI * 2; a += 0.1) {
      const r = shoreRadius(a);
      ctx.lineTo(at(LAKE.x + Math.cos(a) * r), at(LAKE.z + Math.sin(a) * r));
    }
    ctx.closePath();
    ctx.fillStyle = '#35535f';
    ctx.strokeStyle = '#7c9aa5';
    ctx.lineWidth = 1;
    ctx.fill();
    ctx.stroke();

    ctx.font = '600 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const landmark of landmarks) {
      const { footprint: f, position, label } = landmark;
      let bottom = 0; // of the shape, so the label can sit just under it
      if (!f.radius) {
        const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => (
          placeInWorld(landmark, f.x + (sx * f.width) / 2, f.z + (sz * f.depth) / 2)));
        ctx.beginPath();
        corners.forEach((c) => ctx.lineTo(at(c.x), at(c.z)));
        ctx.closePath();
        ctx.fillStyle = '#c9ced6';
        ctx.strokeStyle = '#1b1f26';
        ctx.fill();
        ctx.stroke();
        bottom = Math.max(...corners.map((c) => at(c.z))) - at(position.z) + 9;
      }
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(20, 23, 29, 0.85)';
      ctx.fillStyle = '#eef1f5';
      ctx.strokeText(label, at(position.x), at(position.z) + bottom);
      ctx.fillText(label, at(position.x), at(position.z) + bottom);
      ctx.lineWidth = 1;
    }
  }

  function update({ x, z, yaw }) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.drawImage(background, 0, 0);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.translate(at(x), at(z));
    context.rotate(Math.PI - yaw);
    context.beginPath();
    [[0, -8], [5, 6], [0, 3], [-5, 6]].forEach(([px, py]) => context.lineTo(px, py));
    context.closePath();
    context.fillStyle = '#ffc46b';
    context.strokeStyle = '#1b1f26';
    context.lineWidth = 1.5;
    context.stroke();
    context.fill();
  }

  return { update };
}
