import{n as e}from"./rolldown-runtime-WkwZ5CU-.js";import{t}from"./check-Dq7EFKit.js";import{t as n}from"./copy-9xMrE91v.js";import{t as r}from"./download-BFjLZqAk.js";import{_ as i,n as a,t as o,u as s}from"./jsx-runtime-_Dthpmz7.js";import{t as c}from"./rotate-ccw-DTRRYld5.js";import{t as l}from"./smartphone-FSnFFQR1.js";import{t as u}from"./PageHeader-CkbOIMOD.js";import{n as d}from"./app-Cemk6-h7.js";import{n as f,t as p}from"./Card-CrZgXmRR.js";import{a as m,n as h,r as g}from"./Field-B5GlfaY3.js";var _={name:`monitor`,size:24,node:[[`rect`,{width:`20`,height:`14`,x:`2`,y:`3`,rx:`2`,key:`48i651`}],[`line`,{x1:`8`,x2:`16`,y1:`21`,y2:`21`,key:`1svkeh`}],[`line`,{x1:`12`,x2:`12`,y1:`17`,y2:`21`,key:`vw1qmm`}]]};_.node;var v=s(_),y=e(i(),1),b={aurora:{label:`Aurora`,description:`Gelap, glassmorphism, cahaya ungu-biru`,accent:`#8b5cf6`},midnight:{label:`Midnight Gold`,description:`Hitam elegan dengan aksen emas`,accent:`#d4a853`},clean:{label:`Clean`,description:`Putih bersih bergaya SaaS modern`,accent:`#4f46e5`},neon:{label:`Neon Grid`,description:`Gelap futuristik dengan grid neon`,accent:`#22d3ee`},alert:{label:`Alert`,description:`Merah peringatan yang tegas`,accent:`#f43f5e`}},x=e=>e.replace(/&/g,`&amp;`).replace(/</g,`&lt;`).replace(/>/g,`&gt;`).replace(/"/g,`&quot;`).replace(/'/g,`&#39;`),S=e=>/^#[0-9a-fA-F]{6}$/.test(e)?e:`#8b5cf6`,C=e=>/^https?:\/\//i.test(e)?e:``,w=e=>e.split(/\n+/).map(e=>e.trim()).filter(Boolean).map(e=>`<p>${x(e)}</p>`).join(``),T={aurora:{bg:`#0b0a1f`,surface:`rgba(255,255,255,.06)`,border:`rgba(255,255,255,.14)`,text:`#f5f3ff`,muted:`#b4b0d6`,input:`rgba(255,255,255,.07)`,glow1:`#6d28d9`,glow2:`#0ea5e9`,grid:`transparent`,scheme:`dark`},midnight:{bg:`#0a0a0a`,surface:`rgba(255,255,255,.04)`,border:`rgba(212,168,83,.28)`,text:`#fafaf9`,muted:`#a8a29e`,input:`rgba(255,255,255,.05)`,glow1:`#78561a`,glow2:`#3a2a0c`,grid:`transparent`,scheme:`dark`},clean:{bg:`#f4f6fb`,surface:`#ffffff`,border:`#e3e7f0`,text:`#0f172a`,muted:`#64748b`,input:`#f8fafc`,glow1:`#c7d2fe`,glow2:`#bae6fd`,grid:`transparent`,scheme:`light`},neon:{bg:`#050816`,surface:`rgba(8,15,40,.72)`,border:`rgba(34,211,238,.32)`,text:`#ecfeff`,muted:`#8fb4c4`,input:`rgba(34,211,238,.06)`,glow1:`#0e7490`,glow2:`#a21caf`,grid:`rgba(34,211,238,.09)`,scheme:`dark`},alert:{bg:`#12060a`,surface:`rgba(255,255,255,.05)`,border:`rgba(244,63,94,.32)`,text:`#fff1f2`,muted:`#d4a5ad`,input:`rgba(255,255,255,.06)`,glow1:`#9f1239`,glow2:`#7c2d12`,grid:`transparent`,scheme:`dark`}};function E(e){let t=T[e.theme],n=S(e.accent),r=C(e.payBaseUrl).replace(/\/+$/,``),i=e.whatsapp.replace(/\D+/g,``),a=i?`https://wa.me/${i}${e.whatsappText?`?text=${encodeURIComponent(e.whatsappText)}`:``}`:``,o=x(e.company||`Layanan Internet`),s=x((e.company||`W`).trim().charAt(0).toUpperCase()),c=e.logoDataUrl?`<img class="logo" src="${e.logoDataUrl}" alt="${o}">`:`<div class="logo mono">${s}</div>`;return`<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${x(e.title)} · ${o}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
:root{--bg:${t.bg};--surface:${t.surface};--border:${t.border};--text:${t.text};--muted:${t.muted};--input:${t.input};--accent:${n};--g1:${t.glow1};--g2:${t.glow2};--grid:${t.grid};color-scheme:${t.scheme}}
html,body{min-height:100%}
body{font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;background:var(--bg);color:var(--text);display:flex;align-items:center;justify-content:center;min-height:100vh;min-height:100dvh;padding:24px 16px;position:relative;overflow-x:hidden;-webkit-font-smoothing:antialiased}
body::before,body::after{content:"";position:fixed;border-radius:50%;filter:blur(90px);opacity:${e.theme===`clean`?`.75`:`.55`};pointer-events:none;z-index:0}
body::before{width:46vmax;height:46vmax;background:var(--g1);top:-18vmax;left:-14vmax;animation:drift 18s ease-in-out infinite alternate}
body::after{width:40vmax;height:40vmax;background:var(--g2);bottom:-16vmax;right:-12vmax;animation:drift 22s ease-in-out infinite alternate-reverse}
.grid{position:fixed;inset:0;z-index:0;pointer-events:none;background-image:linear-gradient(var(--grid) 1px,transparent 1px),linear-gradient(90deg,var(--grid) 1px,transparent 1px);background-size:44px 44px;mask-image:radial-gradient(ellipse at center,#000 30%,transparent 75%);-webkit-mask-image:radial-gradient(ellipse at center,#000 30%,transparent 75%)}
@keyframes drift{from{transform:translate3d(0,0,0) scale(1)}to{transform:translate3d(6vmax,4vmax,0) scale(1.15)}}
@keyframes rise{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}
@keyframes pulse{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--accent) 55%,transparent)}100%{box-shadow:0 0 0 10px transparent}}
main{position:relative;z-index:1;width:100%;max-width:460px;background:var(--surface);border:1px solid var(--border);border-radius:28px;padding:36px 30px 28px;backdrop-filter:blur(22px) saturate(140%);-webkit-backdrop-filter:blur(22px) saturate(140%);box-shadow:0 30px 70px -28px rgba(0,0,0,${e.theme===`clean`?`.18`:`.7`}),0 0 0 1px color-mix(in srgb,var(--accent) 8%,transparent) inset;animation:rise .6s cubic-bezier(.2,.8,.2,1) both;text-align:center}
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
<body>
<div class="grid"></div>
<main>
${c}
<div class="brand">${o}</div>
<div class="pill"><i></i>Layanan Diisolir</div>
<h1>${x(e.title)}</h1>
<div class="msg">${w(e.message)}</div>
<form id="f" autocomplete="off">
<label for="id">${x(e.inputLabel)}</label>
<input id="id" name="id" inputmode="text" autocapitalize="characters" spellcheck="false" maxlength="32" placeholder="Contoh: IDP0001" required>
<div class="err" id="err">Masukkan ID Pelanggan yang valid (huruf dan angka).</div>
<button class="btn pay" type="submit"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20"/></svg>${x(e.buttonText)}</button>
</form>
${a?`<div class="sep">atau</div>\n<a class="btn wa" href="${x(a)}" rel="noopener"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.4 8.4 0 0 1-12.4 7.4L3 20l1.2-5.4A8.4 8.4 0 1 1 21 11.5Z"/></svg>Hubungi CS via WhatsApp</a>`:``}
<p class="hint">ID Pelanggan tertera pada invoice atau pesan WhatsApp tagihan Anda.</p>
<footer>&copy; <span id="y"></span> ${o}</footer>
</main>
<script>
(function(){
var base=${JSON.stringify(r)};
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
<\/script>
</body>
</html>
`}var D=o(),O=`isolir-generator:v1`,k=async e=>{try{let t=await(await fetch(e)).blob();return await new Promise((e,n)=>{let r=new FileReader;r.onload=()=>e(String(r.result)),r.onerror=n,r.readAsDataURL(t)})}catch{return null}},A=()=>{try{return JSON.parse(localStorage.getItem(O)??`{}`)}catch{return{}}};function j({defaults:e}){let i=(0,y.useMemo)(()=>({theme:`aurora`,accent:b.aurora.accent,company:e.company,logoDataUrl:null,title:e.title,message:e.message,inputLabel:`ID Pelanggan`,buttonText:`Lihat Tagihan & Bayar`,whatsapp:e.whatsapp,whatsappText:`Halo, layanan internet saya diisolir. Mohon bantuan.`,payBaseUrl:e.payBaseUrl}),[e]),[o,s]=(0,y.useState)(i),[_,x]=(0,y.useState)(`mobile`),[S,C]=(0,y.useState)(!1);(0,y.useEffect)(()=>{let t=A();s(e=>({...e,...t,logoDataUrl:null})),e.logoUrl&&k(e.logoUrl).then(e=>s(t=>({...t,logoDataUrl:e})))},[e.logoUrl]),(0,y.useEffect)(()=>{try{let{logoDataUrl:e,...t}=o;localStorage.setItem(O,JSON.stringify(t))}catch{}},[o]);let w=(e,t)=>s(n=>({...n,[e]:t})),T=(0,y.useMemo)(()=>E(o),[o]),j=e=>s(t=>({...t,theme:e,accent:b[e].accent}));return(0,D.jsxs)(D.Fragment,{children:[(0,D.jsx)(u,{title:`Generator Halaman Isolir`,description:`Rancang halaman isolir premium, unduh sebagai satu file HTML, lalu upload ke ${e.hostDomain}.`,actions:(0,D.jsxs)(D.Fragment,{children:[(0,D.jsxs)(d,{variant:`outline`,onClick:()=>{s(e=>({...i,logoDataUrl:e.logoDataUrl}))},children:[(0,D.jsx)(c,{className:`size-4`}),` Atur ulang`]}),(0,D.jsxs)(d,{variant:`outline`,onClick:async()=>{try{await navigator.clipboard.writeText(T),C(!0),window.setTimeout(()=>C(!1),2e3)}catch{C(!1)}},children:[S?(0,D.jsx)(t,{className:`size-4`}):(0,D.jsx)(n,{className:`size-4`}),` `,S?`Tersalin`:`Salin kode`]}),(0,D.jsxs)(d,{variant:`save`,onClick:()=>{let e=URL.createObjectURL(new Blob([T],{type:`text/html;charset=utf-8`})),t=document.createElement(`a`);t.href=e,t.download=`index.html`,t.click(),URL.revokeObjectURL(e)},children:[(0,D.jsx)(r,{className:`size-4`}),` Unduh index.html`]})]})}),(0,D.jsxs)(`div`,{className:`grid items-start gap-5 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]`,children:[(0,D.jsxs)(`div`,{className:`space-y-5`,children:[(0,D.jsxs)(p,{children:[(0,D.jsx)(f,{title:`Tema`,description:`Pilih gaya dasar halaman`}),(0,D.jsx)(`div`,{className:`grid grid-cols-1 gap-2.5 p-4 sm:grid-cols-2 xl:grid-cols-1`,children:Object.keys(b).map(e=>(0,D.jsxs)(`button`,{type:`button`,onClick:()=>j(e),className:a(`flex items-center gap-3 rounded-xl border p-3 text-left transition hover:border-primary/50`,o.theme===e?`border-primary bg-primary/5 ring-2 ring-primary/20`:`border-input`),children:[(0,D.jsx)(`span`,{className:`size-9 shrink-0 rounded-lg shadow-inner`,style:{background:`linear-gradient(135deg, ${b[e].accent}, #0f172a)`}}),(0,D.jsxs)(`span`,{className:`min-w-0`,children:[(0,D.jsx)(`span`,{className:`block text-sm font-semibold`,children:b[e].label}),(0,D.jsx)(`span`,{className:`block truncate text-xs text-muted-foreground`,children:b[e].description})]})]},e))})]}),(0,D.jsxs)(p,{children:[(0,D.jsx)(f,{title:`Isi halaman`}),(0,D.jsxs)(`div`,{className:`space-y-4 p-4`,children:[(0,D.jsx)(h,{label:`Nama perusahaan`,children:(0,D.jsx)(g,{value:o.company,onChange:e=>w(`company`,e.target.value)})}),(0,D.jsx)(h,{label:`Judul`,children:(0,D.jsx)(g,{value:o.title,onChange:e=>w(`title`,e.target.value)})}),(0,D.jsx)(h,{label:`Pesan`,hint:`Baris baru menjadi paragraf terpisah.`,children:(0,D.jsx)(m,{rows:4,value:o.message,onChange:e=>w(`message`,e.target.value)})}),(0,D.jsxs)(`div`,{className:`grid grid-cols-2 gap-3`,children:[(0,D.jsx)(h,{label:`Label kolom ID`,children:(0,D.jsx)(g,{value:o.inputLabel,onChange:e=>w(`inputLabel`,e.target.value)})}),(0,D.jsx)(h,{label:`Teks tombol bayar`,children:(0,D.jsx)(g,{value:o.buttonText,onChange:e=>w(`buttonText`,e.target.value)})})]}),(0,D.jsx)(h,{label:`Warna aksen`,children:(0,D.jsxs)(`div`,{className:`flex items-center gap-3`,children:[(0,D.jsx)(`input`,{type:`color`,value:o.accent,onChange:e=>w(`accent`,e.target.value),className:`h-10 w-14 cursor-pointer rounded-lg border border-input bg-card p-1`,"aria-label":`Warna aksen`}),(0,D.jsx)(g,{value:o.accent,onChange:e=>w(`accent`,e.target.value),className:`num`,maxLength:7})]})})]})]}),(0,D.jsxs)(p,{children:[(0,D.jsx)(f,{title:`Tujuan & kontak`}),(0,D.jsxs)(`div`,{className:`space-y-4 p-4`,children:[(0,D.jsx)(h,{label:`Alamat halaman tagihan`,hint:`Kode pelanggan ditambahkan di belakang alamat ini, misalnya /IDP0001.`,children:(0,D.jsx)(g,{value:o.payBaseUrl,onChange:e=>w(`payBaseUrl`,e.target.value),className:`num`})}),(0,D.jsx)(h,{label:`WhatsApp CS`,hint:`Format 62812xxxx. Kosongkan untuk menyembunyikan tombol.`,children:(0,D.jsx)(g,{value:o.whatsapp,onChange:e=>w(`whatsapp`,e.target.value),inputMode:`numeric`,className:`num`})}),(0,D.jsx)(h,{label:`Pesan awal WhatsApp`,children:(0,D.jsx)(g,{value:o.whatsappText,onChange:e=>w(`whatsappText`,e.target.value)})})]})]})]}),(0,D.jsxs)(`div`,{className:`space-y-5 xl:sticky xl:top-20`,children:[(0,D.jsxs)(p,{children:[(0,D.jsx)(f,{title:`Preview langsung`,action:(0,D.jsx)(`div`,{className:`flex rounded-lg border p-0.5`,children:[[`mobile`,l,`HP`],[`desktop`,v,`Desktop`]].map(([e,t,n])=>(0,D.jsxs)(`button`,{type:`button`,onClick:()=>x(e),className:a(`flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold`,_===e?`bg-primary text-primary-foreground`:`text-muted-foreground`),children:[(0,D.jsx)(t,{className:`size-3.5`}),` `,n]},e))})}),(0,D.jsx)(`div`,{className:`bg-muted/40 p-4`,children:(0,D.jsx)(`iframe`,{title:`Preview halaman isolir`,srcDoc:T,sandbox:`allow-scripts`,className:a(`mx-auto block rounded-xl border bg-white shadow-lg`,_===`mobile`?`h-[680px] w-[380px] max-w-full`:`h-[640px] w-full`)})})]}),(0,D.jsxs)(p,{children:[(0,D.jsx)(f,{title:`Cara pakai`}),(0,D.jsxs)(`ol`,{className:`list-decimal space-y-1.5 px-9 py-4 text-sm text-muted-foreground`,children:[(0,D.jsxs)(`li`,{children:[`Unduh `,(0,D.jsx)(`span`,{className:`num font-medium text-foreground`,children:`index.html`}),`, lalu upload ke root `,(0,D.jsx)(`span`,{className:`num font-medium text-foreground`,children:e.hostDomain}),`.`]}),(0,D.jsxs)(`li`,{children:[`Arahkan pelanggan terisolir ke subdomain itu dari MikroTik (redirect/dst-nat). Tambahkan `,(0,D.jsx)(`span`,{className:`num font-medium text-foreground`,children:`?id=KODE`}),` bila router dapat mengirim ID.`]}),(0,D.jsxs)(`li`,{children:[`Izinkan akses ke `,(0,D.jsx)(`span`,{className:`num font-medium text-foreground`,children:e.hostDomain}),`, domain aplikasi, dan domain payment gateway di walled-garden / firewall.`]})]})]})]})]})]})}export{j as default};