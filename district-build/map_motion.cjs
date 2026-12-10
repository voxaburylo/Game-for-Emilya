// Bake the walker's textured GLBs into transparent frames for the Canvas renderer.
// Run with Node, Playwright and Chromium. All model and renderer inputs are local.
'use strict';
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const source = path.join(__dirname, '../voxel-field/walk');
const output = path.join(source, 'map-motion.webp');

async function bake() {
    const browser = await chromium.launch({
        executablePath: process.env.CHROMIUM_BIN || '/usr/bin/chromium',
        args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });
    try {
        const page = await browser.newPage();
        await page.route('**/*', route => {
            const url = new URL(route.request().url());
            if (url.origin !== 'https://atlas.invalid') return route.abort();
            if (url.pathname === '/') return route.fulfill({
                contentType: 'text/html',
                body: '<script src="three.min.js"></script><script src="gltf-loader.js"></script><script src="actors.js"></script>',
            });
            const file = path.resolve(source, '.' + url.pathname);
            if (!file.startsWith(source + path.sep) || !fs.existsSync(file)) return route.abort();
            return route.fulfill({ path: file });
        });
        await page.goto('https://atlas.invalid/');
        const { webp, tackle } = await page.evaluate(async () => {
            const models = ['resident', 'mark', 'lina', 'ilya', 'husky', 'horse', 'deer', 'stag', 'fox', 'wolf'];
            const tile = 80, frames = 8;
            const atlas = document.createElement('canvas');
            atlas.width = frames * tile;
            atlas.height = (models.length * 4 + 4 * 4) * tile;
            const ctx = atlas.getContext('2d');
            const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
            renderer.setSize(tile, tile);
            renderer.setClearColor(0, 0);
            const scene = new THREE.Scene();
            scene.add(new THREE.HemisphereLight(0xfff6e7, 0xd6d7cf, 1.8));
            const sun = new THREE.DirectionalLight(0xfff1de, 1.9);
            sun.position.set(-3, 5, -4);
            scene.add(sun);
            const rod = fishingRod();
            const up = new THREE.Vector3(0, 1, 0);
            const hand = new THREE.Vector3(), shaft = new THREE.Vector3(), tip = new THREE.Vector3();
            const tackle = {};
            scene.add(rod);
            function uv(point, camera) {
                const ndc = point.clone().project(camera);
                return [(ndc.x + 1) * .5, (1 - ndc.y) * .5].map(v => Number(v.toFixed(5)));
            }
            const loader = new THREE.GLTFLoader();
            for (const [index, id] of models.entries()) {
                const { scene: model, animations } = await loader.loadAsync('models/' + id + '.glb');
                const mixer = new THREE.AnimationMixer(model);
                const clip = name => THREE.AnimationClip.findByName(animations, name);
                scene.add(model);
                const human = index < 4;
                mixer.clipAction(clip('Idle')).play();
                mixer.update(.001);
                scene.updateMatrixWorld(true);
                const box = new THREE.Box3().setFromObject(model, true);
                const scale = 1.75 / (box.max.y - box.min.y);
                model.scale.setScalar(scale);
                model.position.y = -box.min.y * scale;
                model.rotation.y = Math.PI;
                model.traverse(part => { if (part.isSkinnedMesh) part.frustumCulled = false; });
                scene.updateMatrixWorld(true);
                box.setFromObject(model, true);
                const center = box.getCenter(new THREE.Vector3());
                const span = Math.max(...box.getSize(new THREE.Vector3()).toArray()) * .64;
                const camera = new THREE.OrthographicCamera(-span, span, span, -span, .01, 50);
                const rows = (human ? ['Idle', 'Walking_A', 'Running_A', 'Idle'] : ['Idle', 'Walk', 'Gallop', 'Eating'])
                    .map((name, i) => [index * 4 + i, name]);
                if (human) ['Swim', 'Tread', 'Fishing', 'Reel'].forEach((name, i) => rows.push([40 + index * 4 + i, name]));
                if (human) tackle[id] = { fish: [], reel: [] };
                for (const [row, name] of rows) {
                    const angling = name === 'Fishing' || name === 'Reel';
                    rod.visible = angling;
                    // Extend the tile at its top and left, so the pole fits at full length.
                    camera.left = angling ? -span * 2.5 : -span;
                    camera.top = angling ? span * 2.5 : span;
                    camera.updateProjectionMatrix();
                    mixer.stopAllAction();
                    const motion = clip(name);
                    const action = mixer.clipAction(motion).reset().play();
                    action.setLoop(THREE.LoopOnce, 1);
                    action.clampWhenFinished = true;
                    mixer.setTime(0);
                    scene.updateMatrixWorld(true);
                    const water = name === 'Swim' || name === 'Tread';
                    const focus = center.clone();
                    const direction = new THREE.Vector3(-4, 1.35, -2.3);
                    let surface;
                    if (water) {
                        focus.copy(new THREE.Box3().setFromObject(model, true).getCenter(new THREE.Vector3()));
                        const neck = model.getObjectByName('neck').getWorldPosition(new THREE.Vector3());
                        surface = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(neck.y - (name === 'Swim' ? .04 : .08)));
                        focus.y = -surface.constant;
                        direction.y = 2.7;
                    }
                    camera.position.copy(focus).add(direction);
                    camera.lookAt(focus);
                    camera.updateMatrixWorld();
                    for (let frame = 0; frame < frames; frame++) {
                        mixer.setTime(motion.duration * frame / (name === 'Reel' ? frames - 1 : frames));
                        if (angling) {
                            model.getObjectByName('rodgripr').getWorldPosition(hand);
                            model.getObjectByName('rodguider').getWorldPosition(shaft).sub(hand).normalize();
                            rod.position.copy(hand);
                            rod.quaternion.setFromUnitVectors(up, shaft);
                            tip.copy(hand).addScaledVector(shaft, 1.72);
                            const frameUV = [...uv(hand, camera), ...uv(tip, camera)];
                            if (frameUV.some(v => v <= 0 || v >= 1)) throw new Error(id + '/' + name + ' cropped at frame ' + frame);
                            tackle[id][name === 'Fishing' ? 'fish' : 'reel'].push(frameUV);
                        }
                        renderer.clippingPlanes = [];
                        renderer.render(scene, camera);
                        ctx.globalAlpha = water ? .24 : 1;
                        ctx.drawImage(renderer.domElement, frame * tile, row * tile);
                        if (water) {
                            renderer.clippingPlanes = [surface];
                            renderer.render(scene, camera);
                            ctx.globalAlpha = 1;
                            ctx.drawImage(renderer.domElement, frame * tile, row * tile);
                        }
                    }
                }
                mixer.stopAllAction();
                mixer.uncacheRoot(model);
                scene.remove(model);
                model.traverse(part => {
                    if (!part.isMesh) return;
                    part.geometry.dispose();
                    for (const material of [].concat(part.material)) {
                        material.map?.dispose();
                        material.dispose();
                    }
                });
            }
            renderer.dispose();
            return { webp: atlas.toDataURL('image/webp', .90).split(',')[1], tackle };
        });
        fs.writeFileSync(output, Buffer.from(webp, 'base64'));
        fs.writeFileSync(path.join(source, 'map-tackle.json'), JSON.stringify(tackle) + '\n');
    } finally {
        await browser.close();
    }
}
bake().catch(err => { console.error(err); process.exitCode = 1; });
