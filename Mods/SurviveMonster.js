/*
 * SURVIVE MONSTER — JergBuilder Survival Mod
 * Version 1.1.0
 * Load from K > Mods after entering a Survival world.
 */
(() => {
  'use strict';
  if (window.SurviveMonster?.installed) {
    console.info('[Survive Monster] Already running.');
    return;
  }

  let tries = 0;
  const waitForWorld = setInterval(() => {
    tries++;
    const mode = window.survivalMode;
    if (mode && window.THREE && window.scene && window.player) {
      clearInterval(waitForWorld);
      install(mode, window.THREE, window.scene);
    } else if (tries >= 240) {
      clearInterval(waitForWorld);
      console.error('[Survive Monster] No Survival world found. Create or enter a Survival world, then upload this mod again.');
      alert('Survive Monster needs an active Survival world. Enter a Survival world, then load the mod again from K > Mods.');
    }
  }, 250);

  function install(mode, THREE, scene) {
    const originalSpawn = mode.spawnMob.bind(mode);
    const originalClear = mode.clearMobs.bind(mode);
    const monsters = new Set();
    const palettes = [
      { body: 0x557d45, dark: 0x293d2a, eyes: 0xff2929 },
      { body: 0x68788d, dark: 0x303b4b, eyes: 0xff6a24 },
      { body: 0x876448, dark: 0x493326, eyes: 0xffd34e }
    ];

    function part(parent, size, color, x, y, z, emissive = 0) {
      const material = new THREE.MeshLambertMaterial({
        color,
        emissive,
        emissiveIntensity: emissive ? 0.8 : 0
      });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    }

    function makeMonster(x, y, z) {
      const palette = palettes[Math.floor(Math.random() * palettes.length)];
      const root = new THREE.Group();
      root.position.set(x + 0.5, y, z + 0.5);
      root.userData.surviveMonster = true;

      part(root, [0.72, 0.82, 0.42], palette.body, 0, 0.82, 0);
      const head = part(root, [0.62, 0.62, 0.62], palette.body, 0, 1.52, 0);
      part(root, [0.15, 0.12, 0.05], palette.eyes, -0.16, 1.57, 0.32, palette.eyes);
      part(root, [0.15, 0.12, 0.05], palette.eyes, 0.16, 1.57, 0.32, palette.eyes);
      part(root, [0.27, 0.07, 0.05], palette.dark, 0, 1.34, 0.32);

      const arms = [
        part(root, [0.22, 0.76, 0.24], palette.dark, -0.49, 0.83, 0),
        part(root, [0.22, 0.76, 0.24], palette.dark, 0.49, 0.83, 0)
      ];
      const legs = [
        part(root, [0.25, 0.48, 0.28], palette.dark, -0.19, 0.24, 0),
        part(root, [0.25, 0.48, 0.28], palette.dark, 0.19, 0.24, 0)
      ];
      scene.add(root);

      const mob = {
        mesh: root,
        attack: 0,
        limbs: [...arms, ...legs],
        head,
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
      version: '1.1.0',
      category: 'SURVIVAL',
      spawn() { mode.spawnMob(window.player); },
      clear() { mode.clearMobs(); },
      uninstall() {
        active = false;
        mode.clearMobs();
        mode.spawnMob = originalSpawn;
        mode.clearMobs = originalClear;
        delete window.SurviveMonster;
      }
    };

    window.SurviveMonster = api;
    animate();
    console.info('[Survive Monster] v1.1.0 loaded successfully.');
    console.info('[Survive Monster] Monsters spawn automatically at night. Try SurviveMonster.spawn() to test now.');
  }
})();
