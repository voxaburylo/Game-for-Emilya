/* global THREE, VoxelWorld, materials */
"use strict";

const view = document.querySelector("#view");
const status = document.querySelector("#status");
const intro = document.querySelector("#intro");
const touch = matchMedia("(any-pointer: coarse)").matches;

try {
  startGame();
} catch (error) {
  console.error(error);
  status.textContent = "Не удалось запустить 3D. Проверь, поддерживает ли браузер WebGL.";
}

function startGame() {
  const renderer = new THREE.WebGLRenderer({ canvas: view, antialias: true });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xeac7a3);
  scene.fog = new THREE.FogExp2(0xeac7a3, 0.028);
  const camera = new THREE.PerspectiveCamera(69, 1, 0.05, 110);
  camera.rotation.order = "YXZ";
  camera.rotation.x = -0.48;
  const world = new VoxelWorld();
  const terrain = new THREE.Mesh(world.geometry(), new THREE.MeshBasicMaterial({ vertexColors: true }));
  scene.add(terrain);
  const marker = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1.015, 1.015, 1.015)),
    new THREE.LineBasicMaterial({ color: 0xffe5ab })
  );
  marker.visible = false;
  scene.add(marker);
  const ray = new THREE.Raycaster(undefined, undefined, 0, 6);
  const center = new THREE.Vector2();
  const player = new THREE.Vector3(0.5, 13, 12.5);
  const keys = new Set();
  const joystick = new THREE.Vector2();
  const radius = 0.27;
  const height = 1.74;
  let speedY = 0, grounded = false, jumped = false, selected = 0;
  let messageTimer, lookPointer, lookX, lookY, stickPointer;
  const palette = document.querySelector("#palette");
  const buttons = materials.map(({ name, color }, index) => {
    const button = document.createElement("button");
    const swatch = document.createElement("span");
    swatch.style.backgroundColor = "#" + color.toString(16).padStart(6, "0");
    button.append(swatch, name);
    button.addEventListener("click", () => select(index));
    palette.append(button);
    return button;
  });

  function select(index) {
    selected = index;
    buttons.forEach((button, i) => button.setAttribute("aria-pressed", i === index));
  }
  select(0);

  function overlaps(x, y, z) {
    return player.x + radius > x && player.x - radius < x + 1 &&
      player.y + height > y && player.y < y + 1 &&
      player.z + radius > z && player.z - radius < z + 1;
  }

  function move(axis, distance) {
    player[axis] += distance;
    for (let x = Math.floor(player.x - radius); x <= Math.floor(player.x + radius); x++) {
      for (let y = Math.floor(player.y); y <= Math.floor(player.y + height); y++) {
        for (let z = Math.floor(player.z - radius); z <= Math.floor(player.z + radius); z++) {
          if (world.solid(x, y, z) && overlaps(x, y, z)) {
            player[axis] -= distance;
            return false;
          }
        }
      }
    }
    return true;
  }

  function simulate(dt) {
    const controlsActive = !intro.open;
    const forward = controlsActive ? Number(keys.has("KeyW")) - Number(keys.has("KeyS")) - joystick.y : 0;
    const right = controlsActive ? Number(keys.has("KeyD")) - Number(keys.has("KeyA")) + joystick.x : 0;
    const step = 4.8 * dt / Math.max(1, Math.hypot(forward, right));
    const yaw = camera.rotation.y;
    move("x", (right * Math.cos(yaw) - forward * Math.sin(yaw)) * step);
    move("z", (-right * Math.sin(yaw) - forward * Math.cos(yaw)) * step);
    if (controlsActive && jumped && grounded) speedY = 7.0;
    jumped = false;
    speedY = Math.max(-18, speedY - 20 * dt);
    const falling = speedY < 0;
    const hit = !move("y", speedY * dt);
    grounded = hit && falling;
    if (hit) speedY = 0;
    if (player.y < -15) {
      player.set(0.5, VoxelWorld.ceiling + 1, 12.5);
      speedY = 0;
    }
    camera.position.copy(player);
    camera.position.y += 1.59;
    camera.updateMatrixWorld();
  }

  function aimedBlock() {
    ray.setFromCamera(center, camera);
    const hit = ray.intersectObject(terrain)[0];
    if (!hit) return null;
    const normal = hit.face.normal;
    const cell = hit.point.clone().addScaledVector(normal, -0.001).floor();
    return { cell, normal };
  }

  function edit(placing) {
    if (intro.open) return;
    const target = aimedBlock();
    if (!target) return;
    const { cell, normal } = target;
    if (placing) cell.add(normal);
    const { x, y, z } = cell;
    if (placing && (overlaps(x, y, z) || world.solid(x, y, z))) return;
    if (!world.set(x, y, z, placing ? selected : null)) return;
    terrain.geometry.dispose();
    terrain.geometry = world.geometry();
    if (!world.save()) {
      status.textContent = "Браузер не сохранил изменения.";
      clearTimeout(messageTimer);
      messageTimer = setTimeout(() => { status.textContent = ""; }, 3000);
    }
  }

  function look(dx, dy, sensitivity) {
    camera.rotation.y -= dx * sensitivity;
    camera.rotation.x = THREE.MathUtils.clamp(camera.rotation.x - dy * sensitivity, -1.52, 1.52);
  }

  function lockMouse() {
    if (!touch && view.requestPointerLock) {
      try {
        view.requestPointerLock()?.catch(() => {});
      } catch {
        // Touch and keyboard controls still work when pointer lock is unavailable.
      }
    }
  }

  document.querySelector("#start").addEventListener("click", () => {
    intro.close();
    lockMouse();
  });
  document.querySelector("#help").addEventListener("click", () => intro.showModal());
  document.querySelector("#jump").addEventListener("pointerdown", () => { jumped = true; });
  document.querySelector("#place").addEventListener("click", () => edit(true));
  document.querySelector("#remove").addEventListener("click", () => edit(false));
  document.addEventListener("keydown", (event) => {
    if (intro.open) return;
    keys.add(event.code);
    if (event.code === "Space") {
      event.preventDefault();
      if (!event.repeat) jumped = true;
    }
    if (/^Digit[1-4]$/.test(event.code)) select(Number(event.code.at(-1)) - 1);
  });
  document.addEventListener("keyup", (event) => keys.delete(event.code));
  window.addEventListener("blur", () => { keys.clear(); joystick.set(0, 0); });
  document.addEventListener("pointerlockerror", () => {
    status.textContent = "Обзор доступен перетаскиванием по полю.";
    clearTimeout(messageTimer);
    messageTimer = setTimeout(() => { status.textContent = ""; }, 3000);
  });
  view.addEventListener("contextmenu", (event) => event.preventDefault());
  document.addEventListener("mousemove", (event) => {
    if (document.pointerLockElement === view) look(event.movementX, event.movementY, 0.0026);
  });

  view.addEventListener("pointerdown", (event) => {
    if (intro.open) return;
    if (event.pointerType === "mouse") {
      if (document.pointerLockElement === view || event.button === 2 || event.shiftKey) {
        if (event.button < 3 && event.button !== 1) edit(event.button === 2);
        return;
      }
    }
    if (lookPointer !== undefined) return;
    lookPointer = event.pointerId;
    lookX = event.clientX;
    lookY = event.clientY;
    view.setPointerCapture(event.pointerId);
  });
  view.addEventListener("pointermove", (event) => {
    if (event.pointerId !== lookPointer) return;
    look(event.clientX - lookX, event.clientY - lookY, 0.005);
    lookX = event.clientX;
    lookY = event.clientY;
  });
  view.addEventListener("lostpointercapture", (event) => {
    if (event.pointerId === lookPointer) lookPointer = undefined;
  });
  const stick = document.querySelector("#stick");
  const thumb = stick.firstElementChild;

  function pointStick(event) {
    if (event.pointerId !== stickPointer) return;
    const bounds = stick.getBoundingClientRect();
    const travel = bounds.width * 0.34;
    joystick.set((event.clientX - bounds.left - bounds.width / 2) / travel,
      (event.clientY - bounds.top - bounds.height / 2) / travel).clampLength(0, 1);
    thumb.style.transform = "translate(" + joystick.x * travel + "px," + joystick.y * travel + "px)";
  }

  stick.addEventListener("pointerdown", (event) => {
    if (stickPointer !== undefined) return;
    stickPointer = event.pointerId;
    stick.setPointerCapture(event.pointerId);
    pointStick(event);
  });
  stick.addEventListener("pointermove", pointStick);
  stick.addEventListener("lostpointercapture", (event) => {
    if (event.pointerId !== stickPointer) return;
    stickPointer = undefined;
    joystick.set(0, 0);
    thumb.style.transform = "";
  });

  function resize() {
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65));
    renderer.setSize(view.clientWidth, view.clientHeight, false);
    camera.aspect = view.clientWidth / view.clientHeight;
    camera.updateProjectionMatrix();
  }

  window.addEventListener("resize", resize);
  resize();
  intro.showModal();
  let last = performance.now(), elapsed = 0;
  renderer.setAnimationLoop((now) => {
    elapsed += Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    while (elapsed >= 1 / 120) {
      simulate(1 / 120);
      elapsed -= 1 / 120;
    }
    const target = intro.open ? null : aimedBlock();
    marker.visible = Boolean(target);
    if (target) marker.position.copy(target.cell).addScalar(0.5);
    renderer.render(scene, camera);
  });
}
