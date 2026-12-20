// Мебель: furniture/<id>/<id>.gltf + .bin + 3 картинки → один файл <id>.glb.
// Зачем: окно покупки в меню качало 5 файлов (сначала .gltf, потом остальные),
// и .gltf/.bin не кэшируются (vercel.json кэширует только .glb и картинки).
// Один .glb — один запрос и кэш на день. Геометрия и картинки внутри те же
// (jpg без пересжатия, сжатие вершин EXT_meshopt_compression остаётся).
// Нужно: npm i @gltf-transform/core@4 @gltf-transform/extensions@4 meshoptimizer
// Пример: node tools/furniture-glb.mjs walk/furniture/new_chair/new_chair.gltf
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
	.registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
for (const file of process.argv.slice(2)) {
	const doc = await io.read(file);
	const out = file.replace(/\.gltf$/, '.glb');
	await io.write(out, doc);
	console.log(file, '→', out);
}
