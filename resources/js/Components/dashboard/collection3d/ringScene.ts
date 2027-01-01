import { DirectionalLight, Group, HemisphereLight, MathUtils, Mesh, MeshPhongMaterial, PerspectiveCamera, Quaternion, Scene, SphereGeometry, TorusGeometry, Vector3, WebGLRenderer } from 'three';

import { clampDelta } from '../../landing/hero3d/support';
import type { LandingScene, LandingSceneOptions } from '../../landing/hero3d/useLandingScene';

export interface RingScene extends LandingScene {
    setProgress(percent: number, color: string): void;
    /** Posisi kursor -1..1 dari tengah lingkaran; null = posisi diam. Panggilan pertama memiringkan cincin dari tampak depan. */
    setPointer(position: { x: number; y: number } | null): void;
}

/** Ukuran kanvas dalam satuan adegan; sama dengan viewBox gambar diam sehingga keduanya bertumpuk pas. */
const RING_VIEW = 140;
const RING_RADIUS = 54;

const TUBE = 7.5;
const TRACK_TUBE = 5;
const CAMERA_DISTANCE = 420;
const MAX_PIXEL_RATIO = 2;
const REST = { x: -0.5, y: 0.12 };
const REACH = { x: 0.4, y: 0.4 };
const EASE_PER_SECOND = 5;
const SETTLED = 0.001;
const DAY = { track: '#dbe3ee', sky: '#ffffff', ground: '#94a3b8' };
const NIGHT = { track: '#334155', sky: '#e0e7ff', ground: '#1e293b' };

/** Cincin persentase 3D; digambar hanya saat ada yang berubah. */
export function createRingScene(container: HTMLElement, { dark, onReady, onLost }: LandingSceneOptions): RingScene {
    const renderer = new WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    container.appendChild(canvas);

    const scene = new Scene();
    const camera = new PerspectiveCamera(MathUtils.radToDeg(2 * Math.atan(RING_VIEW / 2 / CAMERA_DISTANCE)), 1, 10, 1000);
    camera.position.z = CAMERA_DISTANCE;
    const sky = new HemisphereLight('#ffffff', '#ffffff', 2);
    const sun = new DirectionalLight('#ffffff', 1.8);
    sun.position.set(-60, 120, 140);
    scene.add(sky, sun);

    const trackMaterial = new MeshPhongMaterial({ shininess: 20, specular: '#222222' });
    const progressMaterial = new MeshPhongMaterial({ shininess: 40, specular: '#333333' });
    const capGeometry = new SphereGeometry(TUBE, 24, 16);
    const trackGeometry = new TorusGeometry(RING_RADIUS, TRACK_TUBE, 20, 120);
    const ring = new Group();
    // Torus mulai dari kanan dan berlawanan arah jarum jam; dibalik supaya mulai dari atas dan searah jarum jam.
    const dial = new Group();
    dial.quaternion.copy(new Quaternion().setFromAxisAngle(new Vector3(Math.SQRT1_2, Math.SQRT1_2, 0), Math.PI));
    const progress = new Mesh(new TorusGeometry(RING_RADIUS, TUBE, 24, 1, 0), progressMaterial);
    const startCap = new Mesh(capGeometry, progressMaterial);
    const endCap = new Mesh(capGeometry, progressMaterial);
    startCap.position.x = RING_RADIUS;
    dial.add(new Mesh(trackGeometry, trackMaterial), progress, startCap, endCap);
    ring.add(dial);
    scene.add(ring);

    const target = { x: 0, y: 0, share: 0 };
    const current = { x: 0, y: 0, share: 0 };
    let drawnShare: number | undefined;
    let hasProgress = false;
    let frame = 0;
    let lastTime: number | undefined;
    let running = false;
    let ready = false;
    let disposed = false;

    function shapeProgress(): void {
        if (drawnShare === current.share) {
            return;
        }
        drawnShare = current.share;
        const arc = drawnShare * Math.PI * 2;
        progress.geometry.dispose();
        progress.geometry = new TorusGeometry(RING_RADIUS, TUBE, 24, Math.max(1, Math.ceil(drawnShare * 160)), arc);
        endCap.position.set(Math.cos(arc) * RING_RADIUS, Math.sin(arc) * RING_RADIUS, 0);
        progress.visible = startCap.visible = endCap.visible = drawnShare > 0;
    }

    function render(): void {
        if (disposed || !hasProgress || container.clientWidth === 0) {
            return;
        }
        shapeProgress();
        ring.rotation.set(current.x, current.y, 0);
        renderer.render(scene, camera);
        if (!ready) {
            ready = true;
            onReady();
        }
    }

    function tick(now: number): void {
        const seconds = lastTime === undefined ? 0 : clampDelta((now - lastTime) / 1000);
        lastTime = now;
        const ease = 1 - Math.exp(-EASE_PER_SECOND * seconds);
        let settled = true;
        for (const key of ['x', 'y', 'share'] as const) {
            current[key] += (target[key] - current[key]) * ease;
            if (Math.abs(target[key] - current[key]) < SETTLED) {
                current[key] = target[key];
            } else {
                settled = false;
            }
        }
        render();
        if (settled) {
            stop();
        } else {
            frame = requestAnimationFrame(tick);
        }
    }

    function stop(): void {
        cancelAnimationFrame(frame);
        frame = 0;
        lastTime = undefined;
    }

    function wake(): void {
        if (running && !disposed && frame === 0) {
            frame = requestAnimationFrame(tick);
        }
    }

    function applyTheme(isDark: boolean): void {
        const theme = isDark ? NIGHT : DAY;
        trackMaterial.color.set(theme.track);
        sky.color.set(theme.sky);
        sky.groundColor.set(theme.ground);
    }

    function handleLost(event: Event): void {
        event.preventDefault();
        stop();
        onLost();
    }

    applyTheme(dark);
    canvas.addEventListener('webglcontextlost', handleLost);
    const resizeObserver = new ResizeObserver(() => {
        renderer.setSize(container.clientWidth, container.clientHeight);
        render();
    });
    resizeObserver.observe(container);

    return {
        setProgress(percent, color) {
            progressMaterial.color.set(color);
            target.share = MathUtils.clamp(percent / 100, 0, 1);
            if (!hasProgress) {
                hasProgress = true;
                current.share = target.share;
            }
            render();
            wake();
        },
        setPointer(position) {
            target.x = position ? position.y * REACH.x : REST.x;
            target.y = position ? position.x * REACH.y : REST.y;
            wake();
        },
        setDark(next) {
            applyTheme(next);
            render();
        },
        setRunning(next) {
            running = next;
            if (next) {
                wake();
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
            [progress.geometry, capGeometry, trackGeometry, trackMaterial, progressMaterial].forEach((resource) => resource.dispose());
            renderer.dispose();
            if (!renderer.getContext().isContextLost()) {
                renderer.forceContextLoss();
            }
            canvas.remove();
        },
    };
}
