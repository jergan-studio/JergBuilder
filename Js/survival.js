import * as THREE from 'three';

const SLOTS = [
    { key: 'wood', label: 'Wood', color: '#95602f' },
    { key: 'grass', label: 'Grass', color: '#557a2b' },
    { key: 'dirt', label: 'Dirt', color: '#8b5a36' },
    { key: 'stone', label: 'Stone', color: '#888888' },
    { key: 'leaves', label: 'Leaves', color: '#39a852' },
    { key: 'pink', label: 'Pink', color: '#f078b8' },
    { key: 'orange', label: 'Orange', color: '#f39a36' },
    { key: 'purple', label: 'Purple', color: '#9b72d1' }
];

export class SurvivalMode {
    constructor(scene, mapGenerator) {
        this.scene = scene;
        this.mapGenerator = mapGenerator;
        this.inventory = Object.fromEntries(SLOTS.map(slot => [slot.key, 0]));
        this.selected = 0;
        this.health = 100;
        this.dayTime = 45;
        this.dayLength = 150;
        this.mobs = [];
        this.spawnTimer = 0;
        this.attackCooldown = 0;
        this.night = false;
        this.createHud();
        this.renderHotbar();
        document.getElementById('survival-hud')?.classList.remove('hidden');
        this.keyHandler = (event) => {
            if (event.key >= '1' && event.key <= '8') {
                this.selected = Number(event.key) - 1;
                this.renderHotbar();
            }
        };
        window.addEventListener('keydown', this.keyHandler);
        this.wheelHandler = (event) => {
            if (document.pointerLockElement) {
                this.selected = (this.selected + (event.deltaY > 0 ? 1 : 7)) % 8;
                this.renderHotbar();
            }
        };
        window.addEventListener('wheel', this.wheelHandler);
    }

    createHud() {
        this.healthEl = document.getElementById('health-display');
        this.timeEl = document.getElementById('time-display');
    }

    renderHotbar() {
        const hotbar = document.getElementById('hotbar');
        if (!hotbar) return;
        hotbar.innerHTML = '';
        SLOTS.forEach((slot, index) => {
            const el = document.createElement('div');
            el.className = 'hotbar-slot' + (index === this.selected ? ' active' : '');
            el.innerHTML = '<span class="hotbar-number">' + (index + 1) + '</span><div class="hotbar-color-preview" style="background:' + slot.color + '"></div><small style="position:absolute;bottom:1px;right:3px;font-size:10px">' + this.inventory[slot.key] + '</small>';
            hotbar.appendChild(el);
        });
    }

    collect(key, amount = 1) {
        if (!(key in this.inventory)) return;
        this.inventory[key] += amount;
        this.renderHotbar();
    }

    breakBlock(position) {
        const x = Math.floor(position.x), y = Math.floor(position.y), z = Math.floor(position.z);
        const block = this.mapGenerator.blockMap.get(x + ',' + y + ',' + z);
        if (!block) return;
        const type = block.userData.blockType || 'block';
        const item = ({ wood: 'wood', leaves: 'leaves', grass: 'grass', dirt: 'dirt', stone: 'stone' })[type];
        if (item) this.collect(item);
        this.mapGenerator.removeBlock(x, y, z);
    }

    placeBlock(position) {
        const slot = SLOTS[this.selected];
        if (!slot || this.inventory[slot.key] <= 0) return null;
        const x = Math.floor(position.x), y = Math.floor(position.y), z = Math.floor(position.z);
        const material = this.mapGenerator.materials[slot.key];
        if (!material) return null;
        const placed = this.mapGenerator.addBlock(x, y, z, material, slot.key);
        if (placed) {
            this.inventory[slot.key]--;
            this.renderHotbar();
        }
        return placed;
    }

    findGround(x, z) {
        for (let y = 18; y >= -2; y--) {
            const block = this.mapGenerator.blockMap.get(x + ',' + y + ',' + z);
            if (block && block.userData.blockType !== 'leaves') return y + 1;
        }
        return 5;
    }

    spawnMob(player) {
        const angle = Math.random() * Math.PI * 2;
        const distance = 10 + Math.random() * 9;
        const x = Math.floor(player.position.x + Math.cos(angle) * distance);
        const z = Math.floor(player.position.z + Math.sin(angle) * distance);
        const geometry = new THREE.BoxGeometry(0.8, 1.2, 0.8);
        const material = new THREE.MeshLambertMaterial({ color: 0x5b8d48 });
        const mob = new THREE.Mesh(geometry, material);
        mob.position.set(x + 0.5, this.findGround(x, z) + 0.6, z + 0.5);
        mob.castShadow = true;
        this.scene.add(mob);
        this.mobs.push({ mesh: mob, attack: 0 });
    }

    update(delta, player) {
        this.dayTime = (this.dayTime + delta) % this.dayLength;
        const daylight = (Math.sin((this.dayTime / this.dayLength) * Math.PI * 2 - Math.PI / 2) + 1) / 2;
        const night = daylight < 0.22;
        if (night !== this.night) {
            this.night = night;
            if (!night) this.clearMobs();
        }
        const skyDay = new THREE.Color(0x87ceeb);
        const skyNight = new THREE.Color(0x10152d);
        this.scene.background.copy(skyNight).lerp(skyDay, daylight);
        const ambient = this.scene.children.find(obj => obj.isAmbientLight);
        if (ambient) ambient.intensity = 0.18 + daylight * 0.42;
        const sun = this.scene.children.find(obj => obj.isDirectionalLight);
        if (sun) sun.intensity = 0.12 + daylight * 0.95;
        if (this.timeEl) this.timeEl.textContent = night ? 'NIGHT' : (daylight > 0.7 ? 'DAY' : 'SUNSET');

        if (night) {
            this.spawnTimer -= delta;
            if (this.spawnTimer <= 0 && this.mobs.length < 5) {
                this.spawnMob(player);
                this.spawnTimer = 5 + Math.random() * 5;
            }
        }

        this.attackCooldown = Math.max(0, this.attackCooldown - delta);
        for (const mob of this.mobs) {
            const dx = player.position.x - mob.mesh.position.x;
            const dz = player.position.z - mob.mesh.position.z;
            const distance = Math.hypot(dx, dz);
            if (distance > 1.15) {
                mob.mesh.position.x += (dx / Math.max(distance, 0.001)) * delta * 1.7;
                mob.mesh.position.z += (dz / Math.max(distance, 0.001)) * delta * 1.7;
                mob.mesh.position.y = this.findGround(Math.floor(mob.mesh.position.x), Math.floor(mob.mesh.position.z)) + 0.6;
                mob.mesh.rotation.y = Math.atan2(dx, dz);
            } else if (this.attackCooldown <= 0) {
                this.health = Math.max(0, this.health - 10);
                this.attackCooldown = 1.1;
                if (this.healthEl) this.healthEl.textContent = '❤ ' + this.health;
                if (this.health <= 0) {
                    this.health = 100;
                    this.inventory.wood = Math.floor(this.inventory.wood / 2);
                    this.renderHotbar();
                    player.position.set(0, 20, 0);
                    player.velocity.set(0, 0, 0);
                    if (this.healthEl) this.healthEl.textContent = '❤ 100';
                }
            }
        }
    }

    clearMobs() {
        this.mobs.forEach(mob => {
            this.scene.remove(mob.mesh);
            mob.mesh.geometry.dispose();
            mob.mesh.material.dispose();
        });
        this.mobs = [];
    }
}
