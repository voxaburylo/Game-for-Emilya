// Injected inside play() in the local test response only. Keep the real frame,
// camera and renderer, but advance the simulation independently of GPU speed.
let detailCamera;
window.captureView = ([x, z, heading, tilt, zoom, detail]) => {
    detailCamera = detail;
    garden.resumeWalk();
    reset();
    resident.position.set(x, floor(x, z), z);
    globalThis.walkZones?.start(resident.position);   // the territory of this view, without its loading screen
    resident.rotation.y = heading;
    yaw = heading;
    pitch = tilt;
    zoomScale = zoom;
    followDistance = 11.5 * zoom;
    // Normally the terrain queue loads one chunk per frame. Drain it before
    // the screenshot, including the time-sliced grass around the resident.
    for (let i = 0; i < 100; ++i) {
        wilderness.update(x, z);
        grassBlades.update(x, z);
    }
    // Парки, рынок и площадки (city-parts.js) строятся по одному: построить все соседние.
    for (let i = 0; i < 12; ++i) city.parts?.update(.7, resident.position);
    const gl = renderer.getContext(), mesh = grassBlades.mesh;
    const attributes = [mesh.instanceMatrix, mesh.instanceColor, mesh.geometry.getAttribute('grassReach')];
    const grass = {uploads: 0, bytes: 0, hash: 2166136261};
    const upload = gl.bufferSubData;
    gl.bufferSubData = function(target, offset, data, start = 0, length = 0) {
        if (attributes.some(a => a.array.buffer === data.buffer)) {
            grass.uploads++;
            grass.bytes += (length || data.length - start) * data.BYTES_PER_ELEMENT;
        }
        return upload.apply(this, arguments);
    };
    try { frame(1000 + 1000 / 60); } finally { gl.bufferSubData = upload; }
    grass.count = mesh.count;
    for (const a of attributes) {
        const words = new Uint32Array(a.array.buffer, a.array.byteOffset, mesh.count * a.itemSize);
        for (const word of words) grass.hash = Math.imul(grass.hash ^ word, 16777619) >>> 0;
    }
    const program = renderer.properties.get(land.material).currentProgram.program;
    const terrain = {linked: gl.getProgramParameter(program, gl.LINK_STATUS),
        samplerCount: 0, samplers: [], textureUnits: gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS)};
    const types = [gl.SAMPLER_2D, gl.SAMPLER_CUBE, gl.SAMPLER_2D_SHADOW, gl.SAMPLER_2D_ARRAY];
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
        const u = gl.getActiveUniform(program, i);
        if (types.includes(u.type)) {
            terrain.samplers.push(u.name);
            terrain.samplerCount += u.size;
        }
    }
    const mode = document.getElementById('graphics-mode');
    const rect = renderer.domElement.getBoundingClientRect();
    return {
        mobile, terrain, grass,
        samples: gl.getParameter(gl.SAMPLES),
        treeCoverage: templates.get('forest_oak').material.alphaToCoverage,
        waterTriangles: Math.min(water.geometry.index.count, water.geometry.drawRange.count) / 3,
        viewport: [innerWidth, innerHeight], dpr: devicePixelRatio,
        mode: mode.value, stored: localStorage.getItem('riverside.graphics.v1'),
        options: Array.from(mode.options, o => o.value),
        canvas: [rect.width, rect.height], cores: navigator.hardwareConcurrency, memory: navigator.deviceMemory,
        player: resident.position.toArray(), camera: camera.position.toArray(),
        orientation: camera.quaternion.toArray(), fov: camera.fov,
        fog: [scene.fog.near, scene.fog.far], shadows: renderer.shadowMap.enabled,
        webgl: gl.getParameter(gl.VERSION), antialias: gl.getContextAttributes()?.antialias,
        buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight], ratio: renderer.getPixelRatio(),
        calls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
        lost: gl.isContextLost(), glError: gl.getError()
    };
};
// Two synchronous draws keep asset readiness, lighting, wind and animation
// identical. Only this offline check forces GPU readback and a full upload.
window.compareLandscape = () => {
    const gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    function draw(filtered) {
        const rows = [land, water].map(m => [m, m.onBeforeRender, m.onAfterRender]);
        try {
            if (filtered) landscape.begin(camera);
            else {
                for (const [m] of rows) m.onBeforeRender = m.onAfterRender = () => {};
                scene.traverse(m => { if (m.isInstancedMesh) m.instanceMatrix.needsUpdate = true; });
            }
            renderer.shadowMap.needsUpdate = true;
            renderer.render(scene, camera);
            const rgba = new Uint8Array(w * h * 4);
            gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
            return { pixels: new Uint32Array(rgba.buffer), count: renderer.info.render.triangles };
        } finally {
            for (const [m, before, after] of rows) {
                m.onBeforeRender = before;
                m.onAfterRender = after;
            }
            if (filtered) landscape.end();
        }
    }
    const a = draw(false), b = draw(true);
    let changedPixels = 0;
    for (let i = 0; i < a.pixels.length; i++) if (a.pixels[i] !== b.pixels[i]) changedPixels++;
    return {full: a.count, filtered: b.count, changedPixels, glError: gl.getError()};
};
// Feed a repeatable timeline into the real quality controller without
// pretending Chromium rendered at these rates. Capture uses the resulting GL buffer.
window.simulateRecovery = () => {
    const gl = renderer.getContext(), size = () => [gl.drawingBufferWidth, gl.drawingBufferHeight];
    const initial = size();
    for (let i = 0; i < 216; i++) graphics.pace(1 / 12, false);
    const low = size(), recovery = [];
    for (let i = 1; i <= 1800; i++) {
        graphics.pace(i % 120 === 0 ? .1 : 1 / 30, false);
        if (i % 30 === 0) recovery.push(size());
    }
    return {initial, low, recovery};
};
frame(1000);
