/*
 * BLUE HORIZON — JergBuilder SHADERS mod
 * Version 2.1.0 — conservative BSL-inspired per-material shading.
 *
 * Keeps the game's original material colors and lighting intact.
 * Controls: BlueHorizon.setIntensity(0..100), enable(), disable()
 */
(() => {
  'use strict';
  if (window.BlueHorizon?.installed) return;

  let attempts = 0;
  const timer = setInterval(() => {
    attempts++;
    if (window.THREE && window.scene && window.renderer) {
      clearInterval(timer);
      install();
    } else if (attempts >= 120) {
      clearInterval(timer);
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
      exposure: renderer.toneMappingExposure,
      shadowType: renderer.shadowMap.type,
      shadowEnabled: renderer.shadowMap.enabled
    };

    const settings = { intensity: 38, enabled: true };
    const patched = new WeakSet();
    const liveShaders = new Set();
    const skyTint = new THREE.Color(0x91bfe8);
    const fogTint = new THREE.Color(0xb5d3ed);
    const originalAdd = scene.add;

    function patchMaterial(material) {
      if (!material?.isMaterial || patched.has(material)) return;
      patched.add(material);

      const previousCompile = material.onBeforeCompile;
      const previousKey = material.customProgramCacheKey?.bind(material);

      material.onBeforeCompile = function(shader, activeRenderer) {
        if (previousCompile) previousCompile.call(this, shader, activeRenderer);

        // Apply a very restrained cool tint to the material albedo BEFORE
        // Three.js calculates its normal lighting. This preserves the
        // original texture, block color, brightness and directional shading.
        if (!shader.fragmentShader.includes('#include <color_fragment>')) {
          return;
        }

        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <common>',
          '#include <common>\nuniform float blueHorizonStrength;'
        );

        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
            vec3 bhCoolAlbedo = diffuseColor.rgb * vec3(0.985, 1.005, 1.025);
            diffuseColor.rgb = mix(diffuseColor.rgb, bhCoolAlbedo, blueHorizonStrength * 0.55);
          `
        );

        shader.uniforms.blueHorizonStrength = {
          value: settings.enabled ? settings.intensity / 100 : 0
        };
        liveShaders.add(shader);
      };

      material.customProgramCacheKey = () =>
        (previousKey ? previousKey() : '') + '|blue-horizon-safe-v2';
      material.needsUpdate = true;
    }

    function patchMesh(mesh) {
      if (!mesh?.isMesh) return;
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      materials.forEach(patchMaterial);
      // Keep existing castShadow/receiveShadow settings; don't force every
      // object to cast shadows, which can make the voxel world too dark.
    }

    function patchTree(object) {
      if (!object) return;
      if (object.isMesh) patchMesh(object);
      object.traverse?.(child => {
        if (child !== object) patchMesh(child);
      });
    }

    scene.traverse(patchMesh);
    scene.add = function(...objects) {
      const result = originalAdd.apply(this, objects);
      objects.forEach(patchTree);
      return result;
    };

    function apply() {
      const strength = settings.enabled ? settings.intensity / 100 : 0;

      liveShaders.forEach(shader => {
        if (shader.uniforms?.blueHorizonStrength) {
          shader.uniforms.blueHorizonStrength.value = strength;
        }
      });

      if (settings.enabled) {
        // Subtle fog; do not override tone mapping, exposure or shadow quality.
        scene.fog = new THREE.FogExp2(fogTint, 0.00018 + strength * 0.00045);
        if (original.background?.isColor && scene.background?.isColor) {
          scene.background.copy(original.background).lerp(skyTint, strength * 0.12);
        }
      } else {
        scene.fog = original.fog;
        renderer.toneMapping = original.toneMapping;
        renderer.toneMappingExposure = original.exposure;
        renderer.shadowMap.type = original.shadowType;
        renderer.shadowMap.enabled = original.shadowEnabled;
        if (original.background?.isColor && scene.background?.isColor) {
          scene.background.copy(original.background);
        }
      }
    }

    function setIntensity(value) {
      const n = Number(value);
      settings.intensity = Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 38;
      apply();
    }

    function enable() {
      settings.enabled = true;
      apply();
    }

    function disable() {
      settings.enabled = false;
      apply();
    }

    window.BlueHorizon = {
      installed: true,
      name: 'Blue Horizon',
      version: '2.1.0',
      category: 'SHADERS',
      enable,
      disable,
      setIntensity,
      getIntensity: () => settings.intensity,
      isEnabled: () => settings.enabled,
      refresh: () => scene.traverse(patchMesh)
    };

    apply();
    console.info('[Blue Horizon] Safe per-material shading enabled.');
  }
})();
