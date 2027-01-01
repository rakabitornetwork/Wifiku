import { type ChartLayout, REST_TILT, RISE } from './layout';

/** Batang 3D versi gambar diam: tampil lebih dulu, dan dipakai terus bila perangkat tidak menjalankan WebGL. */
export function BarsStill({ layout: { bars, barWidth, depth, floor } }: { layout: ChartLayout }) {
    const dx = depth * REST_TILT;
    const dy = depth * RISE;

    return bars.map(({ id, month, x, parts, height, lidColor }) => {
        const right = x + barWidth;
        const top = floor - height;

        return (
            <g key={id} className="animate-bar-grow" style={{ animationDelay: `${month * 90}ms` }}>
                {parts.map(({ key, color, y, height: partHeight }) => {
                    const low = floor - y;
                    const high = low - partHeight;
                    const side = `${right},${low} ${right + dx},${low - dy} ${right + dx},${high - dy} ${right},${high}`;

                    return (
                        <g key={key} fill={color}>
                            <rect x={x} y={high} width={barWidth} height={partHeight} />
                            <polygon points={side} />
                            <polygon points={side} fill="#000" opacity={0.28} />
                        </g>
                    );
                })}
                {[
                    { fill: lidColor, opacity: 1 },
                    { fill: '#fff', opacity: 0.35 },
                ].map((face) => (
                    <polygon key={face.fill} points={`${x},${top} ${right},${top} ${right + dx},${top - dy} ${x + dx},${top - dy}`} {...face} />
                ))}
            </g>
        );
    });
}
