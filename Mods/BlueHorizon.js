/*
 * BLUE HORIZON — JergBuilder SHADERS mod
 * BSL-inspired per-pixel model shading for Three.js 0.160.0.
 *
 * Load this file from the JergBuilder Mods screen.
 * Controls:
 *   BlueHorizon.setIntensity(0..100)
 *   BlueHorizon.enable()
 *   BlueHorizon.disable()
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
      console.warn('[Blue Horizon] Game renderer was not found. Load the mod after entering a world.');
    }
  }, 250);

  function install() {
    const THREE = window.THREE;
    const scene = window.scene;
    const renderer = window.renderer;

    const original = {
      fog: scene.fog,
      toneMapping: renderer.toneMapping,
      exposure: renderer.toneMappingExposure,
      shadowType: renderer.shadowMap.type,
      shadowEnabled: renderer.shadowMap.enabled,
      background: scene.background?.clone?.() || scene.background
    };

    const settings = { intensity: 78, enabled: true };
    const patchedMaterials = new WeakSet();
    const shaderPrograms = new Set();
    const coolSky = new THREE.Color(0x91bce8);
    const fogColor = new THREE.Color(0xa6c9ed);
    const originalAdd = scene.add;

    function patchMaterial(material) {
      if (!material || !material.isMaterial || patchedMaterials.has(material)) return;
      patchedMaterials.add(material);

      const previousCompile = material.onBeforeCompile;
      const previousKey = material.customProgramCacheKey?.bind(material);

      material.onBeforeCompile = function(shader, activeRenderer) {
        if (previousCompile) previousCompile.call(this, shader, activeRenderer);

        shader.vertexShader = shader.vertexShader.replace(
          '#include <common>',
          '#include <common>\nvarying vec3 vBlueHorizonWorldNormal;'
        );
        shader.vertexShader = shader.vertexShader.replace(
          '#include <worldpos_vertex>',
          'vBlueHorizonWorldNormal = normalize(mat3(modelMatrix) * objectNormal);\n#include <worldpos_vertex>'
        );

        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <common>',
          '#include <common>\nvarying vec3 vBlueHorizonWorldNormal;\nuniform float blueHorizonStrength;'
        );
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
            float bhUp = clamp(vBlueHorizonWorldNormal.y * 0.5 + 0.5, 0.0, 1.0);
            float bhSkyFill = mix(0.82, 1.12, bhUp);
            vec3 bhCoolBounce = mix(vec3(0.78, 0.84, 0.96), vec3(0.76, 0.88, 1.08), bhUp);
            vec3 bhLit = outgoingLight * bhCoolBounce * bhSkyFill;
            vec3 bhContrast = (bhLit - vec3(0.5)) * 1.10 + vec3(0.5);
            outgoingLight = mix(outgoingLight, max(bhContrast, vec3(0.0)), blueHorizonStrength);
            #include <opaque_fragment>
          `
        );

        shader.uniforms.blueHorizonStrength = { value: settings.enabled ? settings.intensity / 100 : 0 };
        shaderPrograms.add(shader);
      };

      material.customProgramCacheKey = () =>
        (previousKey ? previousKey() : '') + '|blue-horizon-bsl-v1';
      material.needsUpdate = true;
    }

    function patchMesh(mesh) {
      if (!mesh?.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach(patchMaterial);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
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
      shaderPrograms.forEach(shader => {
        if (shader.uniforms?.blueHorizonStrength) {
          shader.uniforms.blueHorizonStrength.value = strength;
        }
      });

      if (settings.enabled) {
        scene.fog = new THREE.FogExp2(fogColor, 0.0010 + strength * 0.0015);
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.08;
        if (scene.background?.isColor) {
          scene.background.copy(original.background).lerp(coolSky, strength * 0.42);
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
      settings.intensity = Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 78;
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
      version: '2.0.0',
      category: 'SHADERS',
      enable,
      disable,
      setIntensity,
      getIntensity: () => settings.intensity,
      isEnabled: () => settings.enabled,
      refresh: () => scene.traverse(patchMesh)
    };

    apply();
    console.info('[Blue Horizon] BSL-inspired per-model shading enabled.');
  }
})();
