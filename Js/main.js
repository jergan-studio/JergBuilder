import * as THREE from 'three';
import { Player } from './player.js';
import { SurvivalMode } from './survival.js';
import { MapGenerator } from '../Map/mapGenerator.js';

// --- 0. EXPOSE GLOBALS FOR MODS & SHADERS ---
window.THREE = THREE;

// --- 1. MENU SYSTEM & NAVIGATION ---
const panels = {
    title: document.getElementById('menu-title'),
    worlds: document.getElementById('menu-worlds'),
    mods: document.getElementById('menu-mods'),
    skin: document.getElementById('menu-skin'),
    settings: document.getElementById('menu-settings'),
    pause: document.getElementById('menu-pause')
};

function showScreen(screenKey) {
    Object.keys(panels).forEach(key => {
        if (panels[key]) panels[key].classList.add('hidden');
    });

    if (panels[screenKey]) {
        panels[screenKey].classList.remove('hidden');
    }
}

function bindClick(id, callback) {
    const el = document.getElementById(id);
    if (el) {
        el.addEventListener('click', (e) => {
            e.stopPropagation();
            e.preventDefault();
            callback(e);
        });
    }
}

// Navigation Bindings
bindClick('btn-worlds', () => showScreen('worlds'));
bindClick('btn-mods', () => showScreen('mods'));
bindClick('btn-skin', () => showScreen('skin'));
bindClick('btn-settings', () => showScreen('settings'));

document.querySelectorAll('.btn-back').forEach(btn => {
    btn.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        showScreen('title');
    });
});

// --- 1B. LOCAL WORLDS MENU ---
const WORLDS_STORAGE_KEY = 'jergbuilder.worlds.v1';
function readWorlds() {
    try {
        const worlds = JSON.parse(localStorage.getItem(WORLDS_STORAGE_KEY) || '[]');
        return Array.isArray(worlds) ? worlds : [];
    } catch { return []; }
}
function saveWorlds(worlds) {
    try { localStorage.setItem(WORLDS_STORAGE_KEY, JSON.stringify(worlds)); }
    catch (error) { console.error('Could not save worlds:', error); }
}
function renderWorlds() {
    const list = document.getElementById('world-list');
    if (!list) return;
    const worlds = readWorlds();
    list.innerHTML = '';
    if (!worlds.length) {
        list.innerHTML = '<div id="world-empty">No worlds yet. Create your first world above.</div>';
        return;
    }
    worlds.forEach(world => {
        const row = document.createElement('div');
        row.className = 'world-entry';
        const name = document.createElement('div');
        name.className = 'world-name';
        name.textContent = world.name + ' · ' + (world.mode === 'survival' ? 'Survival' : 'Creative');
        const play = document.createElement('button');
        play.className = 'menu-btn';
        play.textContent = 'Play';
        play.addEventListener('click', () => launchSingleplayer(world.mode, world.seed));
        const remove = document.createElement('button');
        remove.className = 'menu-btn';
        remove.textContent = 'Delete';
        remove.setAttribute('aria-label', 'Delete ' + world.name);
        remove.addEventListener('click', () => {
            if (!confirm('Delete world "' + world.name + '"?')) return;
            saveWorlds(readWorlds().filter(item => item.id !== world.id));
            renderWorlds();
        });
        row.append(name, play, remove);
        list.appendChild(row);
    });
}
function createWorld(mode) {
    const field = document.getElementById('world-name');
    const name = field?.value.trim() || (mode === 'survival' ? 'Survival World' : 'Creative World');
    const worlds = readWorlds();
    worlds.unshift({
        id: (window.crypto?.randomUUID?.() || String(Date.now()) + Math.random()),
        name,
        mode,
        seed: 'jerg_' + Math.random().toString(36).slice(2, 11),
        createdAt: Date.now()
    });
    saveWorlds(worlds);
    if (field) field.value = '';
    renderWorlds();
}
bindClick('btn-create-creative', () => createWorld('creative'));
bindClick('btn-create-survival', () => createWorld('survival'));
bindClick('btn-resume', resumeGame);
bindClick('btn-quit-world', () => {
    clearPlayerKeys();
    document.exitPointerLock?.();
    sessionStorage.setItem('jergbuilder.openMenu', 'worlds');
    window.location.reload();
});
document.getElementById('btn-worlds')?.addEventListener('click', renderWorlds);
if (sessionStorage.getItem('jergbuilder.openMenu') === 'worlds') {
    sessionStorage.removeItem('jergbuilder.openMenu');
    renderWorlds();
    showScreen('worlds');
}

// --- 2. SKIN SELECTION SYSTEM ---
let selectedSkin = 'default';
document.querySelectorAll('.skin-card').forEach(card => {
    card.addEventListener('click', () => {
        document.querySelectorAll('.skin-card').forEach(c => c.classList.remove('selected'));
        card.classList.add('selected');
        selectedSkin = card.getAttribute('data-skin');
        
        const statusEl = document.getElementById('skin-status');
        if (statusEl) {
            statusEl.innerText = `Active Skin: ${selectedSkin.toUpperCase()}`;
        }
    });
});

// --- 3. MOD LOADER SYSTEM ---
const modFileInput = document.getElementById('mod-file-input');
const loadedModsList = document.getElementById('loaded-mods-list');

// Keep a registry so multiple mods can be loaded without replacing the previous
// status message. The registry is also exposed for mod authors and debugging.
window.JergMods = window.JergMods || {};
window.JergMods.loaded = window.JergMods.loaded || [];

function renderLoadedMods() {
    if (!loadedModsList) return;
    loadedModsList.replaceChildren();

    if (!window.JergMods.loaded.length) {
        loadedModsList.textContent = 'No mods loaded';
        return;
    }

    window.JergMods.loaded.forEach(mod => {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;justify-content:space-between;gap:10px;align-items:center;margin:6px 0;padding:7px 9px;background:rgba(0,0,0,.28);border:1px solid #444;border-radius:4px;';
        const name = document.createElement('span');
        name.textContent = '✓ ' + mod.name;
        name.style.cssText = 'min-width:0;overflow-wrap:anywhere;text-align:left;';
        const status = document.createElement('span');
        status.textContent = 'Loaded';
        status.style.cssText = 'color:#00ffcc;white-space:nowrap;font-size:11px;';
        row.append(name, status);
        loadedModsList.appendChild(row);
    });
}

function loadModFile(file) {
    return new Promise((resolve, reject) => {
        if (!file) return reject(new Error('No file selected.'));
        if (!/\.js$/i.test(file.name)) return reject(new Error('Choose a JavaScript (.js) mod file.'));
        if (file.size > 2 * 1024 * 1024) return reject(new Error('Mod is too large. Maximum size is 2 MB.'));
        if (window.JergMods.loaded.some(mod => mod.name.toLowerCase() === file.name.toLowerCase())) {
            return reject(new Error(file.name + ' is already loaded. Refresh the page before loading it again.'));
        }

        const reader = new FileReader();
        reader.onerror = () => reject(new Error('The browser could not read this file.'));
        reader.onload = () => {
            const source = String(reader.result || '');
            if (!source.trim()) return reject(new Error('This mod file is empty.'));

            // Use a classic script so mods can access window.THREE, window.scene,
            // window.player and other globals exposed by JergBuilder.
            const script = document.createElement('script');
            script.type = 'text/javascript';
            script.dataset.jergMod = file.name;
            script.text = source + '\n//# sourceURL=jergbuilder-mod-' + file.name.replace(/[^a-z0-9._-]/gi, '_');

            let scriptError = null;
            const onWindowError = event => {
                const filename = String(event.filename || '');
                if (!filename || filename.includes('jergbuilder-mod-' + file.name.replace(/[^a-z0-9._-]/gi, '_'))) {
                    scriptError = event.error || new Error(event.message || 'The mod raised a JavaScript error.');
                    event.preventDefault();
                }
            };

            window.addEventListener('error', onWindowError, true);
            try {
                document.body.appendChild(script);
                // Inline classic scripts execute immediately when appended.
                window.removeEventListener('error', onWindowError, true);

                if (scriptError) {
                    script.remove();
                    return reject(scriptError);
                }

                window.JergMods.loaded.push({
                    name: file.name,
                    loadedAt: Date.now(),
                    element: script
                });
                renderLoadedMods();
                console.info('[JergBuilder Mods] Loaded:', file.name);
                resolve(file.name);
            } catch (error) {
                window.removeEventListener('error', onWindowError, true);
                script.remove();
                reject(error);
            }
        };
        reader.readAsText(file);
    });
}

window.JergMods.load = loadModFile;
window.JergMods.list = () => window.JergMods.loaded.map(({ name, loadedAt }) => ({ name, loadedAt }));

if (modFileInput) {
    modFileInput.addEventListener('change', async event => {
        const files = Array.from(event.target.files || []);
        if (!files.length) return;

        for (const file of files) {
            try {
                const name = await loadModFile(file);
                console.info('[JergBuilder Mods] Ready:', name);
            } catch (error) {
                console.error('[JergBuilder Mods] Failed:', file.name, error);
                alert('Could not load ' + file.name + ':\\n' + (error?.message || String(error)));
            }
        }

        // Allows selecting the same file again after refreshing or fixing it.
        event.target.value = '';
    });
}

renderLoadedMods();

// --- 4. BACKGROUND MUSIC ---
const bgMusic = new Audio('https://github.com/jergan-studio/JergBuilder/raw/refs/heads/main/Assets/monume-roblox-minecraft-fortnite-video-game-music-498036.mp3');
bgMusic.loop = true;
bgMusic.volume = 0.3;

function playMusic() {
    bgMusic.play().catch(() => {});
}
window.addEventListener('click', () => playMusic(), { once: true });

// --- 5. HOTBAR & INVENTORY ---
const blockInventory = [
    { name: 'Grass', key: 'grass', color: '#557a2b' },
    { name: 'Gray', key: 'gray', color: '#808080' },
    { name: 'Blue', key: 'blue', color: '#1e90ff' },
    { name: 'Red', key: 'red', color: '#ff3333' },
    { name: 'Pink', key: 'pink', color: '#ff69b4' },
    { name: 'Green', key: 'green', color: '#2e8b57' },
    { name: 'Lime', key: 'lime', color: '#32cd32' },
    { name: 'Yellow', key: 'yellow', color: '#ffd700' }
];

let selectedSlotIndex = 0;

function createHotbarUI() {
    const hotbarEl = document.getElementById('hotbar');
    if (!hotbarEl) return;
    hotbarEl.innerHTML = '';

    blockInventory.forEach((item, index) => {
        const slot = document.createElement('div');
        slot.className = `hotbar-slot ${index === selectedSlotIndex ? 'active' : ''}`;
        
        const num = document.createElement('span');
        num.className = 'hotbar-number';
        num.innerText = index + 1;

        const colorBox = document.createElement('div');
        colorBox.className = 'hotbar-color-preview';
        colorBox.style.backgroundColor = item.color;

        slot.appendChild(num);
        slot.appendChild(colorBox);
        hotbarEl.appendChild(slot);
    });
}

function selectSlot(index) {
    if (index >= 0 && index < blockInventory.length) {
        selectedSlotIndex = index;
        createHotbarUI();
    }
}

window.addEventListener('keydown', (e) => {
    const num = parseInt(e.key);
    if (!isNaN(num) && num >= 1 && num <= blockInventory.length) {
        selectSlot(num - 1);
    }
});

window.addEventListener('wheel', (e) => {
    if (document.pointerLockElement === renderer.domElement) {
        if (e.deltaY > 0) {
            selectSlot((selectedSlotIndex + 1) % blockInventory.length);
        } else {
            selectSlot((selectedSlotIndex - 1 + blockInventory.length) % blockInventory.length);
        }
    }
});

// --- 6. THREE.JS SCENE INITIALIZATION ---
let gameStarted = false;
let player = null;
let mapGenerator = null;
let survivalMode = null;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);
window.scene = scene; // Expose scene globally for mods

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
window.renderer = renderer; // Expose renderer for shader mods
window.camera = camera;
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

const dirLight = new THREE.DirectionalLight(0xffffff, 1.0);
dirLight.position.set(30, 50, 30);
dirLight.castShadow = true;
scene.add(dirLight);
scene.add(new THREE.AmbientLight(0xffffff, 0.5));

createHotbarUI();

// --- 7. SETTINGS HANDLERS ---
const fovSlider = document.getElementById('fov-slider');
const fovVal = document.getElementById('fov-value');
if (fovSlider) {
    fovSlider.addEventListener('input', (e) => {
        const val = e.target.value;
        if (fovVal) fovVal.innerText = val;
        camera.fov = parseInt(val);
        camera.updateProjectionMatrix();
    });
}

// --- 8. GAME LAUNCH & POINTER LOCK ---
function launchSingleplayer(mode = 'creative', seed = null) {
    playMusic();

    if (!gameStarted) {
        try {
            const worldSeed = seed || `world_${Math.floor(Math.random() * 99999)}`;
            mapGenerator = new MapGenerator(scene, worldSeed);
            mapGenerator.generate();

            survivalMode = mode === 'survival' ? new SurvivalMode(scene, mapGenerator) : null;
            player = new Player(scene, camera, mapGenerator, null, survivalMode);
            
            // Expose player & generator for mod scripts
            window.player = player;
            window.mapGenerator = mapGenerator;
            window.survivalMode = survivalMode;
            
            gameStarted = true;
        } catch (err) {
            console.error("Singleplayer Launch Error:", err);
        }
    }

    document.getElementById('ui-overlay')?.classList.add('hidden');
    const touchMode = window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 800;
    document.getElementById('touch-controls')?.classList.toggle('active', touchMode);
    if (!touchMode && renderer.domElement.requestPointerLock) renderer.domElement.requestPointerLock();
}

let modsOpen = false;

function clearPlayerKeys() {
    if (player?.keys) {
        Object.keys(player.keys).forEach(key => { player.keys[key] = false; });
    }
}

function resumeGame() {
    modsOpen = false;
    clearPlayerKeys();
    showScreen('title'); // Clear the pause panel so the next Esc press can pause again.
    document.getElementById('touch-controls')?.classList.toggle(
        'active',
        window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 800
    );
    document.getElementById('ui-overlay')?.classList.add('hidden');
    if (player && !window.matchMedia('(pointer: coarse)').matches) {
        renderer.domElement.requestPointerLock?.();
    }
}

function pauseGame() {
    if (!gameStarted) return;
    modsOpen = false;
    clearPlayerKeys();
    document.exitPointerLock?.();
    document.getElementById('touch-controls')?.classList.remove('active');
    document.getElementById('ui-overlay')?.classList.remove('hidden');
    showScreen('pause');
}

function openModsUI() {
    if (modsOpen) {
        closeModsUI();
        return;
    }

    modsOpen = true;
    clearPlayerKeys();
    document.exitPointerLock?.();
    document.getElementById('touch-controls')?.classList.remove('active');
    document.getElementById('ui-overlay')?.classList.remove('hidden');
    showScreen('mods');
}

function closeModsUI() {
    if (!modsOpen) return;
    modsOpen = false;

    if (gameStarted) {
        resumeGame();
    } else {
        document.getElementById('ui-overlay')?.classList.remove('hidden');
        showScreen('title');
    }
}

// Esc works as a repeatable toggle: pause, resume, pause, resume.
// K opens/closes the Mods screen while playing or from the title menu.
window.addEventListener('keydown', event => {
    if (event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;

    if (event.code === 'Escape') {
        if (modsOpen) {
            event.preventDefault();
            closeModsUI();
            return;
        }
        if (!gameStarted) return;
        event.preventDefault();
        if (!panels.pause?.classList.contains('hidden')) resumeGame();
        else pauseGame();
        return;
    }

    if (event.code === 'KeyK') {
        const active = document.activeElement;
        if (active && /INPUT|TEXTAREA|SELECT/.test(active.tagName)) return;
        event.preventDefault();
        if (modsOpen) {
            closeModsUI();
        } else if (gameStarted) {
            openModsUI();
        } else {
            showScreen(panels.mods?.classList.contains('hidden') ? 'mods' : 'title');
        }
    }
});

document.addEventListener('pointerlockchange', () => {
    const overlay = document.getElementById('ui-overlay');
    if (!gameStarted) {
        if (document.pointerLockElement !== renderer.domElement && !modsOpen) {
            overlay?.classList.remove('hidden');
            if (panels.mods?.classList.contains('hidden')) showScreen('title');
        }
        return;
    }
    if (document.pointerLockElement === renderer.domElement) {
        overlay?.classList.add('hidden');
    }
});

renderer.domElement.addEventListener('click', () => {
    if (gameStarted && !window.matchMedia('(pointer: coarse)').matches && document.pointerLockElement !== renderer.domElement) {
        renderer.domElement.requestPointerLock();
    }
});


function mobileBlockAction(action) {
    if (!gameStarted || !player || !mapGenerator) return;
    const target = player.getLookAtBlock();
    if (!target) return;
    if (action === 'break') {
        if (survivalMode) survivalMode.breakBlock(target.targetBlock);
        else mapGenerator.removeBlock(target.targetBlock.x, target.targetBlock.y, target.targetBlock.z);
    } else if (action === 'place') {
        const activeKey = blockInventory[selectedSlotIndex].key;
        const mat = mapGenerator.materials[activeKey] || mapGenerator.materials.grass;
        if (survivalMode) survivalMode.placeBlock(target.placeBlock);
        else mapGenerator.addBlock(target.placeBlock.x, target.placeBlock.y, target.placeBlock.z, mat);
    }
}
document.querySelectorAll('#mobile-pad [data-key], #mobile-actions [data-key]').forEach(button => {
    const key = button.dataset.key;
    const down = event => { event.preventDefault(); player && (player.keys[key] = true); button.setPointerCapture?.(event.pointerId); };
    const up = event => { event.preventDefault(); if (player) player.keys[key] = false; };
    button.addEventListener('pointerdown', down);
    ['pointerup','pointercancel','lostpointercapture'].forEach(type => button.addEventListener(type, up));
});
document.getElementById('mobile-break')?.addEventListener('pointerdown', e => { e.preventDefault(); mobileBlockAction('break'); });
document.getElementById('mobile-place')?.addEventListener('pointerdown', e => { e.preventDefault(); mobileBlockAction('place'); });
document.getElementById('hotbar')?.addEventListener('click', e => {
    const slot = e.target.closest('.hotbar-slot');
    if (!slot) return;
    const index = [...slot.parentElement.children].indexOf(slot);
    selectSlot(index);
    if (survivalMode) { survivalMode.selected = index; survivalMode.renderHotbar(); }
});

// --- 9. BLOCK BREAK & PLACE CONTROLS ---
window.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('mousedown', (e) => {
    if (!gameStarted || (!window.matchMedia('(pointer: coarse)').matches && document.pointerLockElement !== renderer.domElement) || !player || !mapGenerator) return;
    if (survivalMode) return; // SurvivalMode handles harvesting and inventory.

    const target = player.getLookAtBlock();
    if (!target) return;

    if (e.button === 0) { // Left Click -> Break
        mapGenerator.removeBlock(target.targetBlock.x, target.targetBlock.y, target.targetBlock.z);
    } else if (e.button === 2) { // Right Click -> Place
        const activeKey = blockInventory[selectedSlotIndex].key;
        const selectedMaterial = mapGenerator.materials[activeKey] || mapGenerator.materials.grass;

        mapGenerator.addBlock(
            target.placeBlock.x, 
            target.placeBlock.y, 
            target.placeBlock.z, 
            selectedMaterial
        );
    }
});

// Window Resize
window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
});

// Render Loop
const clock = new THREE.Clock();

function animate() {
    requestAnimationFrame(animate);
    const delta = Math.min(clock.getDelta(), 0.1);

    if (gameStarted && player) {
        player.update(delta);
        if (survivalMode) survivalMode.update(delta, player);
    } else {
        const time = clock.getElapsedTime() * 0.15;
        camera.position.set(Math.sin(time) * 25, 18, Math.cos(time) * 25);
        camera.lookAt(0, 2, 0);
    }

    renderer.render(scene, camera);
}

animate();
