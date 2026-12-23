// Сколько стоит одновременная стройка: 44 хозяина минуту строят, каждый — настоящий net.js, база — PGlite.
// Время не настоящее (часы двигает стенд), сеть: 120 мс туда-обратно и 10 Мбит/с на игрока.
// Запуск из корня: NODE_PATH=<папка с @electric-sql/pglite> node supabase/tests/house-load.mjs [new|old] [net.js] [игроков]
//   old — база без hoods.sql (новая игра обязана работать и с ней); net.js — другая версия файла для сравнения.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { gzipSync } from 'node:zlib';
import { base, file, uid } from './hoods-fixture.mjs';
const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite');
const mode = process.argv[2] || 'new', source = readFileSync(process.argv[3] || new URL('../../voxel-field/walk/net.js', import.meta.url), 'utf8');
const N = +(process.argv[4] || 44), BUILD = 60000;
const pg = new PGlite(); await pg.exec(base(200));
await pg.exec(file('hoods.sql'));
const lots = (await pg.query('select plot id,x0,x1,z0,z1 from public.home_lots order by plot')).rows;
await pg.exec(`insert into public.home_plots(room,plot,owner) select 'riverside',plot,('00000000-0000-4000-8000-'||lpad((row_number() over (order by plot))::text,12,'0'))::uuid from public.home_lots`);
// Обычный дом: 130 клеток пола, 60 стен, 35 вещей, 12 грядок.
const house = l => {
  const d = { landscape: [], walls: [], furniture: [], orchard: [], beds: [] }, x = l.x0 + 1, z = l.z0 + 1;
  for (let i = 0; i < 130; i++) d.landscape.push({ x: x + i % 13, z: z + Math.floor(i / 13), type: 'foundation', deck: 9.45, material: 'stone', floor: 'oak', paid: 12 });
  for (let i = 0; i < 60; i++) d.walls.push({ x: x + i % 13, z: z + 2 * Math.floor(i / 13), axis: 'x', deck: 9.45, material: 'white-brick', paid: 8, inside: '#e8d9b5' });
  for (let i = 0; i < 35; i++) d.furniture.push({ id: 'wooden_chair_0' + i % 7, x: x + i % 13 + .25, y: 9.45, z: z + Math.floor(i / 13) * 3 + .4, rot: 1.5707963267948966, userRot: 0, paid: 25 });
  for (let i = 0; i < 12; i++) d.beds.push({ x: l.x0 + 15 + i % 6, z: l.z0 + 15 + Math.floor(i / 6), crop: 'carrot', planted: 1766400000000, covered: 1766400001000, health: 88.5 });
  return d;
};
const all = lots.slice(0, N).map(house), row = Object.fromEntries(Object.keys(all[0]).map(k => [k, all.flatMap(h => h[k])]));
if (mode === 'old') {
  await pg.exec('drop trigger world_state_parts on public.world_state; drop function public.house_save(text,jsonb,jsonb,bigint); drop function public.house_read(text,jsonb,text[]);');
  await pg.query(`insert into public.world_state(id,data) values('riverside',$1)`, [row]);
} else {
  await pg.query(`insert into public.world_state(id,data) values('riverside',$1)`, [row]);
  await pg.query(`insert into public.house_parts(room,part,data) select 'riverside',part,data from public.house_split($1)`, [row]);
}

// ---------- часы и сеть ----------
let now = 1e6, seq = 0; const jobs = new Map();
const later = (f, ms, again, hold) => { jobs.set(++seq, { f, at: now + ms, ms, again, hold }); return seq; };   // hold — часы ждут ответа базы
const tick = async () => { for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r)); };
async function run(ms) {
  for (const end = now + ms; ;) {
    let best = null; for (const [k, j] of jobs) if (j.at <= end && (!best || j.at < best[1].at)) best = [k, j];
    if (!best) { now = end; return; }
    now = best[1].at; if (best[1].again) best[1].at += best[1].ms; else jobs.delete(best[0]);
    const work = best[1].f(); if (best[1].hold) await work; await tick();
  }
}
const stat = { requests: 0, up: 0, down: 0, gz: 0, events: 0, reloads: 0, dbMs: 0, transient: new Set(), errors: 0 };
const size = v => JSON.stringify(v ?? null).length;
let counting = false;
function call(id, sql, params, body) {
  return new Promise(done => {
    const up = size(body); if (counting) { stat.requests++; stat.up += up; stat.gz += up; }
    later(async () => {
      await pg.exec(`select set_config('test.uid','${id}',false); set role authenticated;`);
      let out; const t = performance.now();
      try { out = { data: Object.values((await pg.query(sql, params)).rows[0] || {})[0] ?? null }; }
      catch (e) { out = { error: { message: e.message, code: e.code } }; if (!/does not exist/.test(e.message)) stat.errors++; }
      await pg.exec('reset role');
      const down = size(out.data); if (counting) { stat.dbMs += performance.now() - t; stat.down += down; stat.gz += down > 1000 ? gzipSync(JSON.stringify(out.data), { level: 1 }).length : down; }
      if (/house_save|insert/.test(sql)) await audit();
      later(() => done(out), 60 + down / 1250);
    }, 60 + up / 1250, false, true);
  });
}
// Пропало ли с сервера то, что уже было там записано (сосед стёр своей копией).
const saved = new Set();
async function audit() {
  if (!counting) return;
  const q = mode === 'old' ? `select b->>'x' x,b->>'z' z from public.world_state,jsonb_array_elements(data->'landscape') b where id='riverside' and b ? 'new'`
    : `select b->>'x' x,b->>'z' z from public.house_parts,jsonb_array_elements(data->'landscape') b where room='riverside' and b ? 'new'`;
  const have = new Set((await pg.query(q)).rows.map(r => r.x + ',' + r.z));
  for (const k of saved) if (!have.has(k)) stat.transient.add(k);
  for (const k of have) saved.add(k);
}
const net = [];
function player(i) {
  const values = new Map(), lot = lots[i], me = uid(i + 1), handlers = {};
  const earth = { unfit: new Set(), landscape: new Map(), walls: new Map(), touch() {} };
  const el = () => ({ style: {}, setAttribute() {}, append() {}, remove() {} });
  let connect;
  const channel = { on(k, o, f) { handlers[o.event] = f; }, track() {}, subscribe(f) { connect = f; },
    send(m) { if (m.event !== 'house') return; stat.events += counting ? net.length : 0; for (const p of net) if (p !== self) later(() => p.handlers.house({ payload: m.payload }), 80 + Math.random() * 60); } };
  const client = { channel: () => channel,
    rpc: (name, a) => call(me, `select public.${name}(${Object.keys(a).map((k, n) => k + '=>$' + (n + 1)).join(',')}) r`, Object.values(a), a),
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => { const { data, error } = await call(me, `select data from public.world_state where id='riverside'`, [], ''); return error ? { error } : { data: data && { data } }; } }) }),
      upsert: async r => { const { error } = await call(me, `insert into public.world_state(id,data,author) values($1,$2,$3) on conflict(id) do update set data=excluded.data,author=excluded.author returning 1`, [r.id, r.data, r.author], r); return error ? { error } : {}; } }) };
  const owned = new Set([lot.id]);
  const ctx = vm.createContext({ window: {}, URLSearchParams, location: { search: '' }, Math, JSON, console: { warn() {} },
    localStorage: { getItem: k => values.get(k) ?? null, setItem: (k, v) => values.set(k, String(v)), removeItem: k => values.delete(k) },
    Date: class extends Date { static now() { return now; } }, performance: { now: () => now },
    document: { createElement: el, head: { append() {} }, body: { append() {} }, addEventListener() {} }, addEventListener() {},
    wallKey: (x, z, a) => x + ',' + z + ',' + a, setInterval: (f, ms) => later(f, ms, true), setTimeout: (f, ms) => later(f, ms), clearTimeout: k => jobs.delete(k),
    HomeHood: { room: 'riverside', home: 'riverside', works: mode === 'new' }, Account: { client, signedIn: true, id: me }, supabase: {},
    Homestead: { server: true, loaded: true, load: async () => {}, mine: owned, lots } });
  vm.runInContext(source, ctx);
  ctx.createNet(null, { add() {}, remove() {} }, { earth, cottage: { refreshWalls() {} }, names: { mark: 'М' }, self: () => ({ x: (lot.x0 + lot.x1) / 2, z: (lot.z0 + lot.z1) / 2 }), loadResident: () => new Promise(() => {}), furniture: { storage: 'riverside.walk.furniture.v1', reload: async () => { if (counting) stat.reloads++; } } });
  const self = { i, lot, earth, handlers, values, connect: () => connect('SUBSCRIBED'), mine: 0,
    build() { const x = lot.x0 + 1 + self.mine % 22, z = lot.z1 - Math.floor(self.mine / 22); self.mine++; earth.landscape.set(x + ',' + z, { x, z, type: 'foundation', deck: 9.45, material: 'stone', new: 1 }); } };
  return self;
}
for (let i = 0; i < N; i++) net.push(player(i));
for (const p of net) { later(() => p.connect(), Math.random() * 3000); }
// Все видят друг друга (для разброса по времени важно, сколько людей рядом).
for (const p of net) later(() => { for (const q of net) if (q !== p) p.handlers.pos({ payload: { id: 'p' + q.i, model: 'mark', x: 0, z: 0, yaw: 0 } }); }, 3500);
await run(15000);
counting = true;
for (const p of net) { let left = BUILD / 1500; const go = () => { p.build(); if (--left > 0) later(go, 1000 + Math.random() * 1000); }; later(go, Math.random() * 1500); }
await run(BUILD + 30000);
const built = net.flatMap(p => [...p.earth.landscape.values()].filter(b => b.new && b.x >= p.lot.x0 && b.x <= p.lot.x1 && b.z >= p.lot.z0 && b.z <= p.lot.z1).map(b => b.x + ',' + b.z));
const total = net.reduce((n, p) => n + p.mine, 0);
await audit();
const have = new Set([...saved].filter(k => !stat.transient.has(k)));
const q = await pg.query(mode === 'old' ? `select b->>'x'||','||(b->>'z') k from public.world_state,jsonb_array_elements(data->'landscape') b where id='riverside' and b ? 'new'` : `select b->>'x'||','||(b->>'z') k from public.house_parts,jsonb_array_elements(data->'landscape') b where b ? 'new'`);
const end = new Set(q.rows.map(r => r.k)), mirror = (await pg.query(`select count(*)::int n from public.world_state,jsonb_array_elements(data->'landscape') b where id='riverside' and b ? 'new'`)).rows[0].n;
const seen = net.map(p => net.reduce((n, o) => n + [...p.earth.landscape.values()].filter(b => b.new && b.x >= o.lot.x0 && b.x <= o.lot.x1 && b.z >= o.lot.z0 && b.z <= o.lot.z1).length, 0));
console.log(JSON.stringify({ mode, players: N, rowKB: Math.round(size(row) / 1024), built: total, onServer: end.size, lostForever: total - end.size, erasedForAWhile: stat.transient.size,
  copyForOldVersion: mirror, everyoneSees: [Math.min(...seen), Math.max(...seen)], requests: stat.requests, upMB: +(stat.up / 1e6).toFixed(1), downMB: +(stat.down / 1e6).toFixed(1), gzMB: +(stat.gz / 1e6).toFixed(1),
  realtime: stat.events, furnitureReloads: stat.reloads, dbSeconds: +(stat.dbMs / 1000).toFixed(1), errors: stat.errors }));
process.exit(0);
