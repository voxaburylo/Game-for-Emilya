// Сжать геометрию .glb/.gltf без потерь (EXT_meshopt_compression, вершины
// остаются точно такими же), чтобы модели качались на ~25% быстрее.
// Распаковывает walk/gltf-loader.js (встроенный декодер meshoptimizer).
// Нужно: npm i @gltf-transform/core@4 @gltf-transform/extensions@4 meshoptimizer
// Пример: node tools/meshopt-compress.mjs walk/models/new-model.glb
// Не сжимать: models/{resident,mark,lina,ilya}.glb (к ним привязан *-lod.bin),
// elina*.glb и birds/pigeon.glb (меняется порядок данных).
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
	.registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
for (const file of process.argv.slice(2)) {
	const doc = await io.read(file);
	if (doc.getRoot().listExtensionsUsed().some(e => e.extensionName === 'EXT_meshopt_compression')) { console.log('уже сжат', file); continue; }
	// QUANTIZE без quantize(): числа не округляются, сжатие без потерь.
	doc.createExtension(EXTMeshoptCompression).setRequired(true)
		.setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
	await io.write(file, doc);
	console.log('сжат', file);
}
