/* global THREE */
"use strict";

const materials = [
  { name: "Базальт", color: 0x606777 },
  { name: "Глина", color: 0xbf7057 },
  { name: "Песок", color: 0xe0b784 },
  { name: "Мох", color: 0x7d9c71 }
];
const faces = [
  [[1,0,0], [[1,0,0],[1,1,0],[1,1,1],[1,0,1]], 0.83],
  [[-1,0,0], [[0,0,1],[0,1,1],[0,1,0],[0,0,0]], 0.72],
  [[0,1,0], [[0,1,1],[1,1,1],[1,1,0],[0,1,0]], 1],
  [[0,-1,0], [[0,0,0],[1,0,0],[1,0,1],[0,0,1]], 0.60],
  [[0,0,1], [[1,0,1],[1,1,1],[0,1,1],[0,0,1]], 0.91],
  [[0,0,-1], [[0,0,0],[0,1,0],[1,1,0],[1,0,0]], 0.76]
];

class VoxelWorld {
  static radius = 24;
  static ceiling = 30;
  static saveKey = "basalt-shore:world:v1";
  #blocks = new Map();
  #edits = new Map();

  constructor() {
    for (let x = -VoxelWorld.radius; x < VoxelWorld.radius; x++) {
      for (let z = -VoxelWorld.radius; z < VoxelWorld.radius; z++) {
        const ridge = Math.max(0, 1 - Math.hypot(x + 11, z + 9) / 19);
        const height = 4 + Math.floor(6 * ridge + 1.4 * Math.sin(x * 0.22) + 1.1 * Math.cos(z * 0.3));
        for (let y = 0; y < height; y++) {
          const material = y === height - 1 ? (height < 5 ? 2 : 3) : y >= height - 3 && y > 0 ? 1 : 0;
          this.#blocks.set(this.key(x, y, z), material);
        }
      }
    }
    try {
      const saved = JSON.parse(localStorage.getItem(VoxelWorld.saveKey) || "[]");
      for (const [key, material] of saved) {
        const cell = key.split(",").map(Number);
        if (cell.length === 3 && this.editable(...cell) &&
            (material === null || (Number.isInteger(material) && materials[material]))) {
          this.#write(key, material);
        }
      }
    } catch {
      // Storage may be unavailable or contain older data.
    }
  }

  key(x, y, z) { return [x, y, z].join(","); }
  solid(x, y, z) { return this.#blocks.has(this.key(x, y, z)); }

  editable(x, y, z) {
    return [x, y, z].every(Number.isInteger) && y > 0 && y < VoxelWorld.ceiling &&
      x >= -VoxelWorld.radius && x < VoxelWorld.radius &&
      z >= -VoxelWorld.radius && z < VoxelWorld.radius;
  }

  #write(key, material) {
    if (material === null) this.#blocks.delete(key);
    else this.#blocks.set(key, material);
    this.#edits.set(key, material);
  }

  set(x, y, z, material) {
    if (!this.editable(x, y, z)) return false;
    if (material !== null && (!Number.isInteger(material) || !materials[material])) return false;
    this.#write(this.key(x, y, z), material);
    return true;
  }

  save() {
    try {
      localStorage.setItem(VoxelWorld.saveKey, JSON.stringify([...this.#edits]));
      return true;
    } catch {
      return false;
    }
  }

  geometry() {
    const positions = [], colors = [], indices = [];
    const color = new THREE.Color();
    for (const [key, material] of this.#blocks) {
      const [x, y, z] = key.split(",").map(Number);
      const variation = 0.85 + 0.15 * ((Math.imul(x + 51, 9137) ^ Math.imul(y + 71, 5711) ^ Math.imul(z + 43, 3853)) & 31) / 31;
      for (const [[nx, ny, nz], corners, shade] of faces) {
        if (this.solid(x + nx, y + ny, z + nz)) continue;
        const start = positions.length / 3;
        color.setHex(materials[material].color).multiplyScalar(shade * variation);
        for (const [cx, cy, cz] of corners) {
          positions.push(x + cx, y + cy, z + cz);
          colors.push(color.r, color.g, color.b);
        }
        indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(indices);
    return geometry;
  }
}
