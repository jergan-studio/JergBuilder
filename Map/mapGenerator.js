import * as THREE from 'three';

class SeededRandom {
    constructor(seed = Math.random()) {
        this.setSeed(seed);
    }

    setSeed(seed) {
        if (typeof seed === 'string') {
            let h = 2166136261;
            for (let i = 0; i < seed.length; i++) {
                h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
            }
            this.seed = h >>> 0;
        } else {
            this.seed = Math.abs(seed) || 12345;
        }
    }

    next() {
        this.seed = (this.seed * 9301 + 49297) % 233280;
        return this.seed / 233280;
    }
}

class FastNoise {
    constructor(prng) {
        this.prng = prng;
        this.perm = new Uint8Array(512);
        this.init();
    }

    init() {
        const p = new Uint8Array(256);
        for (let i = 0; i < 256; i++) p[i] = i;

        for (let i = 255; i > 0; i--) {
            const j = Math.floor(this.prng.next() * (i + 1));
            const temp = p[i];
            p[i] = p[j];
            p[j] = temp;
        }

        for (let i = 0; i < 512; i++) {
            this.perm[i] = p[i & 255];
        }
    }

    fade(t) { return t * t * t * (t * (t * 6 - 15) + 10); }
    lerp(t, a, b) { return a + t * (b - a); }

    get2D(x, y) {
        const X = Math.floor(x) & 255;
        const Y = Math.floor(y) & 255;
        const xf = x - Math.floor(x);
        const yf = y - Math.floor(y);
        const u = this.fade(xf);
        const v = this.fade(yf);

        const aa = this.perm[this.perm[X] + Y];
        const ab = this.perm[this.perm[X] + Y + 1];
        const ba = this.perm[this.perm[X + 1] + Y];
        const bb = this.perm[this.perm[X + 1] + Y + 1];

        const x1 = this.lerp(u, aa / 255, ba / 255);
        const x2 = this.lerp(u, ab / 255, bb / 255);

        return this.lerp(v, x1, x2);
    }
}

export class MapGenerator {
    constructor(scene, seed = 'JergBuilder_Default', mapSize = 32) {
        this.scene = scene;
        this.seed = seed;
        
        // Medium Map Configuration
        this.mapSize = mapSize; 
        this.waterLevel = 2;

        this.prng = new SeededRandom(this.seed);
        this.noise = new FastNoise(this.prng);

        this.blockGeometry = new THREE.BoxGeometry(1, 1, 1);
        this.materials = this.initMaterials();

        this.worldBlocks = [];
        this.blockMap = new Map();
    }

    initMaterials() {
        const textureLoader = new THREE.TextureLoader();

        const grassTexture = textureLoader.load(
            'https://raw.githubusercontent.com/jergan-studio/JergBuilder/main/Assets/Grass.png',
            (tex) => {
                tex.magFilter = THREE.NearestFilter;
                tex.minFilter = THREE.NearestFilter;
            },
            undefined,
            (err) => console.warn('Grass texture load fallback used.', err)
        );

        const waterTexture = textureLoader.load(
            'https://raw.githubusercontent.com/jergan-studio/JergBuilder/main/Assets/image_2026-07-30_160548757.png',
            (tex) => {
                tex.magFilter = THREE.NearestFilter;
                tex.minFilter = THREE.NearestFilter;
            },
            undefined,
            (err) => console.warn('Water texture load fallback used.', err)
        );

        return {
            grass: new THREE.MeshLambertMaterial({ map: grassTexture, color: 0x557a2b }),
            dirt: new THREE.MeshLambertMaterial({ color: 0x5c4033 }),
            stone: new THREE.MeshLambertMaterial({ color: 0x777777 }),
            wood: new THREE.MeshLambertMaterial({ color: 0x95602f }),
            leaves: new THREE.MeshLambertMaterial({ color: 0x39a852 }),
            leavesPink: new THREE.MeshLambertMaterial({ color: 0xf078b8 }),
            leavesOrange: new THREE.MeshLambertMaterial({ color: 0xf39a36 }),
            leavesPurple: new THREE.MeshLambertMaterial({ color: 0x9b72d1 }),
            orange: new THREE.MeshLambertMaterial({ color: 0xf39a36 }),
            purple: new THREE.MeshLambertMaterial({ color: 0x9b72d1 }),
            
            // --- WATER BLOCK MATERIAL ---
            water: new THREE.MeshLambertMaterial({ 
                map: waterTexture,
                color: 0x3388ff,
                transparent: true, 
                opacity: 0.75 
            }),

            // --- PALETTE BLOCKS ---
            gray: new THREE.MeshLambertMaterial({ color: 0x808080 }),
            blue: new THREE.MeshLambertMaterial({ color: 0x1e90ff }),
            red: new THREE.MeshLambertMaterial({ color: 0xff3333 }),
            pink: new THREE.MeshLambertMaterial({ color: 0xff69b4 }),
            green: new THREE.MeshLambertMaterial({ color: 0x2e8b57 }),
            lime: new THREE.MeshLambertMaterial({ color: 0x32cd32 }),
            yellow: new THREE.MeshLambertMaterial({ color: 0xffd700 })
        };
    }

    // Dynamic registration method for external Mods
    registerMaterial(name, material) {
        this.materials[name] = material;
    }

    setSeed(newSeed) {
        this.seed = newSeed;
        this.prng.setSeed(newSeed);
        this.noise = new FastNoise(this.prng);
    }

    generate(seedOverride = null) {
        if (seedOverride !== null) this.setSeed(seedOverride);

        this.clearMap();
        const halfSize = Math.floor(this.mapSize / 2);

        for (let x = -halfSize; x < halfSize; x++) {
            for (let z = -halfSize; z < halfSize; z++) {
                // 0.08 scaling gives smooth, medium-scale hills across the 32x32 area
                const nx = x * 0.08;
                const nz = z * 0.08;
                const rawHeight = this.noise.get2D(nx + 100, nz + 100);
                const maxTerrainHeight = Math.floor(rawHeight * 8) + 1;

                // Terrain Generation
                for (let y = 0; y <= maxTerrainHeight; y++) {
                    let mat = this.materials.stone;

                    if (y === maxTerrainHeight) {
                        mat = (y <= this.waterLevel) ? this.materials.dirt : this.materials.grass;
                    } else if (y >= maxTerrainHeight - 2) {
                        mat = this.materials.dirt;
                    }

                    this.addBlock(x, y, z, mat);
                }

                // Colorful voxel trees, spaced across the landscape.
                const treeRoll = this.noise.get2D(x * 0.31 + 500, z * 0.31 + 500);
                const isTreeSpot = treeRoll > 0.72 && Math.abs(x) > 3 && Math.abs(z) > 3 && x % 3 === 0 && z % 3 === 0;
                if (isTreeSpot && maxTerrainHeight > this.waterLevel + 1) {
                    const trunkHeight = 3 + Math.floor(this.noise.get2D(x + 70, z + 70) * 2);
                    for (let ty = 1; ty <= trunkHeight; ty++) {
                        this.addBlock(x, maxTerrainHeight + ty, z, this.materials.wood, 'wood');
                    }
                    const canopyY = maxTerrainHeight + trunkHeight;
                    const palette = [this.materials.leaves, this.materials.leavesPink, this.materials.leavesOrange, this.materials.leavesPurple];
                    const canopy = palette[Math.abs(x * 7 + z * 11) % palette.length];
                    for (let dx = -2; dx <= 2; dx++) {
                        for (let dz = -2; dz <= 2; dz++) {
                            for (let dy = -1; dy <= 1; dy++) {
                                const canopyDistance = Math.abs(dx) + Math.abs(dz) + Math.abs(dy);
                                const outerLeaf = canopyDistance === 5 &&
                                    ((x * 17 + z * 31 + dx * 7 + dz * 13 + dy * 19) % 3 !== 0);
                                if ((canopyDistance <= 4 || outerLeaf) && !(dx === 0 && dz === 0 && dy < 0)) {
                                    this.addBlock(x + dx, canopyY + dy, z + dz, canopy, 'leaves');
                                }
                            }
                        }
                    }
                }

                // Fill water up to baseline height
                for (let y = maxTerrainHeight + 1; y <= this.waterLevel; y++) {
                    this.addBlock(x, y, z, this.materials.water);
                }
            }
        }

        return this.worldBlocks;
    }

    addBlock(x, y, z, material = this.materials.grass, blockType = null) {
        const key = `${x},${y},${z}`;
        if (this.blockMap.has(key)) return null;

        const block = new THREE.Mesh(this.blockGeometry, material);
        block.position.set(x + 0.5, y + 0.5, z + 0.5);
        const materialKey = Object.keys(this.materials).find(key => this.materials[key] === material);
        block.userData.blockType = blockType || materialKey || 'block';
        block.castShadow = true;
        block.receiveShadow = true;

        this.scene.add(block);
        this.worldBlocks.push(block);
        this.blockMap.set(key, block);

        return block;
    }

    removeBlock(x, y, z) {
        const key = `${x},${y},${z}`;
        const block = this.blockMap.get(key);
        if (block) {
            this.scene.remove(block);
            const idx = this.worldBlocks.indexOf(block);
            if (idx !== -1) this.worldBlocks.splice(idx, 1);
            this.blockMap.delete(key);
        }
    }

    clearMap() {
        this.worldBlocks.forEach(block => this.scene.remove(block));
        this.worldBlocks = [];
        this.blockMap.clear();
    }
}
