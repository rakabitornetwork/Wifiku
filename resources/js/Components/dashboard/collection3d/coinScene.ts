import { CanvasTexture, CylinderGeometry, DirectionalLight, Group, HemisphereLight, Mesh, MeshPhongMaterial, OrthographicCamera, Scene, SRGBColorSpace, WebGLRenderer } from 'three';

import { clampDelta } from '../../landing/hero3d/support';
import type { LandingScene, LandingSceneOptions } from '../../landing/hero3d/useLandingScene';
import { coinStack, DROP_TOTAL_SECONDS, dropOffset, HOP_TOTAL_SECONDS, hopOffset } from './coins';

export type CoinStackData = { share: number; color: string };

export interface CoinScene extends LandingScene {
    /** Tumpukan dari kiri ke kanan, masing-masing di tengah kolomnya; data baru menjatuhkan koin dari awal. */
    setStacks(stacks: CoinStackData[]): void;
    /** Gelombang lompatan sekali jalan. */
    hop(): void;
}

const MAX_PIXEL_RATIO = 2;
const TILT = 0.42;
const MAX_RADIUS = 34;
const RADIUS_IN_COLUMN = 0.36;
const PAD_HEIGHT = 4;
const BOTTOM_MARGIN = 6;
/** Ruang di atas tumpukan penuh: tepi kanvas memudar dan koin perlu tempat untuk melompat. */
const TOP_MARGIN = 22;
const DROP_DISTANCE = 1.1;
const HOP_DISTANCE = 0.09;
const HOP_PAUSE_MS = 4500;
const DAY = { pad: '#cbd5e1', sky: '#ffffff', ground: '#94a3b8' };
const NIGHT = { pad: '#334155', sky: '#e0e7ff', ground: '#1e293b' };

type PlacedCoin = { mesh: Mesh; stack: number; index: number; y: number; turn: number };

/** Muka koin bertuliskan Rp; putih agar mengikuti warna bahannya. */
function createFaceTexture(): CanvasTexture {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d');

    if (context) {
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, size, size);
        context.strokeStyle = context.fillStyle = 'rgba(0, 0, 0, 0.32)';
        context.lineWidth = 5;
        context.beginPath();
        context.arc(size / 2, size / 2, size * 0.4, 0, Math.PI * 2);
        context.stroke();
        context.font = `700 ${size * 0.4}px sans-serif`;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText('Rp', size / 2, size * 0.53);
    }

    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 4;

    return texture;
}

/** Tumpukan koin 3D dengan satuan piksel layar. Di sela animasi tidak ada bingkai yang digambar. */
export function createCoinScene(container: HTMLElement, { dark, onReady, onLost }: LandingSceneOptions): CoinScene {
    const renderer = new WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    container.appendChild(canvas);

    const scene = new Scene();
    const camera = new OrthographicCamera(-1, 1, 1, -1, 1, 2000);
    camera.position.set(0, Math.sin(TILT) * 1000, Math.cos(TILT) * 1000);
    camera.lookAt(0, 0, 0);
    const sky = new HemisphereLight('#ffffff', '#ffffff', 2);
    const sun = new DirectionalLight('#ffffff', 1.9);
    sun.position.set(-90, 160, 120);
    const stage = new Group();
    scene.add(sky, sun, stage);

    const coinGeometry = new CylinderGeometry(1, 1, 1, 40);
    const padGeometry = new CylinderGeometry(1, 1, 1, 48);
    const faceTexture = createFaceTexture();
    const padMaterial = new MeshPhongMaterial({ shininess: 10, specular: '#111111' });
    const materials = new Map<string, MeshPhongMaterial[]>();
    let stacks: CoinStackData[] = [];
    let coins: PlacedCoin[] = [];
    let towerHeight = 0;
    let phase: 'drop' | 'hop' | 'rest' = 'rest';
    let elapsed = 0;
    let frame = 0;
    let timer = 0;
    let lastTime: number | undefined;
    let running = false;
    let ready = false;
    let disposed = false;

    /** Urutan bahan silinder: sisi, muka atas, muka bawah. */
    function coinMaterials(color: string): MeshPhongMaterial[] {
        let found = materials.get(color);

        if (!found) {
            const rim = new MeshPhongMaterial({ color, shininess: 60, specular: '#555555', flatShading: true });
            const face = new MeshPhongMaterial({ color, shininess: 60, specular: '#333333', map: faceTexture });
            found = [rim, face, rim];
            materials.set(color, found);
        }

        return found;
    }

    function build(): void {
        const { clientWidth: width, clientHeight: height } = container;
        stage.clear();
        coins = [];

        if (width === 0 || height === 0 || stacks.length === 0) {
            return;
        }

        const column = width / stacks.length;
        const radius = Math.min(MAX_RADIUS, column * RADIUS_IN_COLUMN);
        const padRadius = radius * 1.18;
        const rimRise = padRadius * Math.sin(TILT);
        towerHeight = (height - 2 * rimRise - BOTTOM_MARGIN - TOP_MARGIN) / Math.cos(TILT) - PAD_HEIGHT;
        // Bibir depan alas menempel di tepi bawah kanvas.
        const bottom = (rimRise + BOTTOM_MARGIN - height / 2) / Math.cos(TILT);

        stacks.forEach(({ share, color }, stack) => {
            const x = (stack + 0.5) * column - width / 2;
            const pad = new Mesh(padGeometry, padMaterial);
            pad.scale.set(padRadius, PAD_HEIGHT, padRadius);
            pad.position.set(x, bottom + PAD_HEIGHT / 2, 0);
            stage.add(pad);

            coinStack(share).forEach((coin, index) => {
                const mesh = new Mesh(coinGeometry, coinMaterials(color));
                const thickness = coin.thickness * towerHeight;
                // Digeser sedikit agar tampak seperti tumpukan sungguhan.
                mesh.position.set(x + Math.sin(index * 2.4 + stack) * radius * 0.05, 0, Math.cos(index * 1.7 + stack) * radius * 0.05);
                mesh.scale.set(radius, Math.max(0.5, thickness - 1), radius);
                stage.add(mesh);
                coins.push({ mesh, stack, index, y: bottom + PAD_HEIGHT + coin.y * towerHeight + thickness / 2, turn: Math.sin(index * 1.3 + stack) * 0.35 });
            });
        });

        camera.left = -width / 2;
        camera.right = width / 2;
        camera.top = height / 2;
        camera.bottom = -height / 2;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height);
    }

    function render(): void {
        if (disposed || container.clientWidth === 0) {
            return;
        }

        for (const { mesh, stack, index, y, turn } of coins) {
            const drop = phase === 'drop' ? dropOffset(elapsed, stack, index) : 0;
            const hop = phase === 'hop' ? hopOffset(elapsed, stack, index) : 0;
            mesh.visible = drop !== null;
            mesh.position.y = y + (drop ?? 0) * towerHeight * DROP_DISTANCE + hop * towerHeight * HOP_DISTANCE;
            mesh.rotation.y = turn + (drop ?? 0) * 3 + hop * 0.5;
        }

        renderer.render(scene, camera);
    }

    function start(next: 'drop' | 'hop'): void {
        window.clearTimeout(timer);
        timer = 0;
        phase = next;
        elapsed = 0;
        wake();
    }

    function tick(now: number): void {
        elapsed += lastTime === undefined ? 0 : clampDelta((now - lastTime) / 1000);
        lastTime = now;

        if (elapsed >= (phase === 'drop' ? DROP_TOTAL_SECONDS : HOP_TOTAL_SECONDS)) {
            phase = 'rest';
        }

        render();

        if (!ready) {
            ready = true;
            onReady();
        }

        if (phase === 'rest') {
            stop();
            timer = window.setTimeout(() => start('hop'), HOP_PAUSE_MS);
        } else {
            frame = requestAnimationFrame(tick);
        }
    }

    function stop(): void {
        cancelAnimationFrame(frame);
        window.clearTimeout(timer);
        frame = timer = 0;
        lastTime = undefined;
    }

    function wake(): void {
        if (running && !disposed && frame === 0 && stacks.length > 0) {
            frame = requestAnimationFrame(tick);
        }
    }

    function applyTheme(isDark: boolean): void {
        const theme = isDark ? NIGHT : DAY;
        padMaterial.color.set(theme.pad);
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
        build();
        render();
    });
    resizeObserver.observe(container);

    return {
        setStacks(next) {
            stacks = next;
            build();
            start('drop');
        },
        hop() {
            if (phase === 'rest') {
                start('hop');
            }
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
            [coinGeometry, padGeometry, faceTexture, padMaterial, ...[...materials.values()].flat()].forEach((resource) => resource.dispose());
            renderer.dispose();
            if (!renderer.getContext().isContextLost()) {
                renderer.forceContextLoss();
            }
            canvas.remove();
        },
    };
}
