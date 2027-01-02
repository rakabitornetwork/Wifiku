/** Bagian kanvas (0..1) tempat kembang api boleh meledak. */
export type BurstArea = { x: [number, number]; y: [number, number] };

export type FireworksOptions = {
    area: BurstArea;
    /** Teks yang sesekali dibentuk percikan, mis. "2027", beserta titik tengah dan lebarnya sebagai bagian kanvas. */
    text?: { value: string; x: number; y: number; width: number };
    dark: boolean;
};

export type Fireworks = { setDark(dark: boolean): void; setRunning(running: boolean): void; resize(): void; dispose(): void };

type Rocket = { x: number; y: number; targetY: number; speed: number; color: string; isText: boolean };
type Spark = { x: number; y: number; vx: number; vy: number; age: number; life: number; color: string; size: number };
type Flash = { x: number; y: number; age: number; radius: number; color: string };
type Letter = { fromX: number; fromY: number; toX: number; toY: number; age: number; color: string; twinkle: number };

const NIGHT_COLORS = ['#fbbf24', '#f472b6', '#60a5fa', '#34d399', '#c084fc', '#fb7185'];
const DAY_COLORS = ['#d97706', '#db2777', '#2563eb', '#059669', '#7c3aed', '#e11d48'];
const MAX_PIXEL_RATIO = 2;
const MAX_DELTA_SECONDS = 0.05;
const GRAVITY = 70;
const DRAG = 1.7;
const TRAIL_SECONDS = 0.13;
const MAX_SPARKS = 600;
const FLASH_SECONDS = 0.35;
/** Di ruang yang lebih sempit dari ini teks tidak terbaca, jadi hanya kembang api biasa. */
const MIN_TEXT_WIDTH = 110;
/** Setiap sekian roket, satu membentuk teks. */
const TEXT_EVERY = 5;
const TEXT_GATHER = 0.7;
const TEXT_HOLD = 2.4;
const TEXT_FADE = 0.9;

const between = (min: number, max: number) => min + Math.random() * (max - min);
const pick = <T>(items: T[]): T => items[Math.floor(Math.random() * items.length)];

/** Kembang api di canvas 2D yang tembus pandang; digambar hanya selama `setRunning(true)`. */
export function createFireworks(canvas: HTMLCanvasElement, options: FireworksOptions): Fireworks | null {
    const context = canvas.getContext('2d');

    if (!context) {
        return null;
    }

    const { area, text } = options;
    let dark = options.dark;
    let width = 0;
    let height = 0;
    let rockets: Rocket[] = [];
    let sparks: Spark[] = [];
    let flashes: Flash[] = [];
    let letters: Letter[] = [];
    let launched = 0;
    let untilLaunch = 0.2;
    let frame = 0;
    let lastTime: number | undefined;

    const colors = () => (dark ? NIGHT_COLORS : DAY_COLORS);

    function resize(): void {
        const ratio = Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO);
        width = canvas.clientWidth;
        height = canvas.clientHeight;
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        context!.setTransform(ratio, 0, 0, ratio, 0, 0);
        letters = [];
    }

    /** Titik-titik yang membentuk teks, diambil dari tulisan di kanvas bayangan. */
    function textPoints(): { x: number; y: number }[] {
        if (!text) {
            return [];
        }

        const textWidth = Math.round(text.width * width);
        const textHeight = Math.round(textWidth * 0.42);
        const sheet = document.createElement('canvas');
        sheet.width = textWidth;
        sheet.height = textHeight;
        const pen = sheet.getContext('2d', { willReadFrequently: true });

        if (!pen) {
            return [];
        }

        pen.font = `800 ${textHeight}px "Plus Jakarta Sans", sans-serif`;
        pen.textAlign = 'center';
        pen.textBaseline = 'middle';
        pen.fillText(text.value, textWidth / 2, textHeight * 0.54, textWidth);

        const { data } = pen.getImageData(0, 0, textWidth, textHeight);
        const step = Math.max(4, Math.round(textWidth / 46));
        const points: { x: number; y: number }[] = [];

        for (let y = Math.floor(step / 2); y < textHeight; y += step) {
            for (let x = Math.floor(step / 2); x < textWidth; x += step) {
                if (data[(y * textWidth + x) * 4 + 3] > 128) {
                    points.push({ x: text.x * width - textWidth / 2 + x, y: text.y * height - textHeight / 2 + y });
                }
            }
        }

        return points;
    }

    function launch(): void {
        const isText = text !== undefined && text.width * width >= MIN_TEXT_WIDTH && letters.length === 0 && launched % TEXT_EVERY === 1;
        const targetY = (isText ? text.y : between(...area.y)) * height;
        launched++;
        rockets.push({
            x: (isText ? text.x : between(...area.x)) * width,
            y: Math.min(height, targetY + Math.max(90, height * 0.5)),
            targetY,
            speed: between(260, 340),
            color: pick(colors()),
            isText,
        });
    }

    function explode({ x, targetY, color, isText }: Rocket): void {
        flashes.push({ x, y: targetY, age: 0, radius: Math.min(70, width * 0.12), color });

        if (isText) {
            letters = textPoints().map((point) => ({ fromX: x, fromY: targetY, toX: point.x, toY: point.y, age: 0, color: pick(colors()), twinkle: Math.random() * Math.PI * 2 }));

            return;
        }

        const count = Math.min(MAX_SPARKS - sparks.length, width < 500 ? 60 : 90);
        const power = Math.min(190, Math.max(95, Math.min(width, height * 1.6) * 0.38)) * between(0.8, 1.15);
        const second = pick(colors());
        const isRing = Math.random() < 0.3;

        for (let index = 0; index < count; index++) {
            const angle = (index / count) * Math.PI * 2 + between(-0.05, 0.05);
            const speed = power * (isRing ? between(0.92, 1) : Math.sqrt(Math.random()) + 0.15);
            sparks.push({ x, y: targetY, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, age: 0, life: between(1.1, 1.9), color: index % 3 === 0 ? second : color, size: between(1.7, 3) });
        }
    }

    function update(seconds: number): void {
        untilLaunch -= seconds;

        if (untilLaunch <= 0) {
            launch();
            untilLaunch = between(0.7, 1.6);
        }

        rockets = rockets.filter((rocket) => {
            rocket.y -= rocket.speed * seconds;

            if (rocket.y > rocket.targetY) {
                return true;
            }
            explode(rocket);

            return false;
        });

        const drag = Math.exp(-DRAG * seconds);
        sparks = sparks.filter((spark) => {
            spark.age += seconds;
            spark.vx *= drag;
            spark.vy = spark.vy * drag + GRAVITY * seconds;
            spark.x += spark.vx * seconds;
            spark.y += spark.vy * seconds;

            return spark.age < spark.life;
        });
        flashes = flashes.filter((flash) => (flash.age += seconds) < FLASH_SECONDS);
        letters = letters.filter((letter) => (letter.age += seconds) < TEXT_GATHER + TEXT_HOLD + TEXT_FADE);
    }

    function draw(): void {
        const pen = context!;
        pen.clearRect(0, 0, width, height);
        pen.globalCompositeOperation = dark ? 'lighter' : 'source-over';
        pen.lineCap = 'round';

        for (const { x, y, age, radius, color } of flashes) {
            const glow = pen.createRadialGradient(x, y, 0, x, y, radius);
            glow.addColorStop(0, color);
            glow.addColorStop(1, `${color}00`);
            pen.globalAlpha = (1 - age / FLASH_SECONDS) * (dark ? 0.55 : 0.3);
            pen.fillStyle = glow;
            pen.fillRect(x - radius, y - radius, radius * 2, radius * 2);
        }

        for (const { x, y, color } of rockets) {
            pen.globalAlpha = 0.85;
            pen.strokeStyle = color;
            pen.lineWidth = 2;
            pen.beginPath();
            pen.moveTo(x, y + 16);
            pen.lineTo(x, y);
            pen.stroke();
        }

        for (const { x, y, vx, vy, age, life, color, size } of sparks) {
            pen.globalAlpha = (1 - age / life) ** 0.5;
            pen.strokeStyle = color;
            pen.lineWidth = size;
            pen.beginPath();
            pen.moveTo(x - vx * TRAIL_SECONDS, y - vy * TRAIL_SECONDS);
            pen.lineTo(x, y);
            pen.stroke();
        }

        for (const { fromX, fromY, toX, toY, age, color, twinkle } of letters) {
            const gather = 1 - (1 - Math.min(1, age / TEXT_GATHER)) ** 3;
            const fade = Math.max(0, (age - TEXT_GATHER - TEXT_HOLD) / TEXT_FADE);
            pen.globalAlpha = (1 - fade) * (0.8 + 0.2 * Math.sin(age * 9 + twinkle));
            pen.fillStyle = color;
            pen.beginPath();
            pen.arc(fromX + (toX - fromX) * gather, fromY + (toY - fromY) * gather + fade * fade * 26, 1.9, 0, Math.PI * 2);
            pen.fill();
        }

        pen.globalAlpha = 1;
    }

    function tick(now: number): void {
        update(lastTime === undefined ? 0 : Math.min(MAX_DELTA_SECONDS, (now - lastTime) / 1000));
        lastTime = now;
        draw();
        frame = requestAnimationFrame(tick);
    }

    function stop(): void {
        cancelAnimationFrame(frame);
        frame = 0;
        lastTime = undefined;
    }

    resize();

    return {
        setDark(next) {
            dark = next;
        },
        setRunning(running) {
            if (!running) {
                stop();
            } else if (frame === 0) {
                frame = requestAnimationFrame(tick);
            }
        },
        resize,
        dispose: stop,
    };
}
