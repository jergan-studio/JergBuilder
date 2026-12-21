/*
 * SURVIVE MONSTER — JergBuilder Survival Mod
 * Version 1.0.0
 *
 * Load this .js file from the Mods menu (press K) while inside a Survival world.
 * Adds custom hostile monsters to the existing night survival system.
 */
(() => {
  'use strict';
  if (window.SurviveMonster?.installed) {
    console.info('[Survive Monster] Already installed.');
    return;
  }

  let checks = 0;
  const wait = setInterval(() => {
    checks++;
    const mode = window.survivalMode;
    if (mode && window.THREE && window.scene) {
      clearInterval(wait);
      install(mode, window.THREE, window.scene);
    } else if (checks >= 120) {
      clearInterval(wait);
      console.warn('[Survive Monster] Enter a Survival world first, then load this mod from K → Mods.');
    }
  }, 250);

  function install(mode, THREE, scene) {
    const originalSpawn = mode.spawnMob.bind(mode);
    const originalClear = mode.clearMobs.bind(mode);
    const parts = [];
    const clockStart = performance.now();

    const palettes = [
      { skin: 0x527c45, dark: 0x263d27, eye: 0xff3434 },
      { skin: 0x65758c, dark: 0x30394a, eye: 0xff4b18 },
      { skin: 0x806044, dark: 0x422d24, eye: 0xffcc33 }
    ];

    function box(parent, size, color, position, emissive = 0x000000) {
      const material = new THREE.MeshLambertMaterial({
        color,
        emissive,
        emissiveIntensity: emissive ? 0.9 : 0
      });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
      mesh.position.set(...position);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      parts.push(mesh);
      return mesh;
    }

    function createMonster(x, y, z) {
      const palette = palettes[Math.floor(Math.random() * palettes.length)];
      const root = new THREE.Group();
      root.position.set(x + 0.5, y, z + 0.5);
      root.userData.surviveMonster = true;

      const torso = box(root, [0.72, 0.82, 0.42], palette.skin, [0, 0.82, 0]);
      const head = box(root, [0.62, 0.62, 0.62], palette.skin, [0, 1.52, 0]);
      box(root, [0.16, 0.13, 0.045], palette.eye, [-0.16, 1.57, 0.32], palette.eye);
      box(root, [0.16, 0.13, 0.045], palette.eye, [0.16, 1.57, 0.32], palette.eye);
      box(root, [0.28, 0.08, 0.05], palette.dark, [0, 1.35, 0.32]);

      const leftArm = box(root, [0.22, 0.78, 0.24], palette.dark, [-0.49, 0.83, 0]);
      const rightArm = box(root, [0.22, 0.78, 0.24], palette.dark, [0.49, 0.83, 0]);
      const leftLeg = box(root, [0.25, 0.48, 0.28], palette.dark, [-0.19, 0.24, 0]);
      const rightLeg = box(root, [0.25, 0.48, 0.28], palette.dark, [0.19, 0.24, 0]);

      scene.add(root);
      return {
        mesh: root,
        attack: 0,
        limbs: [leftArm, rightArm, leftLeg, rightLeg],
        phase: Math.random() * Math.PI * 2,
        head
      };
    }

    mode.spawnMob = function(player) {
      const angle = Math.random() * Math.PI * 2;
      const distance = 12 + Math.random() * 8;
      const x = Math.floor(player.position.x + Math.cos(angle) * distance);
      const z = Math.floor(player.position.z + Math.sin(angle) * distance);
      const y = mode.findGround(x, z);
      const mob = createMonster(x, y, z);
      mode.mobs.push(mob);
    };

    mode.clearMobs = function() {
      mode.mobs.forEach(mob => {
        scene.remove(mob.mesh);
        mob.mesh.traverse?.(child => {
          if (child.isMesh) {
            child.geometry?.dispose();
            if (Array.isArray(child.material)) child.material.forEach(m => m.dispose());
            else child.material?.dispose();
          }
        });
      });
      mode.mobs = [];
    };

    function animate() {
      if (window.SurviveMonster !== api) return;
      const elapsed = (performance.now() - clockStart) / 1000;
      for (const mob of mode.mobs) {
        if (!mob.mesh?.userData?.surviveMonster) continue;
        const moving = Math.sin(elapsed * 7 + mob.phase);
        const [leftArm, rightArm, leftLeg, rightLeg] = mob.limbs;
        leftArm.rotation.x = moving * 0.42;
        rightArm.rotation.x = -moving * 0.42;
        leftLeg.rotation.x = -moving * 0.48;
        rightLeg.rotation.x = moving * 0.48;
        mob.head.rotation.y = Math.sin(elapsed * 1.5 + mob.phase) * 0.08;
      }
      requestAnimationFrame(animate);
    }

    const api = {
      installed: true,
      name: 'Survive Monster',
      version: '1.0.0',
      category: 'SURVIVAL',
      uninstall() {
        mode.clearMobs();
        mode.spawnMob = originalSpawn;
        mode.clearMobs = originalClear;
        delete window.SurviveMonster;
      },
      spawn: () => mode.spawnMob(window.player),
      clear: () => mode.clearMobs()
    };

    window.SurviveMonster = api;
    animate();
    console.info('[Survive Monster] Installed. Hostile monsters now appear at night.');
  }
})();
