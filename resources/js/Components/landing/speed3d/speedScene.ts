import {
    BoxGeometry,
    type BufferGeometry,
    CatmullRomCurve3,
    ConeGeometry,
    CylinderGeometry,
    DirectionalLight,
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

import { cablePoints, HOUSE, type Point, POLE_HEIGHT, ROOF_COLORS, VIEW, WINDOW } from '../hero3d/layout';
import { DAY, NIGHT } from '../hero3d/palette';
import { clampDelta, FRAME_SAMPLE_SIZE, isTooSlow } from '../hero3d/support';
import type { LandingScene, LandingSceneOptions } from '../hero3d/useLandingScene';
import { SLAB, SPEED_CABLE, SPEED_HOUSE, SPEED_POLE, SPEED_TREES, SPEED_VIEW } from './layout';
import { advancePulses, type Flow, MAX_PULSES, type Pulses, seedPulses } from './speed';

export interface SpeedScene extends LandingScene {
    setFlow(flow: Flow): void;
}

const MAX_PIXEL_RATIO = 1.75;
const CAMERA_DISTANCE = 25;
const RING_PERIOD_SECONDS = 2.4;

/** Satu tiang, satu kabel, satu rumah: cahaya di kabel mengikuti kecepatan paket yang dipilih. */
export function createSpeedScene(container: HTMLElement, { dark, onReady, onLost }: LandingSceneOptions): SpeedScene {
    const renderer = new WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    container.appendChild(canvas);

    const scene = new Scene();
    const camera = new OrthographicCamera(-1, 1, SPEED_VIEW.halfHeight, -SPEED_VIEW.halfHeight, 0.1, 60);
    const flat = Math.cos(VIEW.elevation) * CAMERA_DISTANCE;
    camera.position.set(Math.sin(VIEW.yaw) * flat, SPEED_VIEW.targetY + Math.sin(VIEW.elevation) * CAMERA_DISTANCE, Math.cos(VIEW.yaw) * flat);
    camera.lookAt(0, SPEED_VIEW.targetY, 0);

    const sky = new HemisphereLight();
    const sun = new DirectionalLight();
    sun.position.set(3, 9, 6);
    scene.add(sky, sun);

    const lambert = () => new MeshLambertMaterial({ flatShading: true });
    const surfaces = { grass: lambert(), soil: lambert(), wall: lambert(), metal: lambert(), wood: lambert(), leaf: lambert() };
    const basics = { cable: new MeshBasicMaterial(), pulse: new MeshBasicMaterial(), windowOn: new MeshBasicMaterial() };

    function add(geometry: BufferGeometry, material: Material, [x, y, z]: Point): Mesh {
        const mesh = new Mesh(geometry, material);
        mesh.position.set(x, y, z);
        scene.add(mesh);

        return mesh;
    }

    const grassHeight = 0.1;
    add(new BoxGeometry(SLAB.halfLength * 2, grassHeight, SLAB.halfWidth * 2), surfaces.grass, [0, -grassHeight / 2, 0]).rotation.y = Math.PI / 4;
    add(new BoxGeometry(SLAB.halfLength * 2, SLAB.thickness - grassHeight, SLAB.halfWidth * 2), surfaces.soil, [0, -(SLAB.thickness + grassHeight) / 2, 0]).rotation.y = Math.PI / 4;

    for (const { x, z, scale } of SPEED_TREES) {
        add(new CylinderGeometry(0.07 * scale, 0.09 * scale, 0.4 * scale, 6), surfaces.wood, [x, 0.2 * scale, z]);
        add(new ConeGeometry(0.42 * scale, 1.1 * scale, 7), surfaces.leaf, [x, 0.9 * scale, z]);
    }

    add(new CylinderGeometry(0.06, 0.08, POLE_HEIGHT, 8), surfaces.wood, [SPEED_POLE.x, POLE_HEIGHT / 2, SPEED_POLE.z]);
    add(new BoxGeometry(0.42, 0.5, 0.32), surfaces.metal, [SPEED_POLE.x, POLE_HEIGHT - 0.35, SPEED_POLE.z]);

    const { x: houseX, z: houseZ } = SPEED_HOUSE;
    const face = HOUSE.width / 2 + 0.01;
    const roofTop = HOUSE.height + HOUSE.roofHeight;
    const roof = new ConeGeometry((HOUSE.width / 2 + HOUSE.roofOverhang) * Math.SQRT2, HOUSE.roofHeight, 4);
    roof.rotateY(Math.PI / 4);
    add(new BoxGeometry(HOUSE.width, HOUSE.height, HOUSE.width), surfaces.wall, [houseX, HOUSE.height / 2, houseZ]);
    add(roof, new MeshLambertMaterial({ color: ROOF_COLORS[SPEED_HOUSE.roof], flatShading: true }), [houseX, HOUSE.height + HOUSE.roofHeight / 2, houseZ]);
    const windowGeometry = new PlaneGeometry(WINDOW.width, WINDOW.height);
    add(windowGeometry, basics.windowOn, [houseX, WINDOW.centerY, houseZ + face]);
    add(windowGeometry, basics.windowOn, [houseX + face, WINDOW.centerY, houseZ]).rotation.y = Math.PI / 2;

    const ringGeometry = new RingGeometry(0.44, 0.52, 20, 1, Math.PI / 4, Math.PI / 2);
    const rings = [0, 1].map(() => {
        const material = new MeshBasicMaterial({ transparent: true, depthWrite: false });
        const mesh = add(ringGeometry, material, [houseX, roofTop, houseZ]);
        mesh.quaternion.copy(camera.quaternion);

        return { mesh, material };
    });

    const curve = new CatmullRomCurve3(cablePoints(SPEED_CABLE.from, SPEED_CABLE.to, SPEED_CABLE.sag).map((point) => new Vector3(...point)));
    add(new TubeGeometry(curve, 24, 0.04, 6), basics.cable, [0, 0, 0]);
    const pulseGeometry = new SphereGeometry(0.11, 12, 8);
    const pulseMeshes = Array.from({ length: MAX_PULSES }, () => add(pulseGeometry, basics.pulse, SPEED_CABLE.from));

    function applyPalette(isDark: boolean): void {
        const palette = isDark ? NIGHT : DAY;
        for (const name of Object.keys(surfaces) as (keyof typeof surfaces)[]) {
            surfaces[name].color.set(palette[name]);
        }
        for (const name of Object.keys(basics) as (keyof typeof basics)[]) {
            basics[name].color.set(palette[name]);
        }
        rings.forEach(({ material }) => material.color.set(palette.ring));
        sky.color.set(palette.sky);
        sky.groundColor.set(palette.ground);
        sky.intensity = palette.skyPower;
        sun.color.set(palette.sun);
        sun.intensity = palette.sunPower;
    }

    let flow: Flow | undefined;
    let pulses: Pulses = { progress: [], rate: 0, emission: 0 };
    let elapsed = 0;

    function render(): void {
        pulseMeshes.forEach((mesh, index) => {
            const progress = pulses.progress[index];
            mesh.visible = progress !== undefined;
            if (progress !== undefined) {
                curve.getPointAt(progress, mesh.position);
            }
        });
        rings.forEach(({ mesh, material }, order) => {
            const phase = (elapsed / RING_PERIOD_SECONDS + 0.35 + order / 2) % 1;
            mesh.scale.setScalar(0.4 + phase * 0.6);
            material.opacity = Math.sin(phase * Math.PI) * 0.9;
        });
        renderer.render(scene, camera);
    }

    let frame = 0;
    let lastTime: number | undefined;
    const samples: number[] = [];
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
            if (flow) {
                pulses = advancePulses(pulses, delta, flow);
            }
            if (samples.length < FRAME_SAMPLE_SIZE) {
                samples.push(seconds);
                if (isTooSlow(samples)) {
                    // Perangkat tidak kuat: berhenti selamanya; ganti paket hanya menggambar ulang sekali.
                    frozen = true;
                    pulses = flow ? seedPulses(flow) : pulses;
                    stop();
                }
            }
        }
        lastTime = running ? now : undefined;
        render();

        if (!ready) {
            ready = true;
            onReady();
        }
    }

    function stop(): void {
        cancelAnimationFrame(frame);
        running = false;
        lastTime = undefined;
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
        const halfWidth = SPEED_VIEW.halfHeight * (width / height);
        camera.left = -halfWidth;
        camera.right = halfWidth;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height);
        render();
    }

    applyPalette(dark);
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    canvas.addEventListener('webglcontextlost', handleLost);

    return {
        setFlow(next) {
            if (disposed) {
                return;
            }
            if (!flow || frozen) {
                pulses = seedPulses(next);
            }
            flow = next;
            if (frozen) {
                render();
            }
        },
        setDark(next) {
            applyPalette(next);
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
            stop();
            resizeObserver.disconnect();
            canvas.removeEventListener('webglcontextlost', handleLost);
            scene.traverse((object) => {
                if (object instanceof Mesh) {
                    object.geometry.dispose();
                    (object.material as Material).dispose();
                }
            });
            renderer.dispose();
            if (!renderer.getContext().isContextLost()) {
                renderer.forceContextLoss();
            }
            canvas.remove();
        },
    };
}
