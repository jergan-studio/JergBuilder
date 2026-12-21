/*
 * BLUE HORIZON — JergBuilder SHADERS mod
 * Version 3.0.0
 * Tree foliage wind, soft blue fill lighting, restrained per-model shading.
 *
 * Load after entering a world. Existing voxel tree leaves are animated.
 * Controls:
 *   BlueHorizon.setIntensity(0..100)
 *   BlueHorizon.setWind(0..2)
 *   BlueHorizon.enable()
 *   BlueHorizon.disable()
 */
(() => {
  'use strict';
  if (window.BlueHorizon?.installed) return;

  let attempts = 0;
  const wait = setInterval(() => {
    attempts++;
    if (window.THREE && window.scene && window.renderer) {
      clearInterval(wait);
      install();
    } else if (attempts >= 120) {
      clearInterval(wait);
      console.warn('[Blue Horizon] Enter a world before loading this shader.');
    }
  }, 250);

  function install() {
    const THREE = window.THREE;
    const scene = window.scene;
    const renderer = window.renderer;

    const original = {
      fog: scene.fog,
      background: scene.background?.clone?.() || scene.background,
      toneMapping: renderer.toneMapping,
      exposure: renderer.toneMappingExposure
    };

    const settings = { intensity: 45, wind: 0.75, enabled: true };
    const leafBlocks = [];
    const patchedMaterials = new WeakSet();
    const shaderRefs = new Set();
    const blueFill = new THREE.HemisphereLight(0x9bcaff, 0x526b82, 0.24);
    blueFill.position.set(0, 30, 0);
    blueFill.name = 'BlueHorizon_SkyFill';
    scene.add(blueFill);

    const skyTint = new THREE.Color(0x91bfe8);
    const fogTint = new THREE.Color(0xb5d3ed);
    const originalAdd = scene.add;
    let animationFrame = 0;
    let elapsed = 0;
    let lastTime = 0;

    function patchMaterial(material) {
      if (!material?.isMaterial || patchedMaterials.has(material)) return;
      patchedMaterials.add(material);

      const oldCompile = material.onBeforeCompile;
      const oldKey = material.customProgramCacheKey?.bind(material);

      material.onBeforeCompile = function(shader, activeRenderer) {
        if (oldCompile) oldCompile.call(this, shader, activeRenderer);
        if (!shader.fragmentShader.includes('#include <color_fragment>')) return;

        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <common>',
          '#include <common>\\nuniform float blueHorizonStrength;'
        );
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
            vec3 bhCool = diffuseColor.rgb * vec3(0.99, 1.015, 1.045);
            diffuseColor.rgb = mix(diffuseColor.rgb, bhCool, blueHorizonStrength * 0.42);
          `
        );

        shader.uniforms.blueHorizonStrength = {
          value: settings.enabled ? settings.intensity / 100 : 0
        };
        shaderRefs.add(shader);
      };

      material.customProgramCacheKey = () =>
        (oldKey ? oldKey() : '') + '|blue-horizon-v3';
      material.needsUpdate = true;
    }

    function registerMesh(mesh) {
      if (!mesh?.isMesh) return;
      const type = String(mesh.userData?.blockType || '').toLowerCase();
      if (type === 'leaves' && !mesh.userData.blueHorizonLeaf) {
        mesh.userData.blueHorizonLeaf = true;
        leafBlocks.push({
          mesh,
          x: mesh.position.x,
          y: mesh.position.y,
          z: mesh.position.z,
          phase: (mesh.position.x * 12.9898 + mesh.position.z * 78.233) % 6.283
        });
      }

      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach(patchMaterial);
    }

    function scan(object) {
      if (!object) return;
      if (object.isMesh) registerMesh(object);
      object.traverse?.(child => {
        if (child !== object) registerMesh(child);
      });
    }

    scene.traverse(registerMesh);
    scene.add = function(...objects) {
      const result = originalAdd.apply(this, objects);
      objects.forEach(scan);
      return result;
    };

    function animate(now) {
      animationFrame = requestAnimationFrame(animate);
      const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0;
      lastTime = now;
      elapsed += dt;

      if (!settings.enabled) return;

      const strength = settings.intensity / 100;
      const wind = settings.wind;

      // Gentle voxel-leaf motion. Each leaf block gets a tiny coordinated
      // offset so whole canopies ripple together rather than shaking randomly.
      for (let i = leafBlocks.length - 1; i >= 0; i--) {
        const leaf = leafBlocks[i];
        if (!leaf.mesh.parent) {
          leafBlocks.splice(i, 1);
          continue;
        }
        const wave = elapsed * 1.15 + leaf.phase;
        const heightFactor = Math.max(0.25, (leaf.y % 8) / 5);
        const sway = wind * strength * heightFactor;
        leaf.mesh.position.x = leaf.x + Math.sin(wave) * 0.045 * sway;
        leaf.mesh.position.z = leaf.z + Math.cos(wave * 0.83) * 0.035 * sway;
      }

      blueFill.intensity = 0.08 + strength * 0.24;
      shaderRefs.forEach(shader => {
        if (shader.uniforms?.blueHorizonStrength) {
          shader.uniforms.blueHorizonStrength.value = strength;
        }
      });
    }

    function apply() {
      const strength = settings.enabled ? settings.intensity / 100 : 0;

      shaderRefs.forEach(shader => {
        if (shader.uniforms?.blueHorizonStrength) {
          shader.uniforms.blueHorizonStrength.value = strength;
        }
      });

      blueFill.visible = settings.enabled;
      blueFill.intensity = settings.enabled ? 0.08 + strength * 0.24 : 0;

      if (settings.enabled) {
        scene.fog = new THREE.FogExp2(fogTint, 0.00018 + strength * 0.00042);
        if (original.background?.isColor && scene.background?.isColor) {
          scene.background.copy(original.background).lerp(skyTint, strength * 0.14);
        }
      } else {
        scene.fog = original.fog;
        if (original.background?.isColor && scene.background?.isColor) {
          scene.background.copy(original.background);
        }
      }
    }

    function setIntensity(value) {
      const n = Number(value);
      settings.intensity = Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 45;
      apply();
    }

    function setWind(value) {
      const n = Number(value);
      settings.wind = Number.isFinite(n) ? Math.max(0, Math.min(2, n)) : 0.75;
    }

    function enable() {
      settings.enabled = true;
      apply();
    }

    function disable() {
      settings.enabled = false;
      // Restore foliage positions immediately when disabled.
      leafBlocks.forEach(leaf => {
        if (leaf.mesh.parent) leaf.mesh.position.set(leaf.x, leaf.y, leaf.z);
      });
      apply();
    }

    window.BlueHorizon = {
      installed: true,
      name: 'Blue Horizon',
      version: '3.0.0',
      category: 'SHADERS',
      enable,
      disable,
      setIntensity,
      setWind,
      getIntensity: () => settings.intensity,
      getWind: () => settings.wind,
      isEnabled: () => settings.enabled,
      refresh: () => scene.traverse(registerMesh),
      leafCount: () => leafBlocks.length
    };

    apply();
    animationFrame = requestAnimationFrame(animate);
    console.info('[Blue Horizon] v3 loaded. Animated leaves:', leafBlocks.length);
  }
})();
