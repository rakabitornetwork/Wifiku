import { BoxGeometry, Color, CylinderGeometry, DirectionalLight, Group, HemisphereLight, InstancedMesh, type Material, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial, OrthographicCamera, Scene, WebGLRenderer } from 'three';

import type { LandingScene, LandingSceneOptions } from '../hero3d/useLandingScene';
import type { Home, Wall } from './homes';
import { levelStyle } from './levels';
import { CAMERA_ELEVATION, CAMERA_YAW, fitPlan, floorStart, planLength, WALL_HEIGHT } from './plan';
import { cells, type Spot } from './signal';

export interface SignalScene extends LandingScene {
    update(home: Home, router: Spot): void;
}

const DAY = { slab: '#f1f5f9', wall: '#a5b0c9', router: '#4f46e5', sky: '#ffffff', ground: '#c7d2fe', sun: '#fff4dc', skyPower: 1.9, sunPower: 1.8 };
const NIGHT: typeof DAY = { slab: '#1e293b', wall: '#7c89b0', router: '#a5b4fc', sky: '#8fa2ff', ground: '#312e81', sun: '#b9c6ff', skyPower: 1.6, sunPower: 1.2 };
const MAX_PIXEL_RATIO = 1.75;
const WALL_THICKNESS = 0.14;
const SLAB_THICKNESS = 0.25;
const TILE_HEIGHT = 0.05;

/** Rumah tanpa atap dilihat dari atas miring. Hanya menggambar saat ada yang berubah. */
export function createSignalScene(container: HTMLElement, { dark, onReady, onLost }: LandingSceneOptions): SignalScene {
    const renderer = new WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    container.appendChild(canvas);

    const scene = new Scene();
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
    const flat = Math.cos(CAMERA_ELEVATION) * 40;
    camera.position.set(Math.sin(CAMERA_YAW) * flat, Math.sin(CAMERA_ELEVATION) * 40, Math.cos(CAMERA_YAW) * flat);
    camera.lookAt(0, 0, 0);
    const sky = new HemisphereLight();
    const sun = new DirectionalLight();
    sun.position.set(-4, 9, 6);
    scene.add(sky, sun);

    const slabMaterial = new MeshLambertMaterial();
    const wallMaterial = new MeshLambertMaterial();
    const routerMaterial = new MeshLambertMaterial();
    const tileMaterial = new MeshBasicMaterial();
    const unitBox = new BoxGeometry(1, 1, 1);
    const antennaGeometry = new CylinderGeometry(0.035, 0.035, 0.6, 6);

    const routerModel = new Group();
    const addPart = (geometry: BoxGeometry | CylinderGeometry, [x, y, z]: number[], [width, height, depth]: number[] = [1, 1, 1]) => {
        const mesh = new Mesh(geometry, routerMaterial);
        mesh.position.set(x, y, z);
        mesh.scale.set(width, height, depth);
        routerModel.add(mesh);
    };
    addPart(unitBox, [0, 0.2, 0], [0.7, 0.18, 0.45]);
    addPart(antennaGeometry, [-0.25, 0.55, -0.15]);
    addPart(antennaGeometry, [0.25, 0.55, -0.15]);
    scene.add(routerModel);

    let house = new Group();
    let tiles: InstancedMesh | undefined;
    let current: { home: Home; router: Spot } | undefined;

    function build(home: Home): void {
        scene.remove(house);
        tiles?.dispose();
        house = new Group();
        const box = (material: Material, x: number, y: number, z: number, width: number, height: number, depth: number) => {
            const mesh = new Mesh(unitBox, material);
            mesh.position.set(x, y, z);
            mesh.scale.set(width, height, depth);
            house.add(mesh);
        };

        home.floors.forEach((floor, index) => {
            const start = floorStart(home, index) - planLength(home) / 2;
            const side = -home.width / 2;
            box(slabMaterial, start + home.depth / 2, -SLAB_THICKNESS / 2, 0, home.depth + WALL_THICKNESS, SLAB_THICKNESS, home.width + WALL_THICKNESS);
            const outer: Wall[] = [
                [0, 0, home.width, 0],
                [0, home.depth, home.width, home.depth],
                [0, 0, 0, home.depth],
                [home.width, 0, home.width, home.depth],
            ];
            [...floor.walls, ...outer].forEach(([x1, z1, x2, z2]) => {
                box(wallMaterial, start + (z1 + z2) / 2, WALL_HEIGHT / 2, side + (x1 + x2) / 2, Math.abs(z2 - z1) + WALL_THICKNESS, WALL_HEIGHT, Math.abs(x2 - x1) + WALL_THICKNESS);
            });
        });

        tiles = new InstancedMesh(unitBox, tileMaterial, home.floors.length * home.width * home.depth * 4);
        tiles.frustumCulled = false;
        house.add(tiles);
        scene.add(house);
    }

    const matrix = new Matrix4();
    const color = new Color();

    function paint({ home, router }: { home: Home; router: Spot }): void {
        const place = ({ x, z, floor }: Spot): [number, number] => [floorStart(home, floor) + z - planLength(home) / 2, x - home.width / 2];
        cells(home, router).forEach(({ spot, level }, index) => {
            const [x, z] = place(spot);
            const style = levelStyle(level);
            tiles?.setMatrixAt(index, matrix.makeScale(style.size, TILE_HEIGHT, style.size).setPosition(x, TILE_HEIGHT / 2, z));
            tiles?.setColorAt(index, color.set(style.color));
        });
        if (tiles) {
            tiles.instanceMatrix.needsUpdate = true;
            if (tiles.instanceColor) {
                tiles.instanceColor.needsUpdate = true;
            }
        }
        const [x, z] = place(router);
        routerModel.position.set(x, 0, z);
    }

    function applyPalette(isDark: boolean): void {
        const palette = isDark ? NIGHT : DAY;
        slabMaterial.color.set(palette.slab);
        wallMaterial.color.set(palette.wall);
        routerMaterial.color.set(palette.router);
        sky.color.set(palette.sky);
        sky.groundColor.set(palette.ground);
        sky.intensity = palette.skyPower;
        sun.color.set(palette.sun);
        sun.intensity = palette.sunPower;
    }

    let frame = 0;
    let running = false;
    let stale = true;
    let ready = false;
    let disposed = false;

    function invalidate(): void {
        stale = true;
        if (running && frame === 0) {
            frame = requestAnimationFrame(draw);
        }
    }

    function draw(): void {
        frame = 0;
        const { clientWidth: width, clientHeight: height } = container;
        if (!current || width === 0 || height === 0) {
            return;
        }
        stale = false;
        const { scale } = fitPlan(current.home, { width, height }, true);
        camera.right = width / 2 / scale;
        camera.left = -camera.right;
        camera.top = height / 2 / scale;
        camera.bottom = -camera.top;
        camera.updateProjectionMatrix();
        renderer.render(scene, camera);

        if (!ready) {
            ready = true;
            onReady();
        }
    }

    function resize(): void {
        renderer.setSize(container.clientWidth, container.clientHeight);
        // setSize mengosongkan kanvas; gambar langsung supaya tidak berkedip.
        draw();
    }

    function stop(): void {
        cancelAnimationFrame(frame);
        frame = 0;
        running = false;
    }

    function handleLost(event: Event): void {
        event.preventDefault();
        stop();
        onLost();
    }

    applyPalette(dark);
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    canvas.addEventListener('webglcontextlost', handleLost);

    return {
        update(home, router) {
            if (disposed) {
                return;
            }
            if (current?.home !== home) {
                build(home);
            }
            current = { home, router };
            paint(current);
            invalidate();
        },
        setDark(next) {
            applyPalette(next);
            invalidate();
        },
        setRunning(next) {
            if (disposed || next === running) {
                return;
            }
            if (next) {
                running = true;
                if (stale) {
                    invalidate();
                }
            } else {
                stop();
            }
        },
        dispose() {
            if (disposed) {
                return;
            }
            disposed = true;
            stop();
            resizeObserver.disconnect();
            canvas.removeEventListener('webglcontextlost', handleLost);
            tiles?.dispose();
            [unitBox, antennaGeometry, slabMaterial, wallMaterial, routerMaterial, tileMaterial].forEach((resource) => resource.dispose());
            renderer.dispose();
            if (!renderer.getContext().isContextLost()) {
                renderer.forceContextLoss();
            }
            canvas.remove();
        },
    };
}
