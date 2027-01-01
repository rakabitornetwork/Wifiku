import { BoxGeometry, Color, Group, Mesh, MeshBasicMaterial, OrthographicCamera, Scene, WebGLRenderer } from 'three';

import { clampDelta } from '../../landing/hero3d/support';
import type { LandingScene, LandingSceneOptions } from '../../landing/hero3d/useLandingScene';
import { type ChartLayout, REST_TILT, RISE } from './layout';

export interface FinanceScene extends LandingScene {
    setLayout(layout: ChartLayout): void;
    /** -1 (kursor di kiri) .. 1 (kanan); null = kembali ke posisi diam. */
    setPointer(position: number | null): void;
}

const MAX_PIXEL_RATIO = 2;
const EASE_PER_SECOND = 7;
const SETTLED = 0.002;

/**
 * Batang 3D dengan proyeksi miring: muka depan tidak pernah bergeser sehingga tingginya selalu tepat terhadap garis skala,
 * hanya sisi dalamnya yang mengikuti kursor. Digambar hanya saat ada yang berubah.
 */
export function createFinanceScene(container: HTMLElement, { onReady, onLost }: LandingSceneOptions): FinanceScene {
    const renderer = new WebGLRenderer({ alpha: true, antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    container.appendChild(canvas);

    const scene = new Scene();
    const camera = new OrthographicCamera(0, 1, 1, 0, 0.1, 200);
    camera.position.z = 100;
    const stage = new Group();
    stage.matrixAutoUpdate = false;
    scene.add(stage);

    const geometry = new BoxGeometry(1, 1, 1);
    const materials = new Map<string, MeshBasicMaterial>();
    let tilt = REST_TILT;
    let target = REST_TILT;
    let frame = 0;
    let lastTime: number | undefined;
    let running = false;
    let ready = false;
    let hasLayout = false;
    let disposed = false;

    /** Warna campuran dihitung di sRGB agar sama persis dengan gambar diam. */
    function material(color: string, mix = '#000000', amount = 0): MeshBasicMaterial {
        const key = `${color}${mix}${amount}`;
        let found = materials.get(key);
        if (!found) {
            const base = new Color(color).convertLinearToSRGB();
            base.lerp(new Color(mix).convertLinearToSRGB(), amount).convertSRGBToLinear();
            found = new MeshBasicMaterial({ color: base });
            materials.set(key, found);
        }

        return found;
    }

    function render(): void {
        if (!hasLayout) {
            return;
        }
        stage.matrix.set(1, 0, -tilt, 0, 0, 1, -RISE, 0, 0, 0, 1, 0, 0, 0, 0, 1);
        stage.matrixWorldNeedsUpdate = true;
        renderer.render(scene, camera);
        if (!ready) {
            ready = true;
            onReady();
        }
    }

    function tick(now: number): void {
        const seconds = lastTime === undefined ? 0 : clampDelta((now - lastTime) / 1000);
        lastTime = now;
        tilt += (target - tilt) * (1 - Math.exp(-EASE_PER_SECOND * seconds));
        const settled = Math.abs(target - tilt) < SETTLED;
        if (settled) {
            tilt = target;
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

    function handleLost(event: Event): void {
        event.preventDefault();
        stop();
        onLost();
    }
    canvas.addEventListener('webglcontextlost', handleLost);

    return {
        setLayout({ box, bars, barWidth, depth, floor }) {
            if (disposed) {
                return;
            }
            stage.clear();
            for (const { x, parts, lidColor } of bars) {
                const lid = material(lidColor, '#ffffff', 0.35);
                for (const { color, y, height } of parts) {
                    const front = material(color);
                    const side = material(color, '#000000', 0.28);
                    const mesh = new Mesh(geometry, [side, side, lid, front, front, front]);
                    mesh.scale.set(barWidth, height, depth);
                    mesh.position.set(x + barWidth / 2, box.height - floor + y + height / 2, -depth / 2);
                    stage.add(mesh);
                }
            }
            camera.right = box.width;
            camera.top = box.height;
            camera.updateProjectionMatrix();
            renderer.setSize(box.width, box.height);
            hasLayout = true;
            render();
        },
        setPointer(position) {
            target = position === null ? REST_TILT : position * 1.3;
            wake();
        },
        // Warna batang sama di tema terang dan gelap.
        setDark() {},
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
            canvas.removeEventListener('webglcontextlost', handleLost);
            geometry.dispose();
            materials.forEach((item) => item.dispose());
            renderer.dispose();
            if (!renderer.getContext().isContextLost()) {
                renderer.forceContextLoss();
            }
            canvas.remove();
        },
    };
}
