// Injected inside play() in the local test response only. Keep the real frame,
// camera and renderer, but advance the simulation independently of GPU speed.
window.captureView = ([x, z, heading, tilt, zoom]) => {
    garden.resumeWalk();
    reset();
    resident.position.set(x, floor(x, z), z);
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
    frame(1000 + 1000 / 60);
    const gl = renderer.getContext();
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
        mobile, terrain, viewport: [innerWidth, innerHeight], dpr: devicePixelRatio,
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
frame(1000);
