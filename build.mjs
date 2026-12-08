#!/usr/bin/env node
// Builds the public site in docs/ from src/index.html.  Run:  node build.mjs
// src/index.html stays the single source: its data (P, FEAST, ...) drives the
// home page and the generated pages for each parish, borough and jurisdiction.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(ROOT, 'src', 'index.html');
const OUT = path.join(ROOT, 'docs');
const SLUGS = path.join(ROOT, 'slugs.json');
const MANIFEST = path.join(OUT, '.generated.json');
const SITE = 'https://orthodoxnyc.org';
const DOMAIN = 'orthodoxnyc.org';

const nyToday = () => {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const g = k => f.find(x => x.type === k).value;
  return `${g('year')}-${g('month')}-${g('day')}`;
};
const TODAY = process.env.BUILD_DATE || nyToday();

// ---------- read the source page and its data ----------
const src = fs.readFileSync(SRC, 'utf8');
const a = src.indexOf('const CV='), b = src.indexOf('const PARK=');
if (a < 0 || b < 0) throw new Error('Could not find the data block in src/index.html');
const D = vm.runInNewContext(src.slice(a, b) + '\n;({P,FEAST,JS,JF,BOROS,LANGS,DAYS,MON,LL})', {});
const { P, JS, JF, BOROS, DAYS, MON, LL } = D;
if (!Array.isArray(P) || !P.length) throw new Error('No parishes found');
for (const p of P) {
  for (const k of ['id', 'n', 'j', 'b']) if (!p[k]) throw new Error(`Parish ${p.id || p.n} is missing ${k}`);
  if (!BOROS.includes(p.b)) throw new Error(`Parish ${p.id} has unknown borough ${p.b}`);
  if (!JF[p.j]) throw new Error(`Parish ${p.id} has unknown jurisdiction ${p.j}`);
}
const CSS_SRC = [...src.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m => m[1].trim()).join('\n');
const CROSS = (src.match(/<div class="brand">(<svg[\s\S]*?<\/svg>)/) || [])[1];
const TAGLINE = (src.match(/<header class="mast">[\s\S]*?<p>([\s\S]*?)<\/p>/) || [])[1];
const FOOT_TEXT = (src.match(/<footer class="wrap foot"><p>([\s\S]*?)<\/p><\/footer>/) || [])[1];
const TABBAR = (src.match(/<nav class="tabbar"[\s\S]*?<\/nav>/) || [])[0];
const SEARCH_JS = src.slice(src.indexOf('/*SEARCH*/'), src.indexOf('/*END SEARCH*/') + '/*END SEARCH*/'.length);
const PTOKS_JS = (src.match(/const ptoks=.*;/) || [])[0];
if (!SEARCH_JS.startsWith('/*SEARCH*/') || !PTOKS_JS) throw new Error('Could not find the search code in src/index.html');
if (!CROSS || !TAGLINE || !FOOT_TEXT || !TABBAR) throw new Error('Could not find the masthead, tab bar or footer in src/index.html');

const SEARCH = vm.runInNewContext(SEARCH_JS + '\n' + PTOKS_JS + '\n;({ptoks})', { JS, JF });
// ---------- helpers (same rules as the page script) ----------
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toUTC = d => { const [y, m, dd] = d.split('-').map(Number); return Date.UTC(y, m - 1, dd); };
const dow = d => new Date(toUTC(d)).getUTCDay();
const dateLabel = d => `${DAYS[dow(d)]}, ${MON[+d.slice(5, 7) - 1]} ${+d.slice(8, 10)}`;
const mins = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const tstr = t => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
const andList = x => x.length < 2 ? x.join('') : x.slice(0, -1).join(', ') + ' and ' + x[x.length - 1];
const boroLabel = b => b === 'Bronx' ? 'The Bronx' : b;
const boroIn = b => b === 'Bronx' ? 'the Bronx' : b;
const boroSlug = b => b.toLowerCase().replace(/\s+/g, '-');
const where = p => p.h && p.h !== p.b ? `${p.h}, ${boroLabel(p.b)}` : boroLabel(p.b);
const mapUrl = p => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.n + ', ' + p.a);
const dirUrl = p => 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(p.n + ', ' + p.a);
const ext = (u, t) => `<a href="${esc(u)}" target="_blank" rel="noopener">${t}</a>`;
const tel = ph => '+1' + ph.replace(/\D/g, '');
const dayWord = (d, wk) => {
  if (Array.isArray(d)) {
    if (d.length === 7) return 'Daily';
    if (d.join() === '1,2,3,4,5') return 'Weekdays';
    return d.map(x => DAYS[x] + 's').join(', ');
  }
  return wk ? andList(wk.map(n => ['', '1st', '2nd', '3rd', '4th', '5th'][n])) + ' ' + DAYS[d] + ' of the month' : DAYS[d] + 's';
};
const dkey = d => Array.isArray(d) ? Math.min(...d) + .5 : d;
const usualSorted = p => (p.u || []).slice().sort((x, y) => dkey(x[0]) - dkey(y[0]) || mins(x[1]) - mins(y[1]));
const usualList = p => usualSorted(p).map(u => `<li><span class="tm">${esc(dayWord(u[0], u[5]))} ${tstr(u[1])}</span> ${esc(u[3])}${u[4] ? `<span class="pre">${esc(u[4])}</span>` : ''}</li>`).join('');
const hasTimes = p => !!((p.u && p.u.length) || (p.dt && Object.keys(p.dt).length));
const langText = p => p.ln || (p.l && p.l.length ? 'Services in ' + andList(p.l) : '');
const miles = (x, y) => {
  const r = v => v * Math.PI / 180, R = 3958.8;
  const h = Math.sin(r(y[0] - x[0]) / 2) ** 2 + Math.cos(r(x[0])) * Math.cos(r(y[0])) * Math.sin(r(y[1] - x[1]) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};
const parseAddr = a => {
  const m = /^(.+?),\s*([^,]+),\s*NY\s+(\d{5})$/.exec(a || '');
  return m ? { streetAddress: m[1], addressLocality: m[2], addressRegion: 'NY', postalCode: m[3], addressCountry: 'US' } : null;
};
const sundayLine = p => {
  const u = usualSorted(p);
  const sun = u.find(x => (Array.isArray(x[0]) ? x[0].includes(0) : x[0] === 0) && x[2] === 'lit');
  if (sun) return `${sun[3]} on Sundays at ${tstr(sun[1])}`;
  if (u.length) return `${u[0][3]}, ${dayWord(u[0][0], u[0][5])} at ${tstr(u[0][1])}`;
  return '';
};

// ---------- stable page addresses ----------
const slugify = s => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/['’]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
let slugs = {};
try { slugs = JSON.parse(fs.readFileSync(SLUGS, 'utf8')); } catch { /* first run */ }
{
  const used = new Set(Object.values(slugs));
  const nameCount = {};
  P.forEach(p => { const s = slugify(p.n); nameCount[s] = (nameCount[s] || 0) + 1; });
  let changed = false;
  for (const p of P) {
    if (slugs[p.id]) continue;
    let s = slugify(p.n);
    if (nameCount[s] > 1 || used.has(s)) s = slugify(p.n + ' ' + (p.h || p.b));
    const base = s; let i = 2;
    while (used.has(s)) s = `${base}-${i++}`;
    slugs[p.id] = s; used.add(s); changed = true;
  }
  if (changed) fs.writeFileSync(SLUGS, JSON.stringify(slugs, null, 1) + '\n');
}
const purl = p => `/parishes/${slugs[p.id]}/`;

// ---------- jurisdiction groups ----------
const by = f => P.filter(f).sort((x, y) => x.n.localeCompare(y.n));
const GROUPS = [
  { slug: 'greek-orthodox', label: 'Greek Orthodox', h1: 'Greek Orthodox churches in New York City', test: p => p.j === 'goa' || p.j === 'ep',
    lede: ps => { const ep = ps.filter(p => p.j === 'ep'); return `${ps.length - ep.length} parishes of the Greek Orthodox Archdiocese of America${ep.length ? `, along with ${andList(ep.map(p => p.n))} of the Ecumenical Patriarchate` : ''}.`; } },
  { slug: 'russian-orthodox', label: 'Russian Orthodox', h1: 'Russian Orthodox churches in New York City', test: p => p.j === 'rocor' || p.j === 'mp',
    lede: ps => { const r = ps.filter(p => p.j === 'rocor').length, m = ps.length - r, old = ps.every(p => p.cal === 'old');
      return `${ps.length} parishes of the Russian Orthodox Church: ${r} of the Russian Orthodox Church Outside Russia (ROCOR) and ${m} of the Moscow Patriarchate.${old ? ' All of them keep the old calendar, so Christmas falls on January 7.' : ''} Several <a href="/oca/">OCA parishes</a> also serve in Church Slavonic.`; } },
  { slug: 'oca', label: 'Orthodox Church in America', h1: 'Orthodox Church in America parishes in New York City', test: p => p.j === 'oca',
    lede: ps => { const subs = [...new Set(ps.map(p => p.sub).filter(Boolean))]; return `${ps.length} parishes of the Orthodox Church in America (OCA)${subs.length ? `, including those of its ${andList(subs)}` : ''}.`; } },
  { slug: 'ukrainian-orthodox', label: 'Ukrainian Orthodox', h1: 'Ukrainian Orthodox churches in New York City', test: p => p.j === 'uoc',
    lede: ps => `${ps.length} parishes of the Ukrainian Orthodox Church of the USA.` },
  { slug: 'romanian-orthodox', label: 'Romanian Orthodox', h1: 'Romanian Orthodox churches in New York City', test: p => p.j === 'rom' || p.sub === 'Romanian Episcopate',
    lede: ps => { const r = ps.filter(p => p.j === 'rom').length; return `${ps.length} Romanian parishes: ${r} of the Romanian Orthodox Archdiocese and ${ps.length - r} of the Romanian Episcopate of the Orthodox Church in America.`; } },
  { slug: 'serbian-orthodox', label: 'Serbian Orthodox', h1: 'Serbian Orthodox churches in New York City', test: p => p.j === 'ser',
    lede: ps => `${ps.length} parishes of the Serbian Orthodox Church.` },
  { slug: 'antiochian-orthodox', label: 'Antiochian Orthodox', h1: 'Antiochian Orthodox churches in New York City', test: p => p.j === 'ant',
    lede: ps => `${ps.length} parishes of the Antiochian Orthodox Archdiocese.` },
  { slug: 'carpatho-russian', label: 'Carpatho-Russian', h1: 'Carpatho-Russian Orthodox churches in New York City', test: p => p.j === 'acrod',
    lede: ps => `${ps.length} parishes of the Carpatho-Russian Orthodox Diocese.` },
  { slug: 'bulgarian-orthodox', label: 'Bulgarian Orthodox', h1: 'Bulgarian Orthodox churches in New York City', test: p => p.j === 'bul',
    lede: ps => `${ps.length} parishes of the Bulgarian Orthodox Diocese.` },
  { slug: 'georgian-orthodox', label: 'Georgian Orthodox', h1: 'Georgian Orthodox churches in New York City', test: p => /georgian/i.test(p.sub || '') || p.l?.includes('Georgian'),
    lede: ps => `${ps.length} Georgian parishes.` },
  { slug: 'albanian-orthodox', label: 'Albanian Orthodox', h1: 'Albanian Orthodox churches in New York City', test: p => /albanian/i.test(p.sub || ''),
    lede: ps => `${ps.length} parishes of the Albanian Archdiocese of the Orthodox Church in America.` },
].map(g => ({ ...g, ps: by(g.test) })).filter(g => g.ps.length);
// a group with one parish links straight to that parish's page
const groupHref = g => g.ps.length > 1 ? `/${g.slug}/` : purl(g.ps[0]);

// ---------- shared page pieces ----------
const CSS_EXTRA = `
[hidden]{display:none!important}
.mast a.brand{color:#fff;text-decoration:none}
.crumbs{display:flex;flex-wrap:wrap;gap:4px 10px;margin:24px 0 0;font-size:14px;color:var(--mut)}
.crumbs a{color:var(--mut)}
.page h1{margin:14px 0 8px;font:700 clamp(36px,5.4vw,52px)/1.04 "Cormorant Garamond",Georgia,serif}
.page>h1:first-child{margin-top:30px}
.lede{margin:0 0 6px;max-width:70ch;color:var(--mut);font-size:17px}
.page h2{margin:36px 0 10px;font:700 clamp(27px,3.4vw,32px)/1.12 "Cormorant Garamond",Georgia,serif}
.page .meta.big{font-size:15px;margin-top:0}
.pgrid{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:0 56px;align-items:start}
.facts{margin-top:36px;padding:20px 22px;background:var(--soft);border-radius:16px}
.facts dl{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:10px 18px;margin:0}
.facts dt{color:var(--mut);font-size:14px;line-height:1.6}
.facts dd{margin:0}
.facts .lk{margin-top:16px;padding-top:14px;border-top:1px solid var(--line)}
.page .us li{padding:3px 0}
.dated{list-style:none;margin:0;padding:0}
.dated>li{padding:12px 0;border-top:1px solid var(--line)}
.dated>li:first-child{border-top:0;padding-top:2px}
.dated .dd{display:block;font-weight:600;margin-bottom:2px}
.dated .dd .today{margin-left:8px}
.dated ul{list-style:none;margin:0;padding:0}
.dated b{display:inline-block;min-width:5.4em;font-weight:600}
.near{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:16px 28px}
.near a{color:var(--ink);font-weight:600;text-decoration:none;border-bottom:1px solid var(--line)}
.near a:hover{border-color:var(--red)}
.near span{display:block;font-size:14px;color:var(--mut);margin-top:2px}
.back{margin:36px 0 0}
.pg>h2{margin:34px 0 2px;font:700 34px/1.1 "Cormorant Garamond",Georgia,serif}
.pg>h2 small{font:500 14px "Libre Franklin",system-ui,sans-serif;color:var(--mut);margin-left:10px;letter-spacing:0}
.pg>h2+.pc{border-top:0}
.pc h3{margin:0;font:700 22px/1.2 "Cormorant Garamond",Georgia,serif}
.pc h3 a{color:var(--ink);text-decoration:none;border-bottom:1px solid var(--line)}
.pc h3 a:hover{border-color:var(--red)}
.page .ptools input{flex-basis:100%}
@media(max-width:760px){.pgrid{grid-template-columns:minmax(0,1fr)}.facts{margin-top:28px}}`;
const CSS_FOOT = `
.fnav{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:18px 32px;margin:0 0 24px}
.fnav h2{margin:0 0 8px;font:700 13px/1.4 Cinzel,Georgia,serif;letter-spacing:.08em;color:var(--ink)}
.fnav ul{list-style:none;margin:0;padding:0}
.fnav li{padding:2px 0}
.fnav a{color:var(--mut);text-decoration:none}
.fnav a:hover{color:var(--red);text-decoration:underline}
.foot .credit{margin-top:10px;font-size:13px}`;
const PHOTO_CREDIT = 'Banner: Sts. George and Demetrios Greek Orthodox Church, East Harlem. Photo by Yannis Malevitis.';
const CSS_ALL = CSS_SRC + '\n' + CSS_EXTRA + CSS_FOOT + '\n';
const CSS_V = crypto.createHash('sha1').update(CSS_ALL).digest('hex').slice(0, 8);

const FONTS = '<link rel="preconnect" href="https://fonts.googleapis.com">\n<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700&family=Cormorant+Garamond:wght@600;700&family=Libre+Franklin:wght@400;500;600;700&display=swap">';
const ld = o => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const headTags = ({ url, title, desc, ogTitle, jsonld }) => `<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Orthodox NYC">
<meta property="og:title" content="${esc(ogTitle || title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Orthodox NYC: service times at every Orthodox church in the five boroughs">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#7a1520" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#3f0d13" media="(prefers-color-scheme: dark)">
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">${jsonld ? '\n' + ld(jsonld) : ''}`;

const tabbarFor = current => TABBAR
  .replace(/aria-current="(page|false)"/g, 'aria-current="false"')
  .replace(/href="#services"/g, 'href="/"')
  .replace('href="#map"', 'href="/#map"')
  .replace('href="#parishes" id="tab-p" aria-current="false"', `href="/parishes/" id="tab-p" aria-current="${current === 'parishes' ? 'page' : 'false'}"`);
const STUCK_SCRIPT = "(()=>{const t=document.getElementById('tabbar'),m=document.querySelector('.mast');if(t&&m&&'IntersectionObserver'in window)new IntersectionObserver(e=>t.classList.toggle('stuck',!e[0].isIntersecting),{rootMargin:'-1px 0px 0px 0px'}).observe(m)})();";
const masthead = current => `<header class="mast sub"><div class="wrap">
<a class="brand" href="/">${CROSS}<span class="bn">Orthodox NYC</span></a>
<p>${TAGLINE}</p>
</div></header>
${tabbarFor(current)}`;

const footer = () => `<footer class="wrap foot">
<nav class="fnav" aria-label="Browse parishes">
<div><h2>Boroughs</h2><ul>${BOROS.map(b => `<li><a href="/${boroSlug(b)}/">${esc(boroLabel(b))}</a></li>`).join('')}</ul></div>
<div><h2>Jurisdictions</h2><ul>${GROUPS.map(g => `<li><a href="${groupHref(g)}">${esc(g.label)}</a></li>`).join('')}</ul></div>
<div><h2>Orthodox NYC</h2><ul><li><a href="/">Services by day</a></li><li><a href="/#map">Map</a></li><li><a href="/parishes/">All ${P.length} parishes</a></li></ul></div>
</nav>
<p>${FOOT_TEXT}</p>
<p class="credit">${PHOTO_CREDIT}</p>
</footer>`;

const page = ({ path: pth, title, desc, ogTitle, jsonld, current, body, script }) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${headTags({ url: SITE + pth, title, desc, ogTitle, jsonld })}
${FONTS}
<link rel="stylesheet" href="/assets/site.css?v=${CSS_V}">
</head>
<body>
${masthead(current)}
<main class="wrap page">
${body}
</main>
${footer()}
<script>${STUCK_SCRIPT}${script || ''}</script>
</body>
</html>
`;

// list card, as in the app's parish directory, linking to the parish's own page
const card = p => {
  const langs = langText(p);
  const search = SEARCH.ptoks({ ...p }).join(' ');
  return `<article class="pc" data-b="${esc(p.b)}" data-s="${esc(search)}"><div><h3><a href="${purl(p)}">${esc(p.n)}</a></h3>` +
    `<div class="meta"><span>${esc(JF[p.j])}${p.sub ? ', ' + esc(p.sub) : ''}</span>${p.cal === 'old' ? '<span class="oc">Old calendar</span>' : ''}</div>` +
    `<div class="meta"><span>${esc(p.h)}</span>${p.a ? `<span>${ext(mapUrl(p), esc(p.a))}</span>` : ''}${p.ph ? `<span><a href="tel:${tel(p.ph)}">${esc(p.ph)}</a></span>` : ''}</div>` +
    (langs ? `<div class="meta"><span>${esc(langs)}</span></div>` : '') +
    (p.note ? `<p class="nt">${esc(p.note)}</p>` : '') + '</div><div>' +
    (p.u && p.u.length ? `<ul class="us">${usualList(p)}</ul>` : `<p class="nt">${hasTimes(p) ? 'See the dates listed on its page.' : p.s ? 'See the parish’s own schedule for times.' : `Service times are not posted online.${p.ph ? ' Call ahead.' : ''}`}</p>`) +
    `<div class="lk">${p.s ? ext(p.s, 'Schedule') : ''}${p.w ? ext(p.w, 'Website') : ''}${LL[p.id] ? `<a href="/#map/${esc(p.id)}">On the map</a>` : ''}</div></div></article>`;
};
const boroSections = (ps, withCount = true) => BOROS.map(b => {
  const list = ps.filter(p => p.b === b).sort((x, y) => x.n.localeCompare(y.n));
  return list.length ? `<section class="pg"><h2>${esc(boroLabel(b))}${withCount ? `<small>${list.length}</small>` : ''}</h2>${list.map(card).join('')}</section>` : '';
}).join('');
const itemList = ps => ({ '@type': 'ItemList', itemListElement: ps.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + purl(p), name: p.n })) });

// ---------- pages ----------
const pages = []; // {path, html}

// parish pages
const UPCOMING_SCRIPT = "(()=>{const f=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()),g=k=>f.find(x=>x.type===k).value,t=g('year')+'-'+g('month')+'-'+g('day');document.querySelectorAll('[data-date]').forEach(e=>{if(e.dataset.date<t)e.remove();else if(e.dataset.date===t)e.querySelector('.dd').insertAdjacentHTML('beforeend','<span class=\"today\">Today</span>')});const s=document.getElementById('upc');if(s&&!s.querySelector('[data-date]'))s.remove()})();";
for (const p of P) {
  const pth = purl(p), ll = LL[p.id], langs = p.ln || (p.l && p.l.length ? andList(p.l) : '');
  const dated = (p.cv && p.dt) ? Object.keys(p.dt).filter(d => d >= TODAY && d >= p.cv[0] && d <= p.cv[1] && p.dt[d].length).sort()
    .map(d => ({ d, items: p.dt[d].slice().sort((x, y) => mins(x[0]) - mins(y[0])) })) : [];
  const sl = sundayLine(p);
  const desc = sl
    ? `${p.n} in ${where(p)} (${JF[p.j]}): ${sl}.${langs ? ` Services in ${langs}.` : ''} Upcoming services, address, phone and directions.`
    : `${p.n} in ${where(p)} (${JF[p.j]}).${langs ? ` Services in ${langs}.` : ''} Address and phone. ${p.s ? 'Service times are in the parish’s own schedule.' : 'Service times are not posted online, so call the parish before you go.'}`;
  const near = ll ? P.filter(q => q !== p && LL[q.id]).map(q => ({ q, d: miles(ll, LL[q.id]) })).sort((x, y) => x.d - y.d).slice(0, 6) : [];
  const facts = [];
  if (p.a) facts.push(['Address', `${ext(mapUrl(p), esc(p.a))}`]);
  if (p.ph) facts.push(['Phone', `<a href="tel:${tel(p.ph)}">${esc(p.ph)}</a>`]);
  if (langs) facts.push(['Languages', esc(langs)]);
  if (p.cal === 'old') facts.push(['Calendar', 'Old calendar. Christmas falls on January 7.']);
  else if (hasTimes(p)) facts.push(['Calendar', 'New calendar. Christmas falls on December 25.']);
  facts.push(['Jurisdiction', esc(JF[p.j] + (p.sub ? ', ' + p.sub : ''))]);
  const links = `${p.s ? ext(p.s, 'Parish schedule') : ''}${p.w ? ext(p.w, 'Website') : ''}${p.a ? ext(dirUrl(p), 'Directions') : ''}${ll ? `<a href="/#map/${esc(p.id)}">On the map</a>` : ''}`;
  const usualHTML = p.u && p.u.length
    ? `<section><h2>Usual services</h2><ul class="us">${usualList(p)}</ul><p class="nt">Times change around feasts${p.s || p.w ? ', so check the parish schedule before you go' : ''}.</p></section>`
    : dated.length ? '' : `<section><h2>Services</h2><p>${p.s ? `Service times are posted in the parish’s ${ext(p.s, 'own schedule')}.` : `Service times are not posted online.${p.ph ? ` Call the parish at <a href="tel:${tel(p.ph)}">${esc(p.ph)}</a> to ask.` : ''}`}</p></section>`;
  const datedHTML = dated.length ? `<section id="upc"><h2>Coming up</h2><ul class="dated">${dated.map(({ d, items }) =>
    `<li data-date="${d}"><span class="dd">${esc(dateLabel(d))}</span><ul>${items.map(x => `<li><b>${tstr(x[0])}</b>${esc(x[2])}${x[3] ? `<span class="pre">${esc(x[3])}</span>` : ''}${x[4] ? `<span class="pre">In ${esc(x[4])}</span>` : ''}</li>`).join('')}</ul></li>`).join('')}</ul></section>` : '';
  const nearHTML = near.length ? `<section><h2>Nearby Orthodox churches</h2><ul class="near">${near.map(({ q, d }) =>
    `<li><a href="${purl(q)}">${esc(q.n)}</a><span>${esc(JS[q.j])}, ${esc(q.h || q.b)}</span>${q.a && q.a === p.a ? '<span>Same address</span>' : ''}</li>`).join('')}</ul></section>` : '';
  const addr = parseAddr(p.a);
  const body = `<nav class="crumbs" aria-label="Breadcrumb"><a href="/">Orthodox NYC</a><span aria-hidden="true">/</span><a href="/${boroSlug(p.b)}/">${esc(boroLabel(p.b))}</a></nav>
<h1>${esc(p.n)}</h1>
<div class="meta big"><span>${esc(JF[p.j])}${p.sub ? ', ' + esc(p.sub) : ''}</span>${p.cal === 'old' ? '<span class="oc">Old calendar</span>' : ''}<span>${esc(where(p))}</span></div>
<div class="pgrid">
<div>${usualHTML}${datedHTML}${p.note ? `<p class="nt">${esc(p.note)}</p>` : ''}</div>
<aside class="facts" aria-label="Parish details"><dl>${facts.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>${links ? `<div class="lk">${links}</div>` : ''}</aside>
</div>
${nearHTML}
<p class="back"><a href="/">See today's services at every Orthodox church in the city</a></p>`;
  pages.push({ path: pth, html: page({
    path: pth, current: 'parishes', title: `${p.n}: service times | Orthodox NYC`, ogTitle: p.n, desc, body,
    script: datedHTML ? UPCOMING_SCRIPT : '',
    jsonld: { '@context': 'https://schema.org', '@graph': [
      { '@type': 'Church', '@id': SITE + pth + '#church', name: p.n,
        ...(addr ? { address: { '@type': 'PostalAddress', ...addr } } : {}),
        ...(ll ? { geo: { '@type': 'GeoCoordinates', latitude: ll[0], longitude: ll[1] } } : {}),
        ...(p.ph ? { telephone: '+1-' + p.ph } : {}),
        ...(p.w ? { url: p.w } : {}) },
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Orthodox NYC', item: SITE + '/' },
        { '@type': 'ListItem', position: 2, name: boroLabel(p.b), item: `${SITE}/${boroSlug(p.b)}/` },
        { '@type': 'ListItem', position: 3, name: p.n, item: SITE + pth }] }] },
  }) });
}

// borough pages
for (const b of BOROS) {
  const ps = by(p => p.b === b), pth = `/${boroSlug(b)}/`;
  if (!ps.length) continue;
  const counts = GROUPS.filter(g => g.ps.some(p => p.b === b)).map(g => `${g.label} (${g.ps.filter(p => p.b === b).length})`);
  pages.push({ path: pth, html: page({
    path: pth, current: 'parishes', title: `Orthodox churches in ${boroIn(b)}: service times | Orthodox NYC`, ogTitle: `Orthodox churches in ${boroIn(b)}`,
    desc: `All ${ps.length} Orthodox churches in ${boroIn(b)}, with their usual Divine Liturgy and Vespers times, languages, addresses and links to each parish's schedule.`,
    body: `<h1>Orthodox churches in ${esc(boroIn(b))}</h1>
<p class="lede">${ps.length} Orthodox parishes in ${esc(boroIn(b))}, with their usual services and languages. For a particular day, see <a href="/">services by day</a> or the <a href="/#map">map</a>.</p>
<p class="nt">${esc(counts.join(', '))}</p>
<div>${ps.map(card).join('')}</div>`,
    jsonld: { '@context': 'https://schema.org', ...itemList(ps), name: `Orthodox churches in ${boroIn(b)}` },
  }) });
}

// jurisdiction pages (only for groups with more than one parish)
for (const g of GROUPS.filter(g => g.ps.length > 1)) {
  const pth = `/${g.slug}/`;
  pages.push({ path: pth, html: page({
    path: pth, current: 'parishes', title: `${g.h1}: service times | Orthodox NYC`, ogTitle: g.h1,
    desc: `${g.label} churches across New York City's five boroughs, with their usual service times, languages, addresses and links to each parish's schedule.`,
    body: `<h1>${esc(g.h1)}</h1>
<p class="lede">${g.lede(g.ps)}</p>
${boroSections(g.ps)}`,
    jsonld: { '@context': 'https://schema.org', ...itemList(g.ps), name: g.h1 },
  }) });
}

// all parishes, with search and borough filter
{
  const pth = '/parishes/';
  const chips = ['All'].concat(BOROS).map(b => `<button type="button" class="chip" data-pb="${esc(b)}" aria-pressed="${b === 'All'}">${b === 'All' ? 'All boroughs' : esc(boroLabel(b))}</button>`).join('');
  const script = '{' + SEARCH_JS + "\nconst q=document.getElementById('q'),ch=document.getElementById('pchips'),cnt=document.getElementById('pcount'),none=document.getElementById('none');let b='All';const run=()=>{const t=q.value.trim();let n=0;document.querySelectorAll('#plist .pg').forEach(s=>{let k=0;s.querySelectorAll('.pc').forEach(c=>{const ok=(b==='All'||c.dataset.b===b)&&(!t||qMatch(t,c.dataset.s.split(' ')));c.hidden=!ok;if(ok)k++});s.hidden=!k;const sm=s.querySelector('h2 small');if(sm)sm.textContent=k;n+=k});cnt.textContent=n+' parish'+(n===1?'':'es');none.hidden=!!n};q.addEventListener('input',run);ch.addEventListener('click',e=>{const x=e.target.closest('[data-pb]');if(!x)return;b=x.dataset.pb;ch.querySelectorAll('[data-pb]').forEach(y=>y.setAttribute('aria-pressed',String(y===x)));run()});if(q.value)run();}";
  pages.push({ path: pth, html: page({
    path: pth, current: 'parishes', title: 'All Orthodox churches in New York City | Orthodox NYC', ogTitle: 'Orthodox churches in New York City',
    desc: `All ${P.length} Orthodox churches in Manhattan, Brooklyn, Queens, the Bronx and Staten Island: Greek, Russian, OCA, Ukrainian, Romanian, Serbian, Antiochian and more, with service times and languages.`,
    body: `<h1>Orthodox churches in New York City</h1>
<p class="lede">All ${P.length} parishes of the canonical Orthodox jurisdictions in the five boroughs, with their usual services and languages. For a particular day, see <a href="/">services by day</a>.</p>
<div class="ptools"><input type="search" id="q" placeholder="Search by name, neighborhood, jurisdiction or language" aria-label="Search parishes"><div class="chips" id="pchips" role="group" aria-label="Borough">${chips}</div></div>
<p class="pcount" id="pcount">${P.length} parishes</p>
<div id="plist">${boroSections(P)}</div>
<p class="empty" id="none" hidden>No parishes match that search.</p>`,
    script,
    jsonld: { '@context': 'https://schema.org', ...itemList(by(() => true)), name: 'Orthodox churches in New York City' },
  }) });
}

// not-found page
const page404 = page({
  path: '/404.html', current: '', title: 'Page not found | Orthodox NYC', desc: 'This page does not exist on Orthodox NYC.',
  body: `<h1>Page not found</h1>
<p class="lede">There is no page at this address. It may have moved.</p>
<p><a href="/">See today's services</a> or browse <a href="/parishes/">all parishes</a>.</p>`,
}).replace('<link rel="canonical" href="https://orthodoxnyc.org/404.html">\n', '<meta name="robots" content="noindex">\n');

// home page: the app itself, with search tags, links to the generated pages and the site footer
let home = src;
const swap = (from, to) => { if (!home.includes(from)) throw new Error('Home page: could not find ' + from.slice(0, 60)); home = home.replace(from, to); };
const homeDesc = "Today's Liturgies, Vespers and other services at the Orthodox churches of Manhattan, Brooklyn, Queens, the Bronx and Staten Island, with languages, a map and each parish's schedule.";
swap('<title>Orthodox NYC</title>', headTags({
  url: SITE + '/', title: 'Orthodox NYC: service times at the Orthodox churches of New York City', ogTitle: 'Orthodox NYC', desc: homeDesc,
  jsonld: { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Orthodox NYC', url: SITE + '/', description: homeDesc, inLanguage: 'en' },
}) + `\n<style>${CSS_FOOT}\n</style>`);
swap('const PAGES=null;', `const PAGES=${JSON.stringify(Object.fromEntries(P.map(p => [p.id, slugs[p.id]])))};`);
swap('<a href="#parishes" id="tab-p"', '<a href="/parishes/" id="tab-p"');
swap('<main id="v-day" class="wrap">', '<main id="v-day" class="wrap">\n<noscript><p class="empty">This page needs JavaScript to show each day\'s services. The <a href="/parishes/">list of parishes</a> works without it.</p></noscript>');
home = home.replace(/<footer class="wrap foot">[\s\S]*?<\/footer>/, footer());

// ---------- write ----------
let old = [];
try { old = JSON.parse(fs.readFileSync(MANIFEST, 'utf8')); } catch { /* first run */ }
for (const rel of old) {
  const abs = path.join(OUT, rel);
  if (abs.startsWith(OUT + path.sep) && fs.existsSync(abs)) fs.rmSync(abs, { recursive: true, force: true });
}
const write = (rel, data) => { const abs = path.join(OUT, rel); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, data); };
const generatedDirs = new Set();
for (const pg of pages) {
  write(path.join(pg.path, 'index.html'), pg.html);
  generatedDirs.add(pg.path.split('/').filter(Boolean)[0]);
}
write('index.html', home);
write('404.html', page404);
write('assets/site.css', CSS_ALL);
write('CNAME', DOMAIN + '\n');
write('.nojekyll', '');
write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
write('site.webmanifest', JSON.stringify({ name: 'Orthodox NYC', short_name: 'Orthodox NYC', start_url: '/', display: 'standalone', background_color: '#ffffff', theme_color: '#7a1520',
  icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' }] }, null, 1) + '\n');
const urls = ['/'].concat(pages.map(pg => pg.path));
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `<url><loc>${SITE}${u}</loc><lastmod>${TODAY}</lastmod></url>`).join('\n')}\n</urlset>\n`);
write('.generated.json', JSON.stringify([...generatedDirs].sort(), null, 1) + '\n');
console.log(`Built ${pages.length + 1} pages (${P.length} parishes, ${BOROS.length} boroughs, ${GROUPS.filter(g => g.ps.length > 1).length} jurisdictions) for ${TODAY}`);
