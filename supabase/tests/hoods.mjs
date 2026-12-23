// Проверка supabase/hoods.sql и world-lock.sql на PostgreSQL в памяти (PGlite), без сети.
// Запуск из корня: NODE_PATH=<папка с @electric-sql/pglite> node supabase/tests/hoods.mjs
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { base, file, uid } from './hoods-fixture.mjs';
const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite');
const pg = new PGlite();
await pg.exec(base(400));

async function as(id, sql, params = []) {
  await pg.exec(`set role none; select set_config('test.uid','${id || ''}',false); set role ${id ? 'authenticated' : 'anon'};`);
  try { return (await pg.query(sql, params)).rows; } finally { await pg.exec('reset role'); }
}
const one = async (id, sql, params) => Object.values((await as(id, sql, params))[0])[0];
const claim = (id, room, plot) => one(id, 'select public.claim_home_plot($1,$2)', [room, plot]);
const join = (id, room = null, want = [], friend = null) => one(id, 'select public.hood_join($1,$2,$3)', [room, want, friend]);
const save = (id, room, parts, land = null, rev = 0) => one(id, 'select public.house_save($1,$2,$3,$4)', [room, parts, land, rev]);
const read = (id, room, known = {}, only = null) => one(id, 'select public.house_read($1,$2,$3)', [room, known, only]);
// То же, что делает старая версия игры: upsert всей строки через PostgREST.
const upsert = (id, room, data) => as(id, `insert into public.world_state(id,data,author,updated_at) values($1,$2,'old00000',now())
  on conflict (id) do update set data=excluded.data, author=excluded.author, updated_at=excluded.updated_at`, [room, data]);
const world = async room => (await pg.query('select data from public.world_state where id=$1', [room])).rows[0]?.data;
const KINDS = ['landscape', 'walls', 'furniture', 'orchard', 'beds'];
const stable = v => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x);
const bag = d => Object.fromEntries(KINDS.map(k => [k, (d?.[k] || []).map(stable).sort()]));
const cell = (x, z, more) => ({ x, z, type: 'foundation', deck: 9, ...more });

// ---------- старый мир: четыре хозяина, стена на границе, ничья дорожка, странные вещи ----------
const [A, B, C, D] = [1, 2, 3, 4].map(uid);
await claim(A, 'riverside', 'home-2-0'); await claim(B, 'riverside', 'home-2-1'); await claim(B, 'riverside', 'home-2-2'); await claim(C, 'riverside', 'd3-0-1');
await claim(D, 'riverside', 'home-1-0');
const old = {
  landscape: [cell(-15, 27), cell(-14, 27), cell(-15, 51), cell(-12, 90, { floor: 'oak' }), cell(250, -20), { x: 60, z: 60, type: 'path' }, cell(0, 60)],
  walls: [{ x: -15, z: 27, axis: 'x', deck: 9 }, { x: -15, z: 52, axis: 'x', deck: 9 }, { x: 0, z: 60, axis: 'x' }, { x: -12, z: 90, axis: 'z' }],
  furniture: [{ id: 'bed', x: -14.6, z: 27.25, rot: 1.57, paid: 40 }, { id: 'sofa', x: -12, z: 90.4999999, rot: 0 }, { id: 'lamp', x: 'nan', z: 1 }],
  orchard: [{ x: 250.5, z: -19, kind: 'apple' }], beds: [{ x: -20, z: 30, crop: 'carrot', planted: 5 }], version: 7,
};
await pg.query(`insert into public.world_state(id,data,author) values('riverside',$1,'abc'),('emma','{"landscape":[{"x":1,"z":30,"type":"path"}]}','x')`, [old]);
await pg.exec(file('hoods.sql'));
assert.deepEqual(bag(await world('riverside')), bag(old), 'строка для старой версии не изменилась');
const first = await read(null, 'riverside');
assert.deepEqual(Object.keys(first).sort(), ['d3-0-1', 'home-2-0', 'home-2-1', 'home-2-2', 'land']);
assert.equal(first['home-2-0'].data.walls.length, 2, 'южная стена дома на границе — вместе со своим фундаментом');
assert.equal(first.land.data.version, 7, 'незнакомое поле не выброшено');
const revs = d => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.rev]));
await pg.exec(file('hoods.sql'));   // повторная вставка
assert.deepEqual(revs(await read(null, 'riverside')), revs(first)); assert.deepEqual(await read(null, 'riverside', revs(first)), {});
assert.deepEqual(Object.keys(await read(null, 'riverside', {}, ['home-2-1', 'land'])).sort(), ['home-2-1', 'land']);
assert.equal((await pg.query('select count(*)::int n from public.world_state_before_parts')).rows[0].n, 2);

// ---------- сохранение по участкам ----------
const mine = structuredClone(first['home-2-0'].data); mine.landscape.push(cell(-13, 27), cell(-15, 60));   // вторая клетка — на участке B
let res = await save(A, 'riverside', { 'home-2-0': mine, 'home-2-1': { landscape: [] }, 'd3-0-1': {}, nope: {} });
assert.deepEqual(res.refused.sort(), ['d3-0-1', 'home-2-1', 'nope']);
let now = await read(B, 'riverside', revs(first));
assert.deepEqual(Object.keys(now), ['home-2-0'], 'сосед дочитывает только изменившийся участок');
assert.deepEqual(now['home-2-0'].data.landscape.map(b => b.x + ',' + b.z).sort(), ['-13,27', '-14,27', '-15,27', '-15,51']);
assert.equal((await world('riverside')).landscape.length, old.landscape.length + 1, 'старая версия сразу видит новую клетку');
assert.deepEqual((await save(A, 'riverside', { 'home-2-0': mine })).revs, res.revs, 'без изменений номер прежний');
// Гость: ничей участок — можно, хозяйский — нет.
res = await save(null, 'riverside', { 'home-0-0': { landscape: [cell(-70, 30)] }, 'home-2-0': {} });
assert.deepEqual([Object.keys(res.revs), res.refused], [['home-0-0'], ['home-2-0']]);
// Вошедший не пишет на ничей участок.
assert.deepEqual((await save(A, 'riverside', { 'home-0-0': {} })).refused, ['home-0-0']);
// Ничья земля: кто правил старую — получает свежую и сводит заново.
const land = (await read(A, 'riverside')).land, path = z => ({ x: 60, z, type: 'path' });
res = await save(A, 'riverside', {}, { ...land.data, landscape: [...land.data.landscape, path(61), cell(-15, 27)] }, land.rev);
assert.ok(res.revs.land);
res = await save(B, 'riverside', {}, { landscape: [path(62)] }, land.rev);
assert.deepEqual(res.refused, ['land']); assert.equal(res.land.data.landscape.length, 2, 'чужой фундамент в «ничью землю» не попал');
assert.equal(res.land.data.version, 7);
await assert.rejects(save(A, 'riverside-9', {}), /нет такого района/);

// ---------- старая версия игры рядом с новой ----------
let row = structuredClone(await world('riverside'));
row.landscape = row.landscape.filter(b => b.x !== -14 && !(b.x === -12 && b.z === 90)).concat(cell(-10, 30));   // A: своё убрал и добавил; чужую клетку B «потерял»
await upsert(A, 'riverside', row);
now = await world('riverside');
assert.ok(now.landscape.some(b => b.x === -12 && b.z === 90), 'дом соседа не стёрт устаревшей копией');
assert.ok(!now.landscape.some(b => b.x === -14)); assert.ok(now.landscape.some(b => b.x === -10 && b.z === 30));
await upsert(null, 'riverside', { landscape: [], walls: [], furniture: [], orchard: [], beds: [] });
now = await world('riverside');
assert.ok(now.landscape.some(b => b.x === -15) && now.landscape.some(b => b.x === 250), 'гость не стирает дома хозяев');
assert.ok(!now.landscape.some(b => b.x === -70), 'а ничьи участки меняет, как раньше');
await upsert(A, 'emma', { landscape: [{ x: 1, z: 30, type: 'path' }, { x: 99, z: 99, type: 'path' }] });
assert.equal((await world('emma')).landscape.length, 2);
await assert.rejects(as(A, 'select * from public.house_parts'), /permission denied/);
await assert.rejects(as(A, `select public.house_put('riverside','home-2-1','{}',null)`), /permission denied/);
await assert.rejects(as(null, 'select public.hood_join()'), /permission denied/);

// ---------- районы ----------
assert.deepEqual(await join(A), { room: 'riverside', plots: 1 }); assert.equal((await join(B, 'riverside')).plots, 2);
const homes = new Map();
for (let i = 10; i < 110; i++) homes.set(uid(i), (await join(uid(i))).room);   // сто новичков
const count = {}; for (const r of homes.values()) count[r] = (count[r] || 0) + 1;
assert.deepEqual(count, { riverside: 23, 'riverside-2': 28, 'riverside-3': 28, 'riverside-4': 21 });
const plots = (await pg.query('select plot from public.home_lots order by plot')).rows.map(r => r.plot);
assert.equal(plots.length, 44);
let got = 0;
for (const [id, room] of homes) for (const p of plots) if (await claim(id, room, p)) { got++; break; }
assert.equal(got, 100, 'дом есть у каждого');
assert.equal((await pg.query('select count(*)::int n from (select room,plot from public.home_plots group by 1,2) q')).rows[0].n, 105);
// Район навсегда: повторный вход и чужая ссылка его не меняют; второй дом в другом районе взять нельзя.
const [n1, r1] = [...homes][40]; assert.equal(r1, 'riverside-2');
assert.deepEqual(await join(n1, 'riverside'), { room: r1, plots: 1 });
await assert.rejects(claim(n1, 'riverside', 'd8-1-1'), /другом районе/);
await assert.rejects(claim(uid(200), 'riverside-77', 'd8-1-1'), /нет такого района/);
// Соседний участок: только рядом со своим, не больше четырёх, занятый — нельзя.
const own = (await pg.query('select plot from public.home_plots where owner=$1', [n1])).rows[0].plot;
const free = (await pg.query('select plot from public.home_lots where plot not in (select plot from public.home_plots where room=$1)', [r1])).rows.map(r => r.plot);
await assert.rejects(claim(n1, r1, free.find(p => p.split('-')[0] !== own.split('-')[0])), /соседний/);
for (const p of ['home-0-0', 'home-0-1']) await pg.query('delete from public.home_plots where room=$1 and plot=$2', ['riverside-4', p]);
const Y = uid(202); assert.equal((await join(Y, 'riverside-4')).room, 'riverside-4');
await pg.query(`delete from public.home_plots where room='riverside-4' and plot like 'home-%'`);
for (const p of ['home-0-0', 'home-0-1', 'home-1-1', 'home-1-0']) assert.equal(await claim(Y, 'riverside-4', p), true);
await assert.rejects(claim(Y, 'riverside-4', 'home-2-0'), /не больше 4/);
assert.equal(await claim(uid(201), 'riverside-4', 'home-0-0'), false, 'занятый участок');
// Рядом с другом: только настоящий друг и пока есть место; гость со своим домом — где его участок свободен.
const F = uid(203), G = uid(204), H = uid(205);
await pg.query(`insert into public.friendships values($1,$2,$1,'accepted'),(least($3::uuid,$4::uuid),greatest($3::uuid,$4::uuid),$3,'pending')`, [Y, F, G, n1]);
assert.equal((await join(F, null, [], Y)).room, 'riverside-4'); assert.notEqual((await join(G, null, [], n1)).room, r1);
const fl = await as(F, 'select * from public.home_friend_list()');
assert.deepEqual([fl.length, fl[0].friend, fl[0].room, fl[0].plots[0]], [1, Y, 'riverside-4', 'home-0-0']); assert.ok(fl[0].free > 10);
const hr = (await join(H, null, ['home-2-0'])).room;
assert.equal((await pg.query(`select 1 from public.home_plots where room=$1 and plot='home-2-0'`, [hr])).rows.length, 0);
assert.equal(await claim(H, hr, 'home-2-0'), true);
// Полный район новых не берёт даже по ссылке.
for (let i = 0; i < plots.length; i++) await pg.query('insert into public.home_plots(room,plot,owner) values($1,$2,$3) on conflict do nothing', ['riverside-3', plots[i], uid(300)]);
assert.notEqual((await join(uid(206), 'riverside-3')).room, 'riverside-3');

// ---------- закрытие прямой записи ----------
await save(Y, 'riverside-4', { 'home-0-0': { landscape: [cell(-70, 30)] } });
assert.equal(await world('riverside-4'), undefined, 'для новых районов большую строку не собираем');
await pg.exec(file('world-lock.sql'));
await assert.rejects(upsert(A, 'riverside', {}), /permission denied|row-level/);
assert.ok((await as(null, `select data from public.world_state where id='riverside'`)).length, 'смотреть можно');
const frozen = await world('riverside');
await save(A, 'riverside', { 'home-2-0': {} });
assert.deepEqual(await world('riverside'), frozen); assert.deepEqual((await read(A, 'riverside'))['home-2-0'].data, {});
await pg.query('select public.house_mirror(room, true) from public.home_hoods');
assert.equal((await world('riverside-4')).landscape.length, 1, 'перед откатом всё переливается обратно');
console.log('hoods.sql: всё сошлось');
process.exit(0);
