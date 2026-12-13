// Injected only by route.py into an isolated, offline Playwright page.
(() => {
    const cfg = window.routeConfig;
    let seed = 19;
    Math.random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
    localStorage.setItem('riverside.nick', 'Bench');
    localStorage.setItem('riverside.resident', 'resident');
    localStorage.setItem('riverside.hero.chosen', '1');
    localStorage.setItem('riverside.walk.homeplot.v1', '{"mine":["home-2-0"],"home":"home-2-0"}');
    localStorage.setItem('riverside.walk.ride.v1', '{"owned":{"bike":true,"scooter":true}}');
    localStorage.setItem('riverside.graphics.v1', cfg.mode);

    const data = window.routeData = {frames: [], visits: [], errors: [], entries: []};
    addEventListener('fishing-entry', e => data.entries.push(e.detail));
    let phase = 'warmup', start, legStart, goal, castAt, fishingFrames = 0;
    const fail = message => {
        data.errors.push(message);
        data.done = true;
    };
    const capture = (renderer, economy) => {
        const end = performance.now(), {render, memory} = renderer.info;
        const {width, height} = renderer.domElement;
        const row = {end, phase, width, height, economy, mode: document.querySelector('#graphics-mode').value,
            calls: render.calls, triangles: render.triangles, geometries: memory.geometries, textures: memory.textures};
        data.frames.push(row);
        return row;
    };
    window.routeWorld = (renderer, economy, player, field, chunks, ride, yaw, dt, controls) => {
        if (data.done) return;
        const row = capture(renderer, economy);
        const {x, z} = player;
        Object.assign(row, {x, z, yaw, vehicle: ride.riding, chunks: chunks.size, home: field.home(x,z),
            cx: Math.floor((x + .5) / field.size), cz: Math.floor((z + .5) / field.size)});
        if (!row.triangles) return fail('Empty world');
        if (phase === 'warmup') {
            if (!data.graphics) {
                const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
                data.graphics = {webgl: gl.getParameter(gl.VERSION),
                    gpu: gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)};
                controls.place(29, 30);
                start = row.end;
                return;
            }
            if (row.end - start < cfg.warmup || !document.querySelector('#status').hidden) return;
            if (Math.hypot(x - 29, z - 30) > .3 || !row.home) return fail('Wrong starting position');
            phase = 'walk';
            goal = 36;
            legStart = data.start = row.end;
            controls.go(goal, 30);
            return;
        }
        if (phase === 'return') {
            if (FishingGame.open_ || document.querySelector('#fishing-game')) return fail('Fishing still open');
            if (Math.hypot(x + 4, z - 36) > .3) return fail('Moved during fishing');
            data.returnMs = row.end - data.closed;
            data.done = true;
            return;
        }
        if (phase === 'fishing') return fail('Fishing ended before cast');
        if (row.end - legStart > 90000) return fail('Failed to reach X=' + goal);
        if ((ride.riding || 'walk') !== phase) return fail('Unexpected dismount');
        controls.rotate(dt * .95);
        if (Math.hypot(x - goal, z - 30) > .28) return;
        if (row.home !== (goal === 29) || row.cx !== (goal === 29 ? 0 : 1))
            return fail('Route did not cross the valley and chunk boundaries');
        data.visits.push({phase, x, z, goal, yaw, elapsed: row.end - legStart, frame: data.frames.length - 1});
        legStart = row.end;
        if (phase !== 'walk' && row.end - data.start >= cfg.duration) {
            data.end = row.end;
            ride.dismount();
            controls.place(-4, 36);
            phase = 'fishing';
            data.opened = performance.now();
            controls.fish().catch(error => fail(String(error)));
            return;
        }
        if (phase === 'walk') {
            phase = cfg.vehicle;
            document.querySelector('[data-ride="' + phase + '"]').click();
        } else {
            phase = 'walk';
            ride.dismount();
        }
        goal = goal === 29 ? 36 : 29;
        controls.go(goal, 30);
    };
    window.routeFish = (renderer, economy, state) => {
        if (data.done) return;
        const row = capture(renderer, economy);
        row.state = state;
        if (!row.triangles) return fail('Empty fishing scene');
        if (++fishingFrames === 2) {
            const canvas = renderer.domElement;
            canvas.dispatchEvent(new PointerEvent('pointerdown', {
                bubbles: true, clientX: innerWidth / 2, clientY: innerHeight * .65
            }));
        }
        if (state === 'casting') castAt ??= row.end;
        if (castAt && (cfg.smoke || state !== 'casting')) {
            phase = 'return';
            data.closed = performance.now();
            queueMicrotask(() => document.querySelector('.fg-close').click());
        }
    };
})();
