import { type Block, blocks, type Fit, type Point, ringCount, RING_RADIUS, ringPoint, screenOf, type Tone } from './layout';

const TONES: Record<Tone, string> = {
    body: 'fill-[#e2e8f0] dark:fill-[#94a3c8]',
    dark: 'fill-[#475569] dark:fill-[#334155]',
    screen: 'fill-[#818cf8] dark:fill-[#a5b4fc]',
    light: 'fill-[#10b981] dark:fill-[#34d399]',
    line: 'fill-[#94a3b8] dark:fill-[#64748b]',
};
const RING_STEPS = 28;

const toText = (fit: Fit, points: Point[]) =>
    points
        .map((point) => screenOf(fit, point))
        .map(({ left, top }) => `${left.toFixed(1)},${top.toFixed(1)}`)
        .join(' ');

/** Tiga sisi kotak yang terlihat kamera: atas, depan, dan kanan. */
function BlockFaces({ fit, block: { tone, center, size } }: { fit: Fit; block: Block }) {
    const [x0, y0, z0] = center.map((value, axis) => value - size[axis] / 2);
    const [x1, y1, z1] = center.map((value, axis) => value + size[axis] / 2);
    const faces: { points: Point[]; shade: number }[] = [
        { points: [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], shade: 0.28 },
        { points: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], shade: 0.12 },
        { points: [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], shade: 0 },
    ];

    return faces.map(({ points, shade }) => (
        <g key={shade}>
            <polygon points={toText(fit, points)} className={TONES[tone]} />
            {shade > 0 && <polygon points={toText(fit, points)} fill="#0f172a" opacity={shade} />}
        </g>
    ));
}

/** Gambar diam: terowongan sudah menyala. Tampil lebih dulu dan dipakai bila 3D tidak bisa dijalankan. */
export function TunnelStill({ fit }: { fit: Fit }) {
    const rings = Array.from({ length: ringCount(fit.isVertical) }, (_, index) => {
        const [x, y, z] = ringPoint(index, fit.isVertical);

        return Array.from({ length: RING_STEPS }, (_, step): Point => {
            const angle = (step / RING_STEPS) * Math.PI * 2;
            const side = Math.cos(angle) * RING_RADIUS;

            return [fit.isVertical ? x + side : x, y + Math.sin(angle) * RING_RADIUS, fit.isVertical ? z : z + side];
        });
    });

    return (
        <svg viewBox={`0 0 ${fit.box.width} ${fit.box.height}`} className="absolute inset-0 size-full">
            {blocks(fit.isVertical).map((block, index) => (
                <BlockFaces key={index} fit={fit} block={block} />
            ))}
            <g fill="none" strokeWidth={Math.max(2, fit.scale * 0.07)} className="stroke-[#6366f1] dark:stroke-[#a78bfa]">
                {rings.map((points, index) => (
                    <polygon key={index} points={toText(fit, points)} />
                ))}
            </g>
        </svg>
    );
}
