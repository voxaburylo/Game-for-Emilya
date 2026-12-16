// Loaded only in the local benchmark response. Reproduce the same camera
// track by wall time, regardless of how many frames the device can draw.
const track = (() => {
    const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    const result = window.routeResult = {
        webgl: gl.getParameter(gl.VERSION),
        gpu: gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
        threads: navigator.hardwareConcurrency, mode: graphics.mode, frames: []
    };
    // Bytes updated in existing GL buffers. This excludes new allocations
    // and texture uploads, so do not interpret it as total GPU bandwidth.
    let uploads = 0;
    const put = gl.bufferSubData;
    gl.bufferSubData = function(target, offset, data, first = 0, count = 0) {
        const unit = data.BYTES_PER_ELEMENT || 1;
        uploads += count ? count * unit : data.byteLength - first * unit;
        return put.apply(this, arguments);
    };
    let start, phaseStart, previous, pending, run = 0;
    garden.resumeWalk();
    reset();
    function move(now) {
        if (start === undefined) start = phaseStart = now;
        const t = (now - start) / 1000;
        if (pending) {
            pending.ms = now - previous;
            result.frames.push(pending);
            pending = null;
            // With software rendering the first two frames can take many
            // seconds. Do not count a loading frame as the start of a lap.
            const duration = now - phaseStart;
            if (run === 0 ? duration >= 10000 && result.frames.length >= 8 : duration >= 30000) {
                phaseStart = now;
                run++;
            }
        }
        if (run > 3) {
            result.lost = gl.isContextLost();
            result.glError = gl.getError();
            result.done = true;
            return false;
        }
        // Bank to meadow and back. Do not steer through the collision solver.
        const k = (1 - Math.cos((run ? now - phaseStart : 0) * Math.PI / 15000)) * .5;
        const x = -4 - 13 * k, z = 42 - 11 * k;
        resident.position.set(x, floor(x, z), z);
        yaw = .24 - 1.41 * k;
        pitch = .23 - .01 * k;
        zoomScale = .60 - .02 * k;
        followDistance = 11.5 * zoomScale;
        focusHeight = resident.position.y;
        resident.rotation.y = yaw;
        previous = now;
        uploads = 0;
        pending = {run, t, x, z};
        return true;
    }
    function sampled() {
        const info = renderer.info;
        Object.assign(pending, {
            uploads, buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight],
            calls: info.render.calls, triangles: info.render.triangles,
            textures: info.memory.textures,
            water: Math.min(water.geometry.index.count, water.geometry.drawRange.count) / 3
        });
    }
    return {move, sampled};
})();
