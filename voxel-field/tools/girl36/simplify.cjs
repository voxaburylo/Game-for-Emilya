// node simplify.cjs Girl.glb (meshoptimizer 0.25). Preserve UV and vertex paint.
const fs = require("node:fs"),
  { MeshoptSimplifier: S } = require("meshoptimizer");
const file = fs.readFileSync(process.argv[2]),
  len = file.readUInt32LE(12),
  g = JSON.parse(file.subarray(20, 20 + len)),
  base = 28 + len;
function read(k) {
  const a = g.accessors[k],
    v = g.bufferViews[a.bufferView],
    T = { 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[
      a.componentType
    ];
  return new T(
    file.buffer,
    file.byteOffset + base + (v.byteOffset || 0) + (a.byteOffset || 0),
    a.count * { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type],
  );
}
const budget = [
  11200, 3700, 440, 1320, 208, 512, 340, 420, 96, 1200, 190, 145, 3700, 208,
  340, 96, 190, 145, 690, 690, 350, 254, 13700, 1150, 4900, 1040, 350, 216, 216,
  510, 4900, 2450, 1940, 2600, 820, 1400, 2450, 3600, 2450, 4640, 480, 3500,
  280, 240, 3500, 280, 240, 1770, 210, 1770, 210,
];
S.ready.then(() => {
  for (const lod of ["high", "mobile"]) {
    let total = 0;
    for (const [i, m] of g.meshes.entries()) {
      const p = m.primitives[0],
        a = p.attributes,
        src = Uint32Array.from(read(p.indices)),
        pos = read(a.POSITION),
        n = pos.length / 3;
      const attrs = [
        ["NORMAL", 0.014],
        ["TEXCOORD_0", 0.12],
        ["COLOR_0", i === 1 || i === 12 ? 0.21 : 0.078],
      ].filter(([k]) => k in a);
      const weights = attrs.flatMap(([k, w]) =>
        Array(read(a[k]).length / n).fill(w),
      );
      const values = new Float32Array(n * weights.length);
      let off = 0;
      for (const [key] of attrs) {
        const v = read(a[key]),
          step = v.length / n;
        for (let j = 0; j < n; j++)
          for (let k = 0; k < step; k++)
            values[j * weights.length + off + k] = v[j * step + k];
        off += step;
      }
      const goal = Math.round(
        budget[i] * (lod === "high" ? 1 : [0, 1, 12].includes(i) ? 0.66 : 0.48),
      );
      const [ix, err] = S.simplifyWithAttributes(
        src,
        pos,
        3,
        values,
        weights.length,
        weights,
        null,
        goal * 3,
        0.35,
      );
      if (!ix.length) throw Error(m.name);
      total += ix.length / 3;
      if (ix.length / 3 > goal * 1.1) console.log(i, goal, ix.length / 3);
      fs.writeFileSync(
        lod + i + ".idx",
        Buffer.from(ix.buffer, ix.byteOffset, ix.byteLength),
      );
    }
    console.log(lod, total);
  }
});
