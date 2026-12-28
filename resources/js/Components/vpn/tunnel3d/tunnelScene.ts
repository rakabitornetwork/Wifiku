import {
    BoxGeometry,
    Color,
    CylinderGeometry,
    DirectionalLight,
    DoubleSide,
    Group,
    HemisphereLight,
    Mesh,
    MeshBasicMaterial,
    MeshLambertMaterial,
    OrthographicCamera,
    Scene,
    SphereGeometry,
    TorusGeometry,
    WebGLRenderer,
} from 'three';

import { clampDelta, FRAME_SAMPLE_SIZE, isTooSlow } from '../../landing/hero3d/support';
import type { LandingScene, LandingSceneOptions } from '../../landing/hero3d/useLandingScene';
import { blocks, fitTunnel, isRingLit, pathPoint, ringCount, RING_RADIUS, ringPoint, type Tone } from './layout';
import { momentAt, SETTLED } from './story';

export interface TunnelScene extends LandingScene {
    /** Dipanggil saat layanan yang dibawa paket berganti; null = tidak ada paket. */
    onService(handler: (service: number | null) => void): void;
}

type Palette = Record<Tone, string> & { ring: string; ringOff: string; tube: string; packet: string; reply: string; sky: string; ground: string; skyPower: number; sunPower: number };
const DAY: Palette = { body: '#e2e8f0', dark: '#475569', screen: '#818cf8', light: '#10b981', line: '#94a3b8', ring: '#6366f1', ringOff: '#cbd5e1', tube: '#818cf8', packet: '#a21caf', reply: '#059669', sky: '#ffffff', ground: '#c7d2fe', skyPower: 2, sunPower: 1.7 };
const NIGHT: Palette = { body: '#94a3c8', dark: '#334155', screen: '#a5b4fc', light: '#34d399', line: '#64748b', ring: '#a78bfa', ringOff: '#334155', tube: '#8b5cf6', packet: '#f5d0fe', reply: '#6ee7b7', sky: '#c7d2fe', ground: '#312e81', skyPower: 1.8, sunPower: 1.4 };
const MAX_PIXEL_RATIO = 1.75;
const CAMERA_DISTANCE = 30;
const TUBE_OPACITY = 0.16;

/** Laptop, server VPN, dan router yang dihubungkan terowongan cahaya. Kameranya diam supaya label HTML tetap pas. */
export function createTunnelScene(container: HTMLElement, { dark, onReady, onLost }: LandingSceneOptions): TunnelScene {
    const renderer = new WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    container.appendChild(canvas);

    const scene = new Scene();
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 80);
    const sky = new HemisphereLight();
    const sun = new DirectionalLight();
    sun.position.set(-3, 9, 7);
    scene.add(sky, sun);

    const lambert = () => new MeshLambertMaterial();
    const tones = { body: lambert(), dark: lambert(), screen: new MeshBasicMaterial(), light: new MeshBasicMaterial(), line: new MeshBasicMaterial() } satisfies Record<Tone, MeshLambertMaterial | MeshBasicMaterial>;
    const ringMaterials = Array.from({ length: Math.max(ringCount(true), ringCount(false)) }, () => new MeshBasicMaterial());
    const tubeMaterial = new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
    const packetMaterial = new MeshBasicMaterial();
    const boxGeometry = new BoxGeometry(1, 1, 1);
    const ringGeometry = new TorusGeometry(RING_RADIUS, 0.035, 8, 36);
    const tubeGeometry = new CylinderGeometry(RING_RADIUS, RING_RADIUS, 1, 28, 1, true);
    const packetGeometry = new SphereGeometry(0.16, 16, 12);
    const packet = new Mesh(packetGeometry, packetMaterial);
    scene.add(packet);

    let stage = new Group();
    let isVertical: boolean | undefined;
    let palette = dark ? NIGHT : DAY;
    let elapsed = 0;
    let frozen = false;
    let service: number | null = null;
    let handleService: ((service: number | null) => void) | undefined;
    const lit = new Color();
    const unlit = new Color();

    function build(vertical: boolean): void {
        scene.remove(stage);
        stage = new Group();
        isVertical = vertical;
        for (const { tone, center, size } of blocks(vertical)) {
            const mesh = new Mesh(boxGeometry, tones[tone]);
            mesh.position.set(...center);
            mesh.scale.set(...size);
            stage.add(mesh);
        }
        ringMaterials.slice(0, ringCount(vertical)).forEach((material, index) => {
            const ring = new Mesh(ringGeometry, material);
            ring.position.set(...ringPoint(index, vertical));
            ring.rotation.y = vertical ? 0 : Math.PI / 2;
            stage.add(ring);
        });
        const tube = new Mesh(tubeGeometry, tubeMaterial);
        const [startX, , startZ] = pathPoint('tunnel', 0, vertical);
        const [endX, , endZ] = pathPoint('tunnel', 1, vertical);
        tube.position.set(...pathPoint('tunnel', 0.5, vertical));
        tube.scale.y = Math.abs(endX - startX) + Math.abs(endZ - startZ);
        tube.rotation.set(vertical ? Math.PI / 2 : 0, 0, vertical ? 0 : Math.PI / 2);
        stage.add(tube);
        scene.add(stage);
    }

    function applyPalette(): void {
        for (const tone of Object.keys(tones) as Tone[]) {
            tones[tone].color.set(palette[tone]);
        }
        lit.set(palette.ring);
        unlit.set(palette.ringOff);
        tubeMaterial.color.set(palette.tube);
        sky.color.set(palette.sky);
        sky.groundColor.set(palette.ground);
        sky.intensity = palette.skyPower;
        sun.intensity = palette.sunPower;
    }

    function render(): void {
        if (isVertical === undefined) {
            return;
        }
        const vertical = isVertical;
        const moment = frozen ? SETTLED : momentAt(elapsed);
        ringMaterials.forEach((material, index) => material.color.copy(isRingLit(index, moment.glow, vertical) ? lit : unlit));
        tubeMaterial.opacity = TUBE_OPACITY * moment.glow;

        packet.visible = moment.packet !== null || moment.connect !== null;
        if (moment.packet) {
            packet.position.set(...pathPoint(moment.packet.leg, moment.packet.progress, isVertical));
            packetMaterial.color.set(moment.packet.reply ? palette.reply : palette.packet);
        } else if (moment.connect !== null) {
            packet.position.set(...pathPoint('tunnel', 1 - moment.connect, isVertical));
            packetMaterial.color.set(palette.reply);
        }
        renderer.render(scene, camera);

        if (moment.service !== service) {
            service = moment.service;
            handleService?.(service);
        }
    }

    let frame = 0;
    let lastTime: number | undefined;
    const samples: number[] = [];
    let running = false;
    let ready = false;
    let disposed = false;

    function tick(now: number): void {
        frame = requestAnimationFrame(tick);

        if (lastTime !== undefined) {
            const seconds = (now - lastTime) / 1000;
            elapsed += clampDelta(seconds);
            if (samples.length < FRAME_SAMPLE_SIZE) {
                samples.push(seconds);
                if (isTooSlow(samples)) {
                    frozen = true;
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
        const fit = fitTunnel({ width, height });
        if (fit.isVertical !== isVertical) {
            build(fit.isVertical);
        }
        const flat = Math.cos(fit.elevation) * CAMERA_DISTANCE;
        camera.position.set(Math.sin(fit.yaw) * flat, Math.sin(fit.elevation) * CAMERA_DISTANCE, Math.cos(fit.yaw) * flat);
        camera.lookAt(0, 0, 0);
        camera.left = -fit.origin.left / fit.scale;
        camera.right = (width - fit.origin.left) / fit.scale;
        camera.top = fit.origin.top / fit.scale;
        camera.bottom = (fit.origin.top - height) / fit.scale;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height);
        render();
    }

    applyPalette();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    canvas.addEventListener('webglcontextlost', handleLost);

    return {
        onService(handler) {
            handleService = handler;
        },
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
            handleService = undefined;
            stop();
            resizeObserver.disconnect();
            canvas.removeEventListener('webglcontextlost', handleLost);
            [boxGeometry, ringGeometry, tubeGeometry, packetGeometry, tubeMaterial, packetMaterial, ...ringMaterials, ...Object.values(tones)].forEach((resource) => resource.dispose());
            renderer.dispose();
            if (!renderer.getContext().isContextLost()) {
                renderer.forceContextLoss();
            }
            canvas.remove();
        },
    };
}
