import {
    BoxGeometry,
    BufferGeometry,
    Color,
    ConeGeometry,
    CylinderGeometry,
    DirectionalLight,
    Float32BufferAttribute,
    Group as SceneGroup,
    HemisphereLight,
    InstancedMesh,
    type Material,
    MathUtils,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    MeshLambertMaterial,
    MOUSE,
    OctahedronGeometry,
    PerspectiveCamera,
    Quaternion,
    Raycaster,
    RingGeometry,
    Scene,
    Vector2,
    Vector3,
    WebGLRenderer,
} from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';

import { stateColor } from './colors';
import { isTooSlow } from '../landing/hero3d/support';
import { type Group, GROUP_HEADER, type HouseSpot, houseState, type Island, ISLAND_HEADER } from './layout';

export interface NetworkScene {
    /** `visible` berisi id pelanggan yang lolos filter; sisanya diredupkan tanpa dipindahkan. */
    update(islands: Island[], visible: Set<number>): void;
    focusCustomer(id: number): void;
    /** `undefined` = seluruh jaringan, `null` = pulau pelanggan tanpa router. */
    focusRouter(id: number | null | undefined): void;
    select(id: number | null): void;
    /** Layar monitor: gerak pelan terus-menerus, tanpa kendali pengguna. */
    setTouring(on: boolean): void;
    setDark(dark: boolean): void;
    dispose(): void;
}

interface Options {
    dark: boolean;
    selectable: boolean;
    onSelect(id: number | null): void;
    onReady(): void;
    onLost(): void;
}

const DAY = { ground: '#dbe3ef', soil: '#b6c2d4', wall: '#ffffff', wallOff: '#94a3b8', pole: '#8b6a4f', muted: '#c3ccda', windowOff: '#475569', sky: '#ffffff', bounce: '#c7d2fe', sun: '#fff4dc', skyPower: 2, sunPower: 1.9 };
const NIGHT: typeof DAY = { ground: '#46557a', soil: '#2c3654', wall: '#c4cdea', wallOff: '#5d6a8c', pole: '#8b7a70', muted: '#54638a', windowOff: '#1c2338', sky: '#aab8ff', bounce: '#312e81', sun: '#d6deff', skyPower: 1.7, sunPower: 1.4 };
const TOWER_COLORS = { online: '#6366f1', offline: '#ef4444', unknown: '#94a3b8' };
const WINDOW_ON = '#ffc94d';

const HOUSE_WIDTH = 0.95;
const WALL_HEIGHT = 0.62;
const ROOF_HEIGHT = 0.6;
const DIMMED_SCALE = 0.5;
const MAX_PIXEL_RATIO = 1.75;
const TILT = MathUtils.degToRad(42);
const YAW = MathUtils.degToRad(18);
const FOCUS_SECONDS = 0.5;
const TOUR_FOCUS_SECONDS = 3;
const TOUR_SWAY = MathUtils.degToRad(9);
/** Sedikit di bawah 1/30 detik supaya layar 60 Hz tepat menggambar tiap dua bingkai. */
const TOUR_FRAME_MS = 30;
const UP = new Vector3(0, 1, 0);
const DRAG_TOLERANCE_PX = 6;
const DETAIL_LABEL_DISTANCE = 48;
const HOUSE_DISTANCE = 15;

const LABEL = 'pointer-events-none rounded-md px-2 py-0.5 text-center whitespace-nowrap shadow-sm';
const ISLAND_LABEL = `${LABEL} bg-slate-900/85 text-xs font-semibold text-white`;
const GROUP_LABEL = `${LABEL} border border-slate-300 bg-white/95 text-[11px] font-medium text-slate-700`;
const ALERT_LABEL = `${LABEL} bg-red-600 text-[11px] font-semibold text-white`;

/** Layar monitor dibaca dari jauh, jadi labelnya lebih besar. */
const FAR_TEXT = 'lg:text-lg';

const layoutKey = (islands: Island[]) => JSON.stringify(islands.map((island) => [island.router?.id, island.width, island.depth, island.x, island.z, island.groups.map((group) => [group.odp?.id, group.x, group.z, group.houses.map((house) => house.customer.id)])]));

function islandText({ router, online, total }: Island): string {
    const name = router?.name ?? 'Tanpa router';

    return `${name} · ${router?.status === 'offline' ? 'router mati' : `${online}/${total} online`}`;
}

function groupText({ odp, houses }: Group): string {
    if (!odp) {
        return `Belum ada ODP · ${houses.length}`;
    }

    return `${odp.code} · ${odp.customers_count}/${odp.total_ports} port${odp.open_outages_count > 0 ? ' · GANGGUAN' : ''}`;
}

/** Dua jendela (depan dan kanan) dalam satu geometri supaya cukup satu InstancedMesh. */
function windowGeometry(): BufferGeometry {
    const [w, low, high, face] = [0.18, 0.2, 0.46, HOUSE_WIDTH / 2 + 0.012];
    const quad = (a: number[], b: number[], c: number[], d: number[]) => [...a, ...b, ...c, ...a, ...c, ...d];
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute([...quad([-w, low, face], [w, low, face], [w, high, face], [-w, high, face]), ...quad([face, low, w], [face, low, -w], [face, high, -w], [face, high, w])], 3));

    return geometry;
}

export function createNetworkScene(container: HTMLElement, { dark, selectable, onSelect, onReady, onLost }: Options): NetworkScene {
    const renderer = new WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    const labels = new CSS2DRenderer();
    Object.assign(labels.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none', overflow: 'hidden' });
    container.append(canvas, labels.domElement);

    const scene = new Scene();
    const camera = new PerspectiveCamera(35, 1, 0.5, 1000);
    const controls = new MapControls(camera, canvas);
    controls.enableDamping = false;
    controls.minPolarAngle = MathUtils.degToRad(12);
    controls.maxPolarAngle = MathUtils.degToRad(68);
    controls.minDistance = 7;
    controls.mouseButtons = { LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE };

    const sky = new HemisphereLight();
    const sun = new DirectionalLight();
    sun.position.set(6, 12, 8);
    scene.add(sky, sun);

    const materials = {
        ground: new MeshLambertMaterial({ flatShading: true }),
        soil: new MeshLambertMaterial({ flatShading: true }),
        pole: new MeshLambertMaterial({ flatShading: true }),
        house: new MeshLambertMaterial({ flatShading: true }),
        window: new MeshBasicMaterial(),
        marker: new MeshBasicMaterial({ color: '#ef4444' }),
        ring: new MeshBasicMaterial({ color: '#f59e0b' }),
        tower: {
            online: new MeshLambertMaterial({ color: TOWER_COLORS.online, flatShading: true }),
            offline: new MeshLambertMaterial({ color: TOWER_COLORS.offline, flatShading: true }),
            unknown: new MeshLambertMaterial({ color: TOWER_COLORS.unknown, flatShading: true }),
        },
    };
    const wallShape = new BoxGeometry(HOUSE_WIDTH, WALL_HEIGHT, HOUSE_WIDTH).translate(0, WALL_HEIGHT / 2, 0);
    const roofShape = new ConeGeometry((HOUSE_WIDTH / 2 + 0.1) * Math.SQRT2, ROOF_HEIGHT, 4).rotateY(Math.PI / 4).translate(0, WALL_HEIGHT + ROOF_HEIGHT / 2, 0);
    const windowShape = windowGeometry();
    const markerShape = new OctahedronGeometry(0.22).translate(0, WALL_HEIGHT + ROOF_HEIGHT + 0.4, 0);
    const poleShape = new CylinderGeometry(0.07, 0.09, 1.7, 7).translate(0, 0.85, 0);
    const boxShape = new BoxGeometry(0.5, 0.45, 0.35).translate(0, 1.45, 0);
    const towerShape = new ConeGeometry(0.6, 3.6, 4, 1, true).translate(0, 1.8, 0);
    const mastShape = new CylinderGeometry(0.05, 0.05, 0.9, 5).translate(0, 3.9, 0);
    const sharedShapes = [wallShape, roofShape, windowShape, markerShape, poleShape, boxShape, towerShape, mastShape];

    const ring = new Mesh(new RingGeometry(0.85, 1.05, 32).rotateX(-Math.PI / 2), materials.ring);
    ring.visible = false;
    scene.add(ring);

    let world = new SceneGroup();
    scene.add(world);
    let palette = dark ? NIGHT : DAY;
    let islands: Island[] = [];
    let visible = new Set<number>();
    let houses: HouseSpot[] = [];
    let key = '';
    let walls: InstancedMesh | undefined;
    let roofs: InstancedMesh | undefined;
    let windows: InstancedMesh | undefined;
    let markers: InstancedMesh | undefined;
    let towers: Mesh[][] = [];
    let islandLabels: CSS2DObject[] = [];
    let groupLabels: { label: CSS2DObject; island: number; group: number }[] = [];
    let selected: number | null = null;
    let frame = 0;
    let ready = false;
    let disposed = false;
    let hasFocused = false;
    let flight: { from: Vector3; to: Vector3; offsetFrom: Vector3; offsetTo: Vector3; start: number } | undefined;
    let lastFocus: () => void = () => focusRouter(undefined);
    let userMoved = false;
    let touring = false;
    /** Perangkat lambat tidak berayun; layar hanya digambar saat berpindah atau data berubah. */
    let tooSlow = false;
    let frameGaps: number[] = [];
    let lastTick: number | undefined;
    let lastDraw = 0;
    /** Jarak kamera ke titik tujuan sebelum ayunan tur ditambahkan. */
    const restOffset = new Vector3();

    function invalidate(): void {
        if (!disposed && frame === 0) {
            frame = requestAnimationFrame(draw);
        }
    }

    function draw(now: number): void {
        frame = 0;

        if (touring && !tooSlow) {
            if (lastTick !== undefined && frameGaps.length < 60) {
                frameGaps.push((now - lastTick) / 1000);
                tooSlow = isTooSlow(frameGaps);
            }
            lastTick = now;
            if (!document.hidden) {
                invalidate();
            }
            if (now - lastDraw < TOUR_FRAME_MS) {
                return;
            }
            lastDraw = now;
        }

        if (flight) {
            const progress = Math.min(1, (now - flight.start) / 1000 / (touring ? TOUR_FOCUS_SECONDS : FOCUS_SECONDS));
            const eased = 1 - (1 - progress) ** 3;
            controls.target.lerpVectors(flight.from, flight.to, eased);
            restOffset.lerpVectors(flight.offsetFrom, flight.offsetTo, eased);
            camera.position.copy(restOffset).add(controls.target);
            if (progress === 1) {
                flight = undefined;
            } else {
                invalidate();
            }
            controls.update();
        }

        if (touring && !tooSlow) {
            camera.position.copy(restOffset).applyAxisAngle(UP, Math.sin(now / 7000) * TOUR_SWAY).add(controls.target);
            camera.lookAt(controls.target);
        }

        const isClose = camera.position.distanceTo(controls.target) < DETAIL_LABEL_DISTANCE;
        groupLabels.forEach(({ label, island, group }) => {
            label.visible = isClose || (islands[island]?.groups[group]?.odp?.open_outages_count ?? 0) > 0;
        });
        renderer.render(scene, camera);
        labels.render(scene, camera);

        if (!ready) {
            ready = true;
            onReady();
        }
    }

    function createLabel(position: [number, number, number]): CSS2DObject {
        const label = new CSS2DObject(document.createElement('div'));
        label.position.set(...position);
        world.add(label);

        return label;
    }

    function place(shape: BufferGeometry, material: Material, x: number, y: number, z: number): Mesh {
        const mesh = new Mesh(shape, material);
        mesh.position.set(x, y, z);
        world.add(mesh);

        return mesh;
    }

    function clearWorld(): void {
        world.traverse((object) => {
            if (object instanceof CSS2DObject) {
                object.element.remove();
            } else if (object instanceof InstancedMesh) {
                object.dispose();
            } else if (object instanceof Mesh && !sharedShapes.includes(object.geometry)) {
                object.geometry.dispose();
            }
        });
        scene.remove(world);
    }

    function buildWorld(): void {
        clearWorld();
        world = new SceneGroup();
        scene.add(world);
        towers = [];
        islandLabels = [];
        groupLabels = [];
        houses = islands.flatMap((island) => island.groups.flatMap((group) => group.houses));

        islands.forEach((island, islandIndex) => {
            place(new BoxGeometry(island.width, 0.25, island.depth), materials.ground, island.x, -0.125, island.z);
            place(new BoxGeometry(island.width * 0.97, 0.6, island.depth * 0.97), materials.soil, island.x, -0.55, island.z);
            const towerZ = island.z - island.depth / 2 + ISLAND_HEADER / 2 + 0.6;
            towers.push([place(towerShape, materials.tower.unknown, island.x, 0, towerZ), place(mastShape, materials.tower.unknown, island.x, 0, towerZ)]);
            islandLabels.push(createLabel([island.x, 5.1, towerZ]));

            island.groups.forEach((group, groupIndex) => {
                const back = group.z - group.depth / 2 + GROUP_HEADER / 2;
                if (group.odp) {
                    place(poleShape, materials.pole, group.x, 0, back);
                    place(boxShape, materials.tower.unknown, group.x, 0, back);
                }
                groupLabels.push({ label: createLabel([group.x, group.odp ? 2.3 : 0.4, back]), island: islandIndex, group: groupIndex });
            });
        });

        const instanced = (shape: BufferGeometry, material: Material) => {
            const mesh = new InstancedMesh(shape, material, houses.length);
            mesh.frustumCulled = false;
            world.add(mesh);

            return mesh;
        };
        walls = instanced(wallShape, materials.house);
        roofs = instanced(roofShape, materials.house);
        windows = instanced(windowShape, materials.window);
        markers = instanced(markerShape, materials.marker);
    }

    /** Warna, ukuran, dan teks saja; posisi tidak pernah berubah di sini. */
    function paint(): void {
        for (const name of ['ground', 'soil', 'pole'] as const) {
            materials[name].color.set(palette[name]);
        }
        sky.color.set(palette.sky);
        sky.groundColor.set(palette.bounce);
        sky.intensity = palette.skyPower;
        sun.color.set(palette.sun);
        sun.intensity = palette.sunPower;

        islands.forEach((island, index) => {
            const status = island.router?.status ?? 'unknown';
            const size = touring ? ` ${FAR_TEXT}` : '';
            towers[index].forEach((mesh) => (mesh.material = materials.tower[status]));
            islandLabels[index].element.className = (status === 'offline' ? ALERT_LABEL : ISLAND_LABEL) + size;
            islandLabels[index].element.textContent = islandText(island);
        });
        groupLabels.forEach(({ label, island, group }) => {
            const data = islands[island].groups[group];
            label.element.className = ((data.odp?.open_outages_count ?? 0) > 0 ? ALERT_LABEL : GROUP_LABEL) + (touring ? ` ${FAR_TEXT}` : '');
            label.element.textContent = groupText(data);
        });

        if (walls && roofs && windows && markers) {
            const matrix = new Matrix4();
            const color = new Color();
            const upright = new Quaternion();
            const position = new Vector3();
            const size = new Vector3();
            for (const [index, { customer, x, z }] of houses.entries()) {
                const state = houseState(customer);
                const shown = visible.has(customer.id);
                position.set(x, 0, z);
                matrix.compose(position, upright, size.setScalar(shown ? 1 : DIMMED_SCALE));
                walls.setMatrixAt(index, matrix);
                roofs.setMatrixAt(index, matrix);
                windows.setMatrixAt(index, matrix);
                markers.setMatrixAt(index, matrix.compose(position, upright, size.setScalar(shown && state === 'isolated' ? 1 : 0)));
                walls.setColorAt(index, color.set(!shown ? palette.muted : state === 'offline' ? palette.wallOff : palette.wall));
                roofs.setColorAt(index, color.set(shown ? stateColor(state) : palette.muted));
                windows.setColorAt(index, color.set(!shown ? palette.muted : state === 'online' ? WINDOW_ON : palette.windowOff));
            }
            for (const mesh of [walls, roofs, windows, markers]) {
                mesh.instanceMatrix.needsUpdate = true;
                mesh.boundingSphere = null;
                if (mesh.instanceColor) {
                    mesh.instanceColor.needsUpdate = true;
                }
            }
        }

        placeRing();
        invalidate();
    }

    function placeRing(): void {
        const spot = houses.find(({ customer }) => customer.id === selected);
        ring.visible = spot !== undefined;
        if (spot) {
            ring.position.set(spot.x, 0.03, spot.z);
        }
    }

    function flyTo(target: Vector3, distance: number): void {
        const offsetTo = new Vector3(Math.sin(YAW) * Math.cos(TILT), Math.sin(TILT), Math.cos(YAW) * Math.cos(TILT)).multiplyScalar(distance);
        const isInstant = !hasFocused || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        hasFocused = true;
        userMoved = false;
        controls.maxDistance = Math.max(controls.maxDistance === Infinity ? 0 : controls.maxDistance, distance * 1.3);
        camera.far = controls.maxDistance * 3;
        camera.updateProjectionMatrix();

        if (isInstant) {
            flight = undefined;
            restOffset.copy(offsetTo);
            controls.target.copy(target);
            camera.position.copy(target).add(offsetTo);
            controls.update();
        } else {
            flight = { from: controls.target.clone(), to: target, offsetFrom: touring ? restOffset.clone() : camera.position.clone().sub(controls.target), offsetTo, start: performance.now() };
        }
        invalidate();
    }

    function focusRouter(id: number | null | undefined): void {
        const chosen = id === undefined ? islands : islands.filter((island) => (island.router?.id ?? null) === id);
        if (chosen.length === 0) {
            return;
        }
        lastFocus = () => focusRouter(id);
        const left = Math.min(...chosen.map((island) => island.x - island.width / 2));
        const right = Math.max(...chosen.map((island) => island.x + island.width / 2));
        const back = Math.min(...chosen.map((island) => island.z - island.depth / 2));
        const front = Math.max(...chosen.map((island) => island.z + island.depth / 2));
        const [width, depth] = [right - left, front - back];
        const halfHeight = Math.tan(MathUtils.degToRad(camera.fov / 2));
        // Ukuran denah setelah diputar YAW, sebagaimana terlihat di layar.
        const across = width * Math.cos(YAW) + depth * Math.sin(YAW);
        const along = width * Math.sin(YAW) + depth * Math.cos(YAW);
        const forWidth = (across + 2) / 2 / (halfHeight * camera.aspect);
        const forDepth = (along * Math.sin(TILT) + 6) / 2 / halfHeight;
        flyTo(new Vector3((left + right) / 2, 0, (back + front) / 2), Math.max(forWidth, forDepth) + (along / 2) * Math.cos(TILT) * 0.8);
    }

    let pressed: { x: number; y: number; id: number } | undefined;
    const raycaster = new Raycaster();

    function pick(event: PointerEvent): number | null {
        const box = canvas.getBoundingClientRect();
        raycaster.setFromCamera(new Vector2(((event.clientX - box.left) / box.width) * 2 - 1, -((event.clientY - box.top) / box.height) * 2 + 1), camera);
        const hit = raycaster.intersectObjects([walls, roofs].filter((mesh) => mesh !== undefined), false).find(({ instanceId }) => instanceId !== undefined && visible.has(houses[instanceId].customer.id));

        return hit?.instanceId === undefined ? null : houses[hit.instanceId].customer.id;
    }

    function handleDown(event: PointerEvent): void {
        flight = undefined;
        // Jari kedua berarti cubit/putar, bukan klik.
        pressed = event.isPrimary && event.button === 0 ? { x: event.clientX, y: event.clientY, id: event.pointerId } : undefined;
    }

    function handleUp(event: PointerEvent): void {
        if (pressed?.id === event.pointerId && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) <= DRAG_TOLERANCE_PX) {
            onSelect(pick(event));
        }
        pressed = undefined;
    }

    function handleMove(event: PointerEvent): void {
        if (event.pointerType === 'mouse' && event.buttons === 0) {
            canvas.style.cursor = pick(event) === null ? 'grab' : 'pointer';
        }
    }

    function handleStart(): void {
        flight = undefined;
        userMoved = true;
    }

    function handleVisibility(): void {
        // Jeda saat tersembunyi bukan tanda perangkat lambat.
        lastTick = undefined;
        invalidate();
    }

    function handleLost(event: Event): void {
        event.preventDefault();
        cancelAnimationFrame(frame);
        onLost();
    }

    function resize(): void {
        const { clientWidth: width, clientHeight: height } = container;
        if (width === 0 || height === 0) {
            return;
        }
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height);
        labels.setSize(width, height);
        if (hasFocused && !userMoved) {
            hasFocused = false;
            lastFocus();
        }
        invalidate();
    }

    controls.addEventListener('change', invalidate);
    controls.addEventListener('start', handleStart);
    canvas.addEventListener('webglcontextlost', handleLost);
    if (selectable) {
        canvas.addEventListener('pointerdown', handleDown);
        canvas.addEventListener('pointerup', handleUp);
        canvas.addEventListener('pointermove', handleMove);
    }
    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);

    return {
        update(nextIslands, nextVisible) {
            const nextKey = layoutKey(nextIslands);
            islands = nextIslands;
            visible = nextVisible;
            if (nextKey !== key) {
                key = nextKey;
                buildWorld();
            } else {
                houses = islands.flatMap((island) => island.groups.flatMap((group) => group.houses));
            }
            paint();
            if (!hasFocused) {
                focusRouter(undefined);
            }
        },
        focusCustomer(id) {
            const spot = houses.find(({ customer }) => customer.id === id);
            if (spot) {
                lastFocus = () => this.focusCustomer(id);
                flyTo(new Vector3(spot.x, 0, spot.z), HOUSE_DISTANCE);
            }
        },
        focusRouter,
        select(id) {
            selected = id;
            placeRing();
            invalidate();
        },
        setTouring(on) {
            if (on === touring) {
                return;
            }
            touring = on;
            controls.enabled = !on;
            lastTick = undefined;
            frameGaps = [];
            restOffset.copy(camera.position).sub(controls.target);
            document[on ? 'addEventListener' : 'removeEventListener']('visibilitychange', handleVisibility);
            invalidate();
        },
        setDark(next) {
            palette = next ? NIGHT : DAY;
            paint();
        },
        dispose() {
            if (disposed) {
                return;
            }
            disposed = true;
            cancelAnimationFrame(frame);
            resizeObserver.disconnect();
            document.removeEventListener('visibilitychange', handleVisibility);
            controls.dispose();
            canvas.removeEventListener('webglcontextlost', handleLost);
            canvas.removeEventListener('pointerdown', handleDown);
            canvas.removeEventListener('pointerup', handleUp);
            canvas.removeEventListener('pointermove', handleMove);
            clearWorld();
            sharedShapes.forEach((shape) => shape.dispose());
            ring.geometry.dispose();
            const { tower, ...plain } = materials;
            [...Object.values(plain), ...Object.values(tower)].forEach((material) => material.dispose());
            renderer.dispose();
            if (!renderer.getContext().isContextLost()) {
                renderer.forceContextLoss();
            }
            canvas.remove();
            labels.domElement.remove();
        },
    };
}
