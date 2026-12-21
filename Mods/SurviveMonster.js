/*
 * SURVIVE MONSTER — JergBuilder Survival Mod
 * Version 1.2.0
 * Load from K > Mods after entering a Survival world.
 */
(() => {
  'use strict';
  if (window.SurviveMonster?.installed) {
    console.info('[Survive Monster] Already running.');
    return;
  }

  let installedMode = null;
  let waitTimer = null;

  // Mods can be loaded from the title screen. Keep waiting until a Survival
  // world is created, instead of timing out before the player enters one.
  function waitForWorld() {
    if (waitTimer) clearInterval(waitTimer);
    waitTimer = setInterval(() => {
      const mode = window.survivalMode;
      if (mode && window.THREE && window.scene && window.player) {
        clearInterval(waitTimer);
        waitTimer = null;
        if (window.SurviveMonster?.installed) return;
        install(mode, window.THREE, window.scene);
      }
    }, 300);
  }

  waitForWorld();

  function install(mode, THREE, scene) {
    const originalSpawn = mode.spawnMob.bind(mode);
    const originalClear = mode.clearMobs.bind(mode);
    const monsters = new Set();
    const palettes = [
      { body: 0x557d45, dark: 0x293d2a, eyes: 0xff2929 },
      { body: 0x68788d, dark: 0x303b4b, eyes: 0xff6a24 },
      { body: 0x876448, dark: 0x493326, eyes: 0xffd34e }
    ];

    function part(parent, size, color, x, y, z, options = {}) {
      const material = new THREE.MeshLambertMaterial({
        color,
        emissive: options.emissive || 0x000000,
        emissiveIntensity: options.emissive ? 1.1 : 0
      });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    }

    function makeMonster(x, y, z) {
      const palette = palettes[Math.floor(Math.random() * palettes.length)];
      const root = new THREE.Group();
      root.position.set(x + 0.5, y, z + 0.5);
      root.userData.surviveMonster = true;

      // Main creature silhouette: broad shoulders, hunched body and long arms.
      const body = new THREE.Group();
      body.position.y = 0.05;
      root.add(body);
      part(body, [0.92, 0.92, 0.52], palette.body, 0, 0.98, 0);
      part(body, [0.68, 0.42, 0.48], palette.dark, 0, 0.48, 0.02);
      part(body, [0.18, 0.56, 0.18], palette.dark, -0.24, 0.92, 0.29);
      part(body, [0.18, 0.56, 0.18], palette.dark, 0.24, 0.92, 0.29);

      const head = new THREE.Group();
      head.position.set(0, 1.72, 0.02);
      body.add(head);
      part(head, [0.72, 0.68, 0.66], palette.body, 0, 0, 0);
      part(head, [0.16, 0.14, 0.07], palette.eyes, -0.19, 0.08, 0.35, { emissive: palette.eyes });
      part(head, [0.16, 0.14, 0.07], palette.eyes, 0.19, 0.08, 0.35, { emissive: palette.eyes });
      part(head, [0.34, 0.11, 0.08], 0x171313, 0, -0.19, 0.35);
      // Uneven horns and cheek spikes give each monster a recognizable face.
      part(head, [0.16, 0.38, 0.16], palette.dark, -0.24, 0.48, -0.02).rotation.z = 0.28;
      part(head, [0.16, 0.38, 0.16], palette.dark, 0.24, 0.48, -0.02).rotation.z = -0.28;
      part(head, [0.18, 0.22, 0.18], palette.dark, -0.39, -0.12, 0.02);
      part(head, [0.18, 0.22, 0.18], palette.dark, 0.39, -0.12, 0.02);

      const arms = [
        part(body, [0.25, 0.82, 0.28], palette.dark, -0.62, 0.91, 0),
        part(body, [0.25, 0.82, 0.28], palette.dark, 0.62, 0.91, 0)
      ];
      arms[0].rotation.z = -0.12;
      arms[1].rotation.z = 0.12;

      // Three blocky claws on each hand.
      for (const side of [-1, 1]) {
        for (let claw = -1; claw <= 1; claw++) {
          part(body, [0.075, 0.25, 0.09], 0xb8b6a5, side * (0.62 + claw * 0.09), 0.40, 0.08 + claw * 0.1)
            .rotation.z = side * -0.18;
        }
      }

      const legs = [
        part(body, [0.29, 0.55, 0.32], palette.dark, -0.23, 0.22, 0),
        part(body, [0.29, 0.55, 0.32], palette.dark, 0.23, 0.22, 0)
      ];
      part(body, [0.38, 0.16, 0.48], palette.dark, -0.23, -0.04, 0.08);
      part(body, [0.38, 0.16, 0.48], palette.dark, 0.23, -0.04, 0.08);

      scene.add(root);
      const mob = {
        mesh: root,
        attack: 0,
        limbs: [...arms, ...legs],
        head,
        body,
        phase: Math.random() * Math.PI * 2,
        _surviveMonster: true
      };
      monsters.add(mob);
      return mob;
    }

    // The built-in SurvivalMode.update() already handles night spawning,
    // chasing, player damage, health, and daytime cleanup.
    mode.spawnMob = function(player) {
      if (!player?.position) return;
      const angle = Math.random() * Math.PI * 2;
      const distance = 12 + Math.random() * 7;
      const x = Math.floor(player.position.x + Math.cos(angle) * distance);
      const z = Math.floor(player.position.z + Math.sin(angle) * distance);
      const y = this.findGround(x, z);
      this.mobs.push(makeMonster(x, y, z));
    };

    // SurvivalMode.clearMobs expects a single Mesh. Dispose our Group safely,
    // while retaining the original cleanup for any normal built-in mobs.
    mode.clearMobs = function() {
      for (const mob of this.mobs) {
        if (mob?._surviveMonster) {
          scene.remove(mob.mesh);
          mob.mesh.traverse(child => {
            if (!child.isMesh) return;
            child.geometry?.dispose();
            if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
            else child.material?.dispose();
          });
          monsters.delete(mob);
        } else if (mob?.mesh) {
          scene.remove(mob.mesh);
          mob.mesh.geometry?.dispose();
          mob.mesh.material?.dispose();
        }
      }
      this.mobs = [];
    };

    let active = true;
    function animate() {
      if (!active) return;
      const t = performance.now() * 0.001;
      for (const mob of monsters) {
        if (!mob.mesh.parent) continue;
        const swing = Math.sin(t * 7 + mob.phase);
        mob.limbs[0].rotation.x = swing * 0.42;
        mob.limbs[1].rotation.x = -swing * 0.42;
        mob.limbs[2].rotation.x = -swing * 0.48;
        mob.limbs[3].rotation.x = swing * 0.48;
        mob.head.rotation.y = Math.sin(t * 1.5 + mob.phase) * 0.08;
      }
      requestAnimationFrame(animate);
    }

    const api = {
      installed: true,
      name: 'Survive Monster',
      version: '1.2.0',
      category: 'SURVIVAL',
      spawn() { mode.spawnMob(window.player); },
      clear() { mode.clearMobs(); },
      uninstall() {
        active = false;
        if (waitTimer) clearInterval(waitTimer);
        mode.clearMobs();
        mode.spawnMob = originalSpawn;
        mode.clearMobs = originalClear;
        delete window.SurviveMonster;
      }
    };

    window.SurviveMonster = api;
    installedMode = mode;
    animate();
    console.info('[Survive Monster] v1.2.0 installed in the active Survival world.');
    console.info('[Survive Monster] Monsters spawn automatically at night. Try SurviveMonster.spawn() to test now.');
  }
})();
