export type IsolirThemeKey = 'aurora' | 'midnight' | 'clean' | 'neon' | 'alert';

export type IsolirConfig = {
    theme: IsolirThemeKey;
    accent: string;
    company: string;
    logoDataUrl: string | null;
    heroDataUrl: string | null;
    heroShape: 'banner' | 'round';
    bgDataUrl: string | null;
    bgDim: number;
    bgBlur: number;
    title: string;
    message: string;
    inputLabel: string;
    buttonText: string;
    whatsapp: string;
    whatsappText: string;
    payBaseUrl: string;
};

export const isolirThemes: Record<IsolirThemeKey, { label: string; description: string; accent: string }> = {
    aurora: { label: 'Aurora', description: 'Gelap, glassmorphism, cahaya ungu-biru', accent: '#8b5cf6' },
    midnight: { label: 'Midnight Gold', description: 'Hitam elegan dengan aksen emas', accent: '#d4a853' },
    clean: { label: 'Clean', description: 'Putih bersih bergaya SaaS modern', accent: '#4f46e5' },
    neon: { label: 'Neon Grid', description: 'Gelap futuristik dengan grid neon', accent: '#22d3ee' },
    alert: { label: 'Alert', description: 'Merah peringatan yang tegas', accent: '#f43f5e' },
};

const escapeHtml = (value: string): string => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const safeColor = (value: string): string => (/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#8b5cf6');

const safeImage = (value: string | null): string | null => (value && /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(value) ? value : null);

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));

const safeUrl = (value: string): string => (/^https?:\/\//i.test(value) ? value : '');

const paragraphs = (value: string): string =>
    value
        .split(/\n+/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => `<p>${escapeHtml(line)}</p>`)
        .join('');

type Palette = { bg: string; surface: string; border: string; text: string; muted: string; input: string; glow1: string; glow2: string; grid: string; scheme: string };

const palettes: Record<IsolirThemeKey, Palette> = {
    aurora: { bg: '#0b0a1f', surface: 'rgba(255,255,255,.06)', border: 'rgba(255,255,255,.14)', text: '#f5f3ff', muted: '#b4b0d6', input: 'rgba(255,255,255,.07)', glow1: '#6d28d9', glow2: '#0ea5e9', grid: 'transparent', scheme: 'dark' },
    midnight: { bg: '#0a0a0a', surface: 'rgba(255,255,255,.04)', border: 'rgba(212,168,83,.28)', text: '#fafaf9', muted: '#a8a29e', input: 'rgba(255,255,255,.05)', glow1: '#78561a', glow2: '#3a2a0c', grid: 'transparent', scheme: 'dark' },
    clean: { bg: '#f4f6fb', surface: '#ffffff', border: '#e3e7f0', text: '#0f172a', muted: '#64748b', input: '#f8fafc', glow1: '#c7d2fe', glow2: '#bae6fd', grid: 'transparent', scheme: 'light' },
    neon: { bg: '#050816', surface: 'rgba(8,15,40,.72)', border: 'rgba(34,211,238,.32)', text: '#ecfeff', muted: '#8fb4c4', input: 'rgba(34,211,238,.06)', glow1: '#0e7490', glow2: '#a21caf', grid: 'rgba(34,211,238,.09)', scheme: 'dark' },
    alert: { bg: '#12060a', surface: 'rgba(255,255,255,.05)', border: 'rgba(244,63,94,.32)', text: '#fff1f2', muted: '#d4a5ad', input: 'rgba(255,255,255,.06)', glow1: '#9f1239', glow2: '#7c2d12', grid: 'transparent', scheme: 'dark' },
};

/**
 * Merakit satu file HTML mandiri: CSS dan logo tertanam, tanpa font/CDN/skrip luar, sehingga tetap tampil
 * ketika pelanggan terisolir hanya bisa membuka subdomain ini. Pelanggan memasukkan ID, lalu dialihkan ke
 * halaman tagihan di aplikasi utama. Parameter ?id= pada URL mengisi dan mengalihkan otomatis.
 *
 * `scriptNonce` hanya untuk pratinjau di dalam aplikasi; file yang diunduh tidak memerlukannya.
 */
export function buildIsolirHtml(config: IsolirConfig, scriptNonce = ''): string {
    const p = palettes[config.theme];
    const accent = safeColor(config.accent);
    const payBase = safeUrl(config.payBaseUrl).replace(/\/+$/, '');
    const whatsapp = config.whatsapp.replace(/\D+/g, '');
    const waLink = whatsapp ? `https://wa.me/${whatsapp}${config.whatsappText ? `?text=${encodeURIComponent(config.whatsappText)}` : ''}` : '';
    const company = escapeHtml(config.company || 'Layanan Internet');
    const initial = escapeHtml((config.company || 'W').trim().charAt(0).toUpperCase());
    const hero = safeImage(config.heroDataUrl);
    const bg = safeImage(config.bgDataUrl);
    const dim = clamp(config.bgDim, 0, 90) / 100;
    const blur = clamp(config.bgBlur, 0, 24);
    const dimBase = p.scheme === 'light' ? '255,255,255' : '0,0,0';
    const logoMarkup = config.logoDataUrl ? `<img class="logo" src="${config.logoDataUrl}" alt="${company}">` : `<div class="logo mono">${initial}</div>`;
    const logo = hero ? (config.heroShape === 'banner' ? `<div class="hero"><img src="${hero}" alt=""></div>${logoMarkup.replace('class="logo"', 'class="logo over"')}` : `<img class="logo round" src="${hero}" alt="${company}">`) : logoMarkup;

    return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(config.title)} · ${company}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
:root{--bg:${p.bg};--surface:${p.surface};--border:${p.border};--text:${p.text};--muted:${p.muted};--input:${p.input};--accent:${accent};--g1:${p.glow1};--g2:${p.glow2};--grid:${p.grid};color-scheme:${p.scheme}}
html,body{min-height:100%}
body{font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;background:var(--bg);color:var(--text);display:flex;align-items:center;justify-content:center;min-height:100vh;min-height:100dvh;padding:24px 16px;position:relative;overflow-x:hidden;-webkit-font-smoothing:antialiased}
body::before,body::after{content:"";position:fixed;border-radius:50%;filter:blur(90px);opacity:${config.theme === 'clean' ? '.75' : '.55'};pointer-events:none;z-index:0}
body::before{width:46vmax;height:46vmax;background:var(--g1);top:-18vmax;left:-14vmax;animation:drift 18s ease-in-out infinite alternate}
body::after{width:40vmax;height:40vmax;background:var(--g2);bottom:-16vmax;right:-12vmax;animation:drift 22s ease-in-out infinite alternate-reverse}
.hasbg::before,.hasbg::after{display:none}
.bgimg{position:fixed;inset:-${blur * 2}px;z-index:0;pointer-events:none;background:url(${bg ?? ''}) center/cover no-repeat;filter:blur(${blur}px)}
.bgdim{position:fixed;inset:0;z-index:0;pointer-events:none;background:rgba(${dimBase},${dim})}
.hero{margin:-36px -30px 0;height:176px;border-radius:28px 28px 0 0;overflow:hidden;position:relative}
.hero img{width:100%;height:100%;object-fit:cover;display:block}
.hero::after{content:"";position:absolute;inset:auto 0 0 0;height:70%;background:linear-gradient(to top,${p.scheme === 'light' ? '#fff' : 'rgba(10,10,20,.92)'},transparent)}
.logo.over{margin:-34px auto 16px;position:relative;z-index:1;background:var(--bg);box-shadow:0 8px 22px -8px rgba(0,0,0,.5)}
.logo.round{width:112px;height:112px;border-radius:50%;padding:0;object-fit:cover;border:2px solid color-mix(in srgb,var(--accent) 55%,transparent);box-shadow:0 0 0 6px color-mix(in srgb,var(--accent) 14%,transparent)}
.grid{position:fixed;inset:0;z-index:0;pointer-events:none;background-image:linear-gradient(var(--grid) 1px,transparent 1px),linear-gradient(90deg,var(--grid) 1px,transparent 1px);background-size:44px 44px;mask-image:radial-gradient(ellipse at center,#000 30%,transparent 75%);-webkit-mask-image:radial-gradient(ellipse at center,#000 30%,transparent 75%)}
@keyframes drift{from{transform:translate3d(0,0,0) scale(1)}to{transform:translate3d(6vmax,4vmax,0) scale(1.15)}}
@keyframes rise{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}
@keyframes pulse{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--accent) 55%,transparent)}100%{box-shadow:0 0 0 10px transparent}}
main{position:relative;z-index:1;width:100%;max-width:460px;background:var(--surface);border:1px solid var(--border);border-radius:28px;padding:36px 30px 28px;backdrop-filter:blur(22px) saturate(140%);-webkit-backdrop-filter:blur(22px) saturate(140%);box-shadow:0 30px 70px -28px rgba(0,0,0,${config.theme === 'clean' ? '.18' : '.7'}),0 0 0 1px color-mix(in srgb,var(--accent) 8%,transparent) inset;animation:rise .6s cubic-bezier(.2,.8,.2,1) both;text-align:center}
main::before{content:"";position:absolute;left:12%;right:12%;top:0;height:2px;border-radius:2px;background:linear-gradient(90deg,transparent,var(--accent),transparent)}
.logo{width:68px;height:68px;border-radius:20px;object-fit:contain;margin:0 auto 20px;display:block;background:color-mix(in srgb,var(--accent) 12%,transparent);border:1px solid var(--border);padding:6px}
.mono{display:flex;align-items:center;justify-content:center;font-size:28px;font-weight:700;color:var(--accent)}
.brand{font-size:13px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}
.pill{display:inline-flex;align-items:center;gap:8px;margin:18px 0 14px;padding:6px 14px;border-radius:999px;font-size:12.5px;font-weight:600;color:var(--accent);background:color-mix(in srgb,var(--accent) 14%,transparent);border:1px solid color-mix(in srgb,var(--accent) 35%,transparent)}
.pill i{width:8px;height:8px;border-radius:50%;background:var(--accent);animation:pulse 1.8s ease-out infinite}
h1{font-size:clamp(22px,5.4vw,27px);line-height:1.25;font-weight:700;letter-spacing:-.02em}
.msg{margin-top:12px;color:var(--muted);font-size:14.5px;line-height:1.65}
.msg p+p{margin-top:8px}
form{margin-top:26px;text-align:left}
label{display:block;font-size:12.5px;font-weight:600;color:var(--muted);margin-bottom:8px}
input{width:100%;height:50px;border-radius:14px;border:1px solid var(--border);background:var(--input);color:var(--text);font:inherit;font-size:16px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;padding:0 16px;outline:none;transition:border-color .2s,box-shadow .2s}
input::placeholder{color:var(--muted);opacity:.55;font-weight:500;letter-spacing:.04em}
input:focus{border-color:var(--accent);box-shadow:0 0 0 4px color-mix(in srgb,var(--accent) 22%,transparent)}
.err{display:none;margin-top:8px;font-size:12.5px;color:#fb7185}
.err.on{display:block}
.btn{display:flex;align-items:center;justify-content:center;gap:9px;width:100%;height:50px;margin-top:14px;border:0;border-radius:14px;font:inherit;font-size:15px;font-weight:700;cursor:pointer;text-decoration:none;transition:transform .15s,filter .2s,box-shadow .2s}
.btn:active{transform:scale(.985)}
.pay{color:#fff;background:linear-gradient(135deg,var(--accent),color-mix(in srgb,var(--accent) 55%,#000));box-shadow:0 12px 26px -10px var(--accent),inset 0 1px 0 rgba(255,255,255,.28)}
.pay:hover{filter:brightness(1.1)}
.wa{color:var(--text);background:transparent;border:1px solid var(--border)}
.wa:hover{border-color:#25d366;color:#25d366}
.sep{display:flex;align-items:center;gap:12px;margin:18px 0 4px;font-size:12px;color:var(--muted)}
.sep::before,.sep::after{content:"";flex:1;height:1px;background:var(--border)}
.hint{margin-top:22px;font-size:12px;line-height:1.6;color:var(--muted);opacity:.85}
footer{margin-top:22px;padding-top:18px;border-top:1px solid var(--border);font-size:11.5px;color:var(--muted)}
svg{width:18px;height:18px;flex:none}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}
</style>
</head>
<body${bg ? ' class="hasbg"' : ''}>
${bg ? '<div class="bgimg"></div><div class="bgdim"></div>' : ''}
<div class="grid"></div>
<main>
${logo}
<div class="brand">${company}</div>
<div class="pill"><i></i>Layanan Diisolir</div>
<h1>${escapeHtml(config.title)}</h1>
<div class="msg">${paragraphs(config.message)}</div>
<form id="f" autocomplete="off">
<label for="id">${escapeHtml(config.inputLabel)}</label>
<input id="id" name="id" inputmode="text" autocapitalize="characters" spellcheck="false" maxlength="32" placeholder="Contoh: IDP0001" required>
<div class="err" id="err">Masukkan ID Pelanggan yang valid (huruf dan angka).</div>
<button class="btn pay" type="submit"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20"/></svg>${escapeHtml(config.buttonText)}</button>
</form>
${waLink ? `<div class="sep">atau</div>\n<a class="btn wa" href="${escapeHtml(waLink)}" rel="noopener"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 20l1.2-5.4A8.4 8.4 0 1 1 21 11.5Z"/></svg>Hubungi CS via WhatsApp</a>` : ''}
<p class="hint">ID Pelanggan tertera pada invoice atau pesan WhatsApp tagihan Anda.</p>
<footer>&copy; <span id="y"></span> ${company}</footer>
</main>
<script${scriptNonce ? ` nonce="${escapeHtml(scriptNonce)}"` : ''}>
(function(){
var base=${JSON.stringify(payBase)};
var f=document.getElementById('f'),i=document.getElementById('id'),e=document.getElementById('err');
document.getElementById('y').textContent=new Date().getFullYear();
function go(raw){
var code=String(raw||'').replace(/[^A-Za-z0-9_-]/g,'').toUpperCase();
if(!code||!base){e.classList.add('on');return;}
e.classList.remove('on');
location.href=base+'/'+encodeURIComponent(code);
}
f.addEventListener('submit',function(ev){ev.preventDefault();go(i.value);});
var q=new URLSearchParams(location.search).get('id')||new URLSearchParams(location.search).get('kode');
if(q){i.value=q.toUpperCase();go(q);}
})();
</script>
</body>
</html>
`;
}
