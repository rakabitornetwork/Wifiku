import {
    BoxGeometry,
    type BufferGeometry,
    CatmullRomCurve3,
    Color,
    ConeGeometry,
    CylinderGeometry,
    DirectionalLight,
    Group,
    HemisphereLight,
    type Material,
    Mesh,
    MeshBasicMaterial,
    MeshLambertMaterial,
    OrthographicCamera,
    PlaneGeometry,
    RingGeometry,
    Scene,
    SphereGeometry,
    TubeGeometry,
    Vector3,
    WebGLRenderer,
} from 'three';

import { cablePoints, HOUSE, houseTap, ISLAND, ODPS, odpTap, type Point, POLE_HEIGHT, ROOF_COLORS, TOWER, towerTap, TREES, VIEW, WINDOW } from './layout';
import { clampDelta, FRAME_SAMPLE_SIZE, houseArrival, houseGlow, isTooSlow } from './support';

export interface HeroScene {
    setDark(dark: boolean): void;
    setRunning(running: boolean): void;
    dispose(): void;
}

interface Options {
    dark: boolean;
    onReady(): void;
    onLost(): void;
}

interface House {
    index: number;
    window: MeshBasicMaterial;
    rings: { mesh: Mesh; material: MeshBasicMaterial }[];
    pulse: Mesh;
    trunk: CatmullRomCurve3;
    drop: CatmullRomCurve3;
}

const DAY = { grass: '#86d39a', soil: '#b98a63', wall: '#ffffff', metal: '#94a3b8', wood: '#8b6a4f', leaf: '#3fa66b', cable: '#6366f1', pulse: '#a21caf', ring: '#4f46e5', windowOff: '#a9b8cc', windowOn: '#ffc94d', sky: '#ffffff', ground: '#c7d2fe', sun: '#fff4dc', skyPower: 1.9, sunPower: 2.1 };
const NIGHT: typeof DAY = { grass: '#2f6b5b', soil: '#4b3b52', wall: '#aab4dc', metal: '#7c8bb5', wood: '#5b4a5c', leaf: '#23745a', cable: '#818cf8', pulse: '#f5d0fe', ring: '#a5b4fc', windowOff: '#2b3357', windowOn: '#ffd166', sky: '#8fa2ff', ground: '#312e81', sun: '#b9c6ff', skyPower: 1.3, sunPower: 1.1 };

const MAX_PIXEL_RATIO = 1.75;
const TRAVEL_SECONDS = 1.7;
const PULSE_PERIOD_SECONDS = 4.2;
const RING_PERIOD_SECONDS = 2.4;
const SWAY = (6 * Math.PI) / 180;
const POINTER_SWAY = (4 * Math.PI) / 180;
const EVERYTHING_LIT_SECONDS = houseArrival(8) + PULSE_PERIOD_SECONDS;

const toVector = (point: Point) => new Vector3(...point);

export function createHeroScene(container: HTMLElement, { dark, onReady, onLost }: Options): HeroScene {
    const renderer = new WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    renderer.shadowMap.enabled = true;
    // Kamera yang berayun, bukan desanya, jadi bayangan cukup dihitung sekali.
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    container.appendChild(canvas);

    const scene = new Scene();
    const camera = new OrthographicCamera(-VIEW.halfSize, VIEW.halfSize, VIEW.halfSize, -VIEW.halfSize, 0.1, 60);
    const target = new Vector3(0, VIEW.targetY, 0);

    const sky = new HemisphereLight();
    const sun = new DirectionalLight();
    sun.position.set(3, 9, 6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.radius = 3;
    sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 24 });
    scene.add(sky, sun);

    const lambert = () => new MeshLambertMaterial({ flatShading: true });
    const surfaces = { grass: lambert(), soil: lambert(), wall: lambert(), metal: lambert(), wood: lambert(), leaf: lambert() };
    const cableMaterial = new MeshBasicMaterial();
    const pulseMaterial = new MeshBasicMaterial();
    const roofs = ROOF_COLORS.map((color) => new MeshLambertMaterial({ color, flatShading: true }));

    function add(geometry: BufferGeometry, material: Material, [x, y, z]: Point, parent: Scene | Group = scene): Mesh {
        const mesh = new Mesh(geometry, material);
        mesh.position.set(x, y, z);
        mesh.castShadow = material instanceof MeshLambertMaterial;
        mesh.receiveShadow = mesh.castShadow;
        parent.add(mesh);

        return mesh;
    }

    add(new CylinderGeometry(ISLAND.radius, ISLAND.radius, 0.2, 48), surfaces.grass, [0, -0.1, 0]);
    add(new CylinderGeometry(ISLAND.radius, ISLAND.radius * 0.88, ISLAND.thickness - 0.2, 48), surfaces.soil, [0, -0.2 - (ISLAND.thickness - 0.2) / 2, 0]);

    const trunkGeometry = new CylinderGeometry(0.07, 0.09, 0.4, 6);
    const leafGeometry = new ConeGeometry(0.42, 1.1, 7);
    for (const { x, z, scale } of TREES) {
        const tree = new Group();
        tree.position.set(x, 0, z);
        tree.scale.setScalar(scale);
        add(trunkGeometry, surfaces.wood, [0, 0.2, 0], tree);
        add(leafGeometry, surfaces.leaf, [0, 0.9, 0], tree);
        scene.add(tree);
    }

    buildTower();

    const poleGeometry = new CylinderGeometry(0.06, 0.08, POLE_HEIGHT, 8);
    const boxGeometry = new BoxGeometry(0.42, 0.5, 0.32);
    const wallGeometry = new BoxGeometry(HOUSE.width, HOUSE.height, HOUSE.width);
    const roofGeometry = new ConeGeometry((HOUSE.width / 2 + HOUSE.roofOverhang) * Math.SQRT2, HOUSE.roofHeight, 4);
    roofGeometry.rotateY(Math.PI / 4);
    const windowGeometry = new PlaneGeometry(WINDOW.width, WINDOW.height);
    const ringGeometry = new RingGeometry(0.44, 0.52, 20, 1, Math.PI / 4, Math.PI / 2);
    const pulseGeometry = new SphereGeometry(0.11, 12, 8);

    const houses: House[] = ODPS.flatMap((odp, odpIndex) => {
        add(poleGeometry, surfaces.wood, [odp.x, POLE_HEIGHT / 2, odp.z]);
        add(boxGeometry, surfaces.metal, [odp.x, POLE_HEIGHT - 0.35, odp.z]);
        const trunk = addCable(towerTap, odpTap(odp), 0.45, 0.045);

        return odp.houses.map((spot, spotIndex) => {
            add(wallGeometry, surfaces.wall, [spot.x, HOUSE.height / 2, spot.z]);
            add(roofGeometry, roofs[spot.roof], [spot.x, HOUSE.height + HOUSE.roofHeight / 2, spot.z]);
            const windowMaterial = new MeshBasicMaterial();
            const face = HOUSE.width / 2 + 0.01;
            add(windowGeometry, windowMaterial, [spot.x, WINDOW.centerY, spot.z + face]);
            add(windowGeometry, windowMaterial, [spot.x + face, WINDOW.centerY, spot.z]).rotation.y = Math.PI / 2;

            const rings = [0, 1].map(() => {
                const material = new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });

                return { material, mesh: add(ringGeometry, material, [spot.x, HOUSE.height + HOUSE.roofHeight, spot.z]) };
            });

            return {
                index: odpIndex * 4 + spotIndex,
                window: windowMaterial,
                rings,
                pulse: add(pulseGeometry, pulseMaterial, towerTap),
                trunk,
                drop: addCable(odpTap(odp), houseTap(spot), 0.12, 0.028),
            };
        });
    });

    function buildTower(): void {
        const { x, z, height, baseHalf, topHalf } = TOWER;
        const beam = (from: Vector3, to: Vector3, radius: number) => {
            const mesh = add(new CylinderGeometry(radius, radius, from.distanceTo(to), 5), surfaces.metal, [0, 0, 0]);
            mesh.position.lerpVectors(from, to, 0.5);
            mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), to.clone().sub(from).normalize());
        };
        const corner = (index: number, level: number) => {
            const half = baseHalf + (topHalf - baseHalf) * level;
            const [signX, signZ] = [[-1, -1], [1, -1], [1, 1], [-1, 1]][index % 4];

            return new Vector3(x + signX * half, height * level, z + signZ * half);
        };
        for (let index = 0; index < 4; index++) {
            beam(corner(index, 0), corner(index, 1), 0.05);
            for (const level of [0.2, 0.4, 0.6, 0.8]) {
                beam(corner(index, level), corner(index + 1, level), 0.03);
                beam(corner(index, level - 0.2), corner(index + 1, level), 0.022);
            }
        }
        add(new CylinderGeometry(0.03, 0.03, 0.7, 5), surfaces.metal, [x, height + 0.35, z]);
        const dish = add(new CylinderGeometry(0.34, 0.2, 0.14, 16), surfaces.wall, [x + 0.25, height * 0.86, z + 0.25]);
        dish.rotation.set(Math.PI / 2, 0, -Math.PI / 4, 'YXZ');
    }

    function addCable(from: Point, to: Point, sag: number, radius: number): CatmullRomCurve3 {
        const curve = new CatmullRomCurve3(cablePoints(from, to, sag).map(toVector));
        add(new TubeGeometry(curve, 24, radius, 6), cableMaterial, [0, 0, 0]);

        return curve;
    }

    let palette = dark ? NIGHT : DAY;
    const windowOff = new Color();
    const windowOn = new Color();

    function applyPalette(): void {
        for (const name of Object.keys(surfaces) as (keyof typeof surfaces)[]) {
            surfaces[name].color.set(palette[name]);
        }
        cableMaterial.color.set(palette.cable);
        pulseMaterial.color.set(palette.pulse);
        windowOff.set(palette.windowOff);
        windowOn.set(palette.windowOn);
        houses.forEach(({ rings }) => rings.forEach(({ material }) => material.color.set(palette.ring)));
        sky.color.set(palette.sky);
        sky.groundColor.set(palette.ground);
        sky.intensity = palette.skyPower;
        sun.color.set(palette.sun);
        sun.intensity = palette.sunPower;
    }

    let elapsed = 0;
    let pointerGoal = 0;
    let pointerYaw = 0;

    function render(): void {
        const yaw = VIEW.yaw + Math.sin(elapsed * 0.35) * SWAY + pointerYaw;
        const flat = Math.cos(VIEW.elevation) * 25;
        camera.position.set(Math.sin(yaw) * flat, target.y + Math.sin(VIEW.elevation) * 25, Math.cos(yaw) * flat);
        camera.lookAt(target);

        for (const house of houses) {
            const glow = houseGlow(elapsed, house.index);
            house.window.color.lerpColors(windowOff, windowOn, glow);

            const sinceStart = elapsed - houseArrival(house.index) + TRAVEL_SECONDS;
            const progress = (sinceStart % PULSE_PERIOD_SECONDS) / TRAVEL_SECONDS;
            house.pulse.visible = sinceStart >= 0 && progress <= 1;
            if (house.pulse.visible) {
                const onTrunk = progress < 0.5;
                (onTrunk ? house.trunk : house.drop).getPointAt(onTrunk ? progress * 2 : progress * 2 - 1, house.pulse.position);
            }

            house.rings.forEach(({ mesh, material }, order) => {
                const phase = ((elapsed + house.index * 0.3) / RING_PERIOD_SECONDS + order / 2) % 1;
                mesh.quaternion.copy(camera.quaternion);
                mesh.scale.setScalar(0.45 + phase * 1.05);
                material.opacity = glow * Math.sin(phase * Math.PI) * 0.9;
                mesh.visible = material.opacity > 0.01;
            });
        }

        renderer.render(scene, camera);
    }

    let frame = 0;
    let lastTime: number | undefined;
    let samples: number[] = [];
    let running = false;
    let frozen = false;
    let ready = false;
    let disposed = false;

    function tick(now: number): void {
        frame = requestAnimationFrame(tick);

        if (lastTime !== undefined) {
            const seconds = (now - lastTime) / 1000;
            const delta = clampDelta(seconds);
            elapsed += delta;
            pointerYaw += (pointerGoal - pointerYaw) * Math.min(1, delta * 3);

            if (samples.length < FRAME_SAMPLE_SIZE) {
                samples.push(seconds);
                if (isTooSlow(samples)) {
                    freeze();
                }
            }
        }
        lastTime = now;
        render();

        if (!ready) {
            ready = true;
            onReady();
        }
    }

    /** Perangkat tidak kuat: berhenti selamanya pada desa yang semua rumahnya sudah menyala. */
    function freeze(): void {
        frozen = true;
        elapsed = Math.max(elapsed, EVERYTHING_LIT_SECONDS);
        stop();
    }

    function stop(): void {
        cancelAnimationFrame(frame);
        running = false;
        lastTime = undefined;
    }

    function handlePointer(event: PointerEvent): void {
        if (event.pointerType === 'mouse') {
            pointerGoal = -(event.clientX / window.innerWidth - 0.5) * 2 * POINTER_SWAY;
        }
    }

    function handleLost(event: Event): void {
        event.preventDefault();
        stop();
        onLost();
    }

    function resize(): void {
        const { clientWidth: width, clientHeight: height } = container;
        if (width === 0 || height === 0) {
            return;
        }
        const aspect = width / height;
        camera.left = -VIEW.halfSize * aspect;
        camera.right = VIEW.halfSize * aspect;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height);
        render();
    }

    applyPalette();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    window.addEventListener('pointermove', handlePointer, { passive: true });
    canvas.addEventListener('webglcontextlost', handleLost);

    return {
        setDark(next) {
            palette = next ? NIGHT : DAY;
            applyPalette();
            if (!disposed) {
                render();
            }
        },
        setRunning(next) {
            if (disposed || frozen || next === running) {
                return;
            }
            if (next) {
                running = true;
                frame = requestAnimationFrame(tick);
            } else {
                stop();
            }
        },
        dispose() {
            if (disposed) {
                return;
            }
            disposed = true;
            samples = [];
            stop();
            resizeObserver.disconnect();
            window.removeEventListener('pointermove', handlePointer);
            canvas.removeEventListener('webglcontextlost', handleLost);
            scene.traverse((object) => {
                if (object instanceof Mesh) {
                    object.geometry.dispose();
                    (object.material as Material).dispose();
                }
            });
            sun.dispose();
            renderer.dispose();
            if (!renderer.getContext().isContextLost()) {
                renderer.forceContextLoss();
            }
            canvas.remove();
        },
    };
}
