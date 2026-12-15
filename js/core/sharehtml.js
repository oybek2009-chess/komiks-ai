// "HTML fayl sifatida ulashish": one self-contained .html file with the rendered pages as
// embedded data URLs, the title and a tiny reader (swipe/arrows, webtoon toggle). Its CSP
// forbids every external request, so it opens offline in any browser. Pure.

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const IMAGE_DATA = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

const CSS = `*{box-sizing:border-box}html,body{margin:0;background:#111;color:#eee;font:16px/1.4 system-ui,sans-serif}
header{position:sticky;top:0;z-index:2;display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:8px 12px;background:#111e}
h1{flex:1 1 12em;margin:0;font-size:18px;overflow-wrap:anywhere}
button{min-width:44px;min-height:44px;padding:0 12px;border:1px solid #555;border-radius:8px;background:#222;color:#eee;font:inherit;cursor:pointer}
button:focus-visible{outline:3px solid #d4ff1e;outline-offset:2px}
#count{min-width:4.5em;text-align:center;font-variant-numeric:tabular-nums}
main{display:flex;justify-content:center;align-items:flex-start;padding:8px;touch-action:pan-y pinch-zoom}
img{display:block;max-width:100%;height:auto;margin:0 auto}
body.page img{max-height:calc(100vh - 76px);width:auto}
body.page img:not(.on){display:none}
body.scroll main{flex-direction:column;gap:8px}
body.scroll .nav{display:none}`;

const JS = `(function(){var b=document.body,im=[].slice.call(document.querySelectorAll('main img')),i=0,
c=document.getElementById('count'),m=document.getElementById('mode');
function show(n){i=Math.max(0,Math.min(im.length-1,n));im.forEach(function(e,k){e.classList.toggle('on',k===i)});
c.textContent=(i+1)+' / '+im.length;}
document.getElementById('prev').onclick=function(){show(i-1)};
document.getElementById('next').onclick=function(){show(i+1)};
m.onclick=function(){var s=b.classList.toggle('scroll');b.classList.toggle('page',!s);
m.textContent=s?'Varaqlash':'Pastga aylantirish';if(!s){show(i);scrollTo(0,0)}else im[i].scrollIntoView()};
addEventListener('keydown',function(e){if(b.classList.contains('scroll'))return;
if(e.key==='ArrowRight'||e.key==='PageDown')show(i+1);else if(e.key==='ArrowLeft'||e.key==='PageUp')show(i-1);});
var x=null,y=0;var mn=document.querySelector('main');
mn.addEventListener('pointerdown',function(e){x=e.clientX;y=e.clientY});
mn.addEventListener('pointerup',function(e){if(x===null||b.classList.contains('scroll'))return;
var dx=e.clientX-x,dy=e.clientY-y;x=null;if(Math.abs(dx)>50&&Math.abs(dx)>Math.abs(dy)*1.2)show(dx<0?i+1:i-1)});
show(0);})();`;

// pages: data URLs of the rendered page images (anything else is left out).
export function buildShareHtml({ title, pages = [], lang = 'uz' } = {}) {
  const name = escapeHtml(String(title ?? '').trim() || 'Komiks');
  const code = /^[a-z]{2,3}$/.test(String(lang)) ? lang : 'uz';
  const imgs = pages.filter((p) => IMAGE_DATA.test(String(p)))
    .map((src, k) => `<img src="${src}" alt="${k + 1}-sahifa">`).join('\n');
  return `<!DOCTYPE html>
<html lang="${code}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>${name}</title>
<style>${CSS}</style>
</head>
<body class="page">
<header><h1>${name}</h1>
<button type="button" class="nav" id="prev" aria-label="Oldingi sahifa">&larr;</button>
<span class="nav" id="count" aria-live="polite"></span>
<button type="button" class="nav" id="next" aria-label="Keyingi sahifa">&rarr;</button>
<button type="button" id="mode">Pastga aylantirish</button></header>
<main>
${imgs}
</main>
<script>${JS}</script>
</body>
</html>
`;
}
