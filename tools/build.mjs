// Genera dist/ dalle pagine sorgente (00-home.html, 01-societa.html...):
// una pagina statica per lingua (/societa, /en/societa...), gia' tradotta
// nell'HTML, con canonical, hreflang, Open Graph, dati strutturati,
// sitemap.xml e robots.txt.
//
//   cd tools && npm install && npm run build        pagine
//   npm run build:og                                pagine + immagini di anteprima (serve Chrome)
//
// Le traduzioni restano quelle incorporate nelle pagine sorgente (DICT).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");
const ASSETS = path.join(ROOT, "tools", "assets");
const SITE = "https://archeryhub.it";

const PAGES = [
  { file: "00-home.html", slug: "", priority: "1.0" },
  { file: "01-societa.html", slug: "societa", priority: "0.9" },
  { file: "02-arcieri.html", slug: "arcieri", priority: "0.8" },
  { file: "05-tecnici.html", slug: "tecnici", priority: "0.8" },
  { file: "06-termini-e-condizioni.html", slug: "termini-e-condizioni", priority: "0.3" },
  { file: "07-cookie-policy.html", slug: "cookie-policy", priority: "0.3" },
];
const SLUGS = new Set(PAGES.map((p) => p.slug).concat("home"));

const LANGS = [
  ["it", "Italiano", "it_IT"],
  ["en", "English", "en_GB"],
  ["es", "Español", "es_ES"],
  ["fr", "Français", "fr_FR"],
  ["de", "Deutsch", "de_DE"],
  ["pt", "Português", "pt_PT"],
  ["nl", "Nederlands", "nl_NL"],
];

const UI = {
  it: { label: "Lingua", notice: "", home: "Home" },
  en: { label: "Language", notice: "Courtesy translation. Only the Italian version of this document is legally binding.", home: "Home" },
  es: { label: "Idioma", notice: "Traducción de cortesía. Solo la versión italiana de este documento es jurídicamente vinculante.", home: "Inicio" },
  fr: { label: "Langue", notice: "Traduction de courtoisie. Seule la version italienne de ce document fait foi juridiquement.", home: "Accueil" },
  de: { label: "Sprache", notice: "Unverbindliche Übersetzung. Rechtlich maßgeblich ist ausschließlich die italienische Fassung dieses Dokuments.", home: "Start" },
  pt: { label: "Idioma", notice: "Tradução de cortesia. Apenas a versão italiana deste documento é juridicamente vinculativa.", home: "Início" },
  nl: { label: "Taal", notice: "Vrijblijvende vertaling. Alleen de Italiaanse versie van dit document is juridisch bindend.", home: "Home" },
};

const FLAGS = {
  it: '<rect width="3" height="2" fill="#ce2b37"/><rect width="2" height="2" fill="#fff"/><rect width="1" height="2" fill="#009246"/>',
  en: '<rect width="3" height="2" fill="#012169"/><path d="M0 0l3 2M3 0L0 2" stroke="#fff" stroke-width=".4"/><path d="M0 0l3 2M3 0L0 2" stroke="#c8102e" stroke-width=".14"/><path d="M1.5 0v2M0 1h3" stroke="#fff" stroke-width=".6"/><path d="M1.5 0v2M0 1h3" stroke="#c8102e" stroke-width=".36"/>',
  es: '<rect width="3" height="2" fill="#aa151b"/><rect y=".5" width="3" height="1" fill="#f1bf00"/>',
  fr: '<rect width="3" height="2" fill="#ce1126"/><rect width="2" height="2" fill="#fff"/><rect width="1" height="2" fill="#002654"/>',
  de: '<rect width="3" height="2" fill="#ffce00"/><rect width="3" height="1.333" fill="#dd0000"/><rect width="3" height=".667" fill="#000"/>',
  pt: '<rect width="3" height="2" fill="#ff0000"/><rect width="1.2" height="2" fill="#006600"/><circle cx="1.2" cy="1" r=".42" fill="#ffcc00"/><circle cx="1.2" cy="1" r=".24" fill="#ff0000"/><circle cx="1.2" cy="1" r=".14" fill="#fff"/>',
  nl: '<rect width="3" height="2" fill="#21468b"/><rect width="3" height="1.333" fill="#fff"/><rect width="3" height=".667" fill="#ae1c28"/>',
};

const prefix = (lang) => (lang === "it" ? "" : "/" + lang);
const pagePath = (lang, slug) => prefix(lang) + (slug ? "/" + slug : "/");
const pageUrl = (lang, slug) => SITE + pagePath(lang, slug);
const outFile = (lang, slug) => path.join(DIST, prefix(lang), (slug || "index") + ".html");
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/* ---------- Traduzione: stessa logica dello script i18n delle pagine ---------- */

const SKIP = { SCRIPT: 1, STYLE: 1, SVG: 1, svg: 1, TEMPLATE: 1, NOSCRIPT: 1, TEXTAREA: 1 };
const LETTER = /[A-Za-zÀ-ÿ]/;
// indirizzi email, link e domini (app.archeryhub.it), numeri: restano uguali in ogni lingua
const NO_TRANSLATE = /^(?:[\w.+-]+@[\w.-]+\.\w+|(?:https?:\/\/|www\.)\S+|(?:[\w-]+\.)+[a-z]{2,}(?:\/\S*)?|[+\d\s().\/-]+)$/;
const norm = (s) => s.replace(/\s+/g, " ");

function hasOwnText(el) {
  for (let c = el.firstChild; c; c = c.nextSibling) if (c.nodeType === 3 && LETTER.test(c.data)) return true;
  return false;
}
const hasText = (el) => LETTER.test(el.textContent || "");

function collectUnits(root) {
  const out = [];
  (function walk(el) {
    for (let c = el.firstElementChild; c; c = c.nextElementSibling) {
      if (SKIP[c.tagName] || c.hasAttribute("data-ah-no-i18n")) continue;
      if (hasOwnText(c)) out.push(c);
      else walk(c);
    }
  })(root);
  return out;
}

function template(el, nodes) {
  let s = "";
  for (let c = el.firstChild; c; c = c.nextSibling) {
    if (c.nodeType === 3) s += c.data.replace(/</g, "‹");
    else if (c.nodeType === 1) {
      const n = nodes.length;
      nodes.push(c);
      if (SKIP[c.tagName] || !hasText(c)) s += "<" + n + "/>";
      else s += "<" + n + ">" + template(c, nodes) + "</" + n + ">";
    }
  }
  return s;
}

function unitKey(el) {
  const key = norm(template(el, [])).trim();
  const plain = key.replace(/<\/?\d+\/?>/g, "").trim();
  if (!LETTER.test(plain) || NO_TRANSLATE.test(plain)) return null;
  return key;
}

function rebuild(doc, parent, str, nodes) {
  const re = /<(\/?)(\d+)(\/?)>/g;
  const stack = [parent];
  let last = 0;
  let m;
  const text = (s) => s && stack[stack.length - 1].appendChild(doc.createTextNode(s.replace(/‹/g, "<")));
  while ((m = re.exec(str))) {
    text(str.slice(last, m.index));
    const n = nodes[+m[2]];
    if (m[3]) {
      if (n) stack[stack.length - 1].appendChild(n.cloneNode(true));
    } else if (m[1]) {
      if (stack.length > 1) stack.pop();
    } else {
      const c = n ? n.cloneNode(false) : doc.createElement("span");
      stack[stack.length - 1].appendChild(c);
      stack.push(c);
    }
    last = re.lastIndex;
  }
  text(str.slice(last));
}

function translate(doc, dict) {
  const missing = [];
  const tr = (k) => (Object.prototype.hasOwnProperty.call(dict, k) ? dict[k] : null);
  for (const el of collectUnits(doc.body)) {
    const key = unitKey(el);
    if (!key) continue;
    const t = tr(key);
    if (t === null) { missing.push(key); continue; }
    const nodes = [];
    template(el, nodes);
    while (el.firstChild) el.removeChild(el.firstChild);
    rebuild(doc, el, t, nodes);
  }
  for (const el of doc.body.querySelectorAll("[aria-label],[title],[alt],[placeholder]")) {
    if (el.closest("[data-ah-no-i18n]")) continue;
    for (const a of ["aria-label", "title", "alt", "placeholder"]) {
      const v = el.getAttribute(a);
      if (!v || !LETTER.test(v)) continue;
      const t = tr(norm(v).trim());
      if (t === null) missing.push(v);
      else el.setAttribute(a, t);
    }
  }
  const t = tr(doc.title);
  if (t) doc.title = t;
  const meta = doc.querySelector('meta[name="description"]');
  if (meta) {
    const d = tr(meta.getAttribute("content"));
    if (d) meta.setAttribute("content", d);
  }
  return missing;
}

/* ---------- Pezzi statici ---------- */

const flag = (code) =>
  `<svg class="ah-lang__flag" viewBox="0 0 3 2" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">${FLAGS[code]}</svg>`;
const CHECK = '<svg class="ah-lang__check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
const CHEVRON = '<svg class="ah-lang__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

function switcher(lang, slug) {
  const name = LANGS.find((l) => l[0] === lang)[1];
  const items = LANGS.map(([code, label]) => {
    const on = code === lang;
    return `<li><a href="${pagePath(code, slug)}" hreflang="${code}" lang="${code}" data-lang="${code}"${on ? ' aria-current="true"' : ""}>${flag(code)}<span class="ah-lang__code">${code.toUpperCase()}</span><span class="ah-lang__name">${label}</span>${on ? CHECK : ""}</a></li>`;
  }).join("");
  return `<div class="ah-lang" data-ah-no-i18n><button class="ah-lang__button" type="button" aria-haspopup="true" aria-expanded="false" aria-label="${esc(UI[lang].label + ": " + name)}">${flag(lang)}<span class="ah-lang__code">${lang.toUpperCase()}</span>${CHEVRON}</button><ul class="ah-lang__menu" aria-label="${esc(UI[lang].label)}">${items}</ul></div>`;
}

// Selettore lingua e prima visita: le pagine italiane portano alla lingua
// del dispositivo (o a quella scelta in precedenza). I motori di ricerca
// non vengono reindirizzati: trovano ogni lingua al suo indirizzo.
const LANG_SCRIPT = `<script data-ah="lang">
(function () {
  var box = document.querySelector(".ah-lang");
  if (!box) return;
  var btn = box.querySelector(".ah-lang__button");
  var cur = document.documentElement.lang;
  function setOpen(open) {
    box.classList.toggle("is-open", open);
    btn.setAttribute("aria-expanded", open ? "true" : "false");
  }
  btn.addEventListener("click", function () { setOpen(!box.classList.contains("is-open")); });
  document.addEventListener("click", function (e) { if (!box.contains(e.target)) setOpen(false); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && box.classList.contains("is-open")) { setOpen(false); btn.focus(); }
  });
  box.addEventListener("click", function (e) {
    var a = e.target.closest("[data-lang]");
    if (a) { try { localStorage.setItem("ah-lang", a.getAttribute("data-lang")); } catch (err) {} }
  });

  function go(code) {
    var a = box.querySelector('[data-lang="' + code + '"]');
    if (a && code !== cur) location.replace(a.getAttribute("href") + location.hash);
  }
  var q = /[?&]lang=([a-z]{2})/i.exec(location.search);
  if (q) return go(q[1].toLowerCase());
  if (cur !== "it" || /bot|crawl|spider|slurp|google|bing|yandex|baidu|duckduck|facebookexternalhit|whatsapp|telegram|lighthouse|headless/i.test(navigator.userAgent)) return;
  var saved = null;
  try { saved = localStorage.getItem("ah-lang"); } catch (err) {}
  if (saved) return go(saved);
  var prefs = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ""];
  for (var i = 0; i < prefs.length; i++) {
    var code = String(prefs[i]).slice(0, 2).toLowerCase();
    if (box.querySelector('[data-lang="' + code + '"]')) return go(code);
  }
})();
</script>`;

/* ---------- Dati strutturati ---------- */

const ORG = {
  "@type": "Organization",
  "@id": SITE + "/#organization",
  name: "Archery Hub",
  url: SITE + "/",
  logo: { "@type": "ImageObject", url: SITE + "/icon-512.png", width: 512, height: 512 },
  email: "info@archeryhub.it",
  telephone: "+39 338 399 1869",
  contactPoint: [{ "@type": "ContactPoint", contactType: "sales", email: "info@archeryhub.it", telephone: "+39 338 399 1869", availableLanguage: ["it", "en"] }],
  legalName: "AMT di Francesco Toso",
  vatID: "IT13333860966",
  address: { "@type": "PostalAddress", streetAddress: "Via San Pietro 60", postalCode: "20033", addressLocality: "Solaro", addressRegion: "MI", addressCountry: "IT" },
};

function jsonLd(doc, lang, page, title, desc) {
  const url = pageUrl(lang, page.slug);
  const graph = [
    { ...ORG },
    {
      "@type": "WebSite",
      "@id": SITE + "/#website",
      url: SITE + "/",
      name: "Archery Hub",
      publisher: { "@id": SITE + "/#organization" },
      inLanguage: LANGS.map((l) => l[0]),
    },
    {
      "@type": "WebPage",
      "@id": url + "#webpage",
      url,
      name: title,
      description: desc,
      inLanguage: lang,
      isPartOf: { "@id": SITE + "/#website" },
      about: { "@id": SITE + "/#software" },
      primaryImageOfPage: { "@type": "ImageObject", url: `${SITE}/og/${lang}.png`, width: 1200, height: 630 },
    },
  ];
  if (!page.slug) {
    graph.push({
      "@type": "SoftwareApplication",
      "@id": SITE + "/#software",
      name: "Archery Hub",
      url: SITE + "/",
      applicationCategory: "BusinessApplication",
      applicationSubCategory: "Sports club management",
      operatingSystem: "Web, iOS, Android",
      description: desc,
      inLanguage: LANGS.map((l) => l[0]),
      publisher: { "@id": SITE + "/#organization" },
      image: `${SITE}/og/${lang}.png`,
    });
    const faq = [...doc.querySelectorAll(".ah-faq details")].map((d) => {
      const q = d.querySelector("summary").textContent.replace(/\s+/g, " ").trim();
      const a = [...d.childNodes].filter((n) => n.nodeName !== "SUMMARY").map((n) => n.textContent).join(" ").replace(/\s+/g, " ").trim();
      return { "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } };
    });
    if (faq.length) graph.push({ "@type": "FAQPage", "@id": url + "#faq", mainEntity: faq, inLanguage: lang });
  } else {
    const h1 = doc.querySelector("h1");
    graph.push({
      "@type": "BreadcrumbList",
      "@id": url + "#breadcrumb",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: UI[lang].home, item: pageUrl(lang, "") },
        { "@type": "ListItem", position: 2, name: (h1 ? h1.textContent : title).replace(/\s+/g, " ").trim(), item: url },
      ],
    });
    graph[2].breadcrumb = { "@id": url + "#breadcrumb" };
  }
  return `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c")}</script>`;
}

/* ---------- Pagina ---------- */

function buildPage(page, lang, src, dict) {
  const dom = new JSDOM(src);
  const doc = dom.window.document;
  const missing = lang === "it" ? [] : translate(doc, dict[lang] || {});

  doc.documentElement.setAttribute("lang", lang);
  const title = doc.title;
  const desc = doc.querySelector('meta[name="description"]')?.getAttribute("content") || "";

  // link interni: ./societa#x -> /en/societa#x
  for (const a of doc.querySelectorAll('a[href^="./"]')) {
    const m = a.getAttribute("href").match(/^\.\/([a-z0-9-]+)\/?(#.*)?$/i);
    if (!m) continue;
    let slug = m[1].toLowerCase();
    let hash = m[2] || "";
    if (slug === "home") slug = "";
    if (slug === "moduli" || slug === "demo") { slug = "societa"; hash = "#richiedi-info"; }
    if (SLUGS.has(slug) || slug === "") a.setAttribute("href", pagePath(lang, slug) + hash);
  }

  // avviso sulle traduzioni legali
  const legal = doc.querySelector(".ah-legal .ah-legal__meta, .ah-legal h1");
  if (legal && lang !== "it") {
    const p = doc.createElement("p");
    p.className = "ah-legal__notice";
    p.textContent = UI[lang].notice;
    legal.after(p);
  }
  // etichette della tabella cookie (schede su mobile)
  for (const t of doc.querySelectorAll(".ah-legal table")) {
    const head = t.rows[0]?.cells || [];
    for (let r = 1; r < t.rows.length; r++)
      for (let c = 0; c < t.rows[r].cells.length; c++)
        if (head[c]) t.rows[r].cells[c].setAttribute("data-label", head[c].textContent.trim());
  }

  // form: lingua della richiesta
  const lingua = doc.querySelector('form[name="richiedi-info"] input[name="lingua"]');
  if (lingua) lingua.setAttribute("value", lang);
  // Netlify registra il form da una sola delle pagine che lo dichiarano e ne usa
  // le etichette nel pannello: lo dichiara solo la pagina italiana. Le altre lingue
  // inviano comunque a "richiedi-info" grazie al campo nascosto form-name.
  if (lang !== "it") {
    const form = doc.querySelector('form[name="richiedi-info"]');
    form?.removeAttribute("data-netlify");
    form?.removeAttribute("netlify-honeypot");
  }

  // selettore lingua statico al posto dello script di traduzione
  doc.querySelector('script[data-ah="i18n"]')?.remove();
  doc.querySelector(".ah-nav__inner")?.insertAdjacentHTML("beforeend", switcher(lang, page.slug));
  doc.body.insertAdjacentHTML("beforeend", LANG_SCRIPT);

  // head: font senza @import, icone come file, SEO
  const style = doc.querySelector("head style");
  let fontUrl = "";
  if (style) {
    style.textContent = style.textContent.replace(/@import url\("([^"]+)"\);\n?/, (_, u) => { fontUrl = u; return ""; });
  }
  for (const el of doc.querySelectorAll('head link[data-ah="icon"]')) el.remove();
  for (const el of doc.querySelectorAll('head link[rel="canonical"], head link[rel="alternate"], head meta[property^="og:"], head meta[name^="twitter:"], head meta[name="robots"]')) el.remove();

  const url = pageUrl(lang, page.slug);
  const loc = LANGS.find((l) => l[0] === lang)[2];
  const head = [
    `<meta name="robots" content="index, follow, max-image-preview:large">`,
    `<link rel="canonical" href="${url}">`,
    ...LANGS.map(([code]) => `<link rel="alternate" hreflang="${code}" href="${pageUrl(code, page.slug)}">`),
    `<link rel="alternate" hreflang="x-default" href="${pageUrl("it", page.slug)}">`,
    `<link rel="icon" href="/favicon.ico" sizes="32x32">`,
    `<link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">`,
    `<link rel="apple-touch-icon" href="/apple-touch-icon.png">`,
    fontUrl && `<link rel="preconnect" href="https://fonts.googleapis.com">`,
    fontUrl && `<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>`,
    fontUrl && `<link rel="stylesheet" href="${esc(fontUrl)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="Archery Hub">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:url" content="${url}">`,
    `<meta property="og:image" content="${SITE}/og/${lang}.png">`,
    `<meta property="og:image:width" content="1200">`,
    `<meta property="og:image:height" content="630">`,
    `<meta property="og:image:alt" content="${esc(title)}">`,
    `<meta property="og:locale" content="${loc}">`,
    ...LANGS.filter((l) => l[0] !== lang).map((l) => `<meta property="og:locale:alternate" content="${l[2]}">`),
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(desc)}">`,
    `<meta name="twitter:image" content="${SITE}/og/${lang}.png">`,
    jsonLd(doc, lang, page, title, desc),
  ].filter(Boolean).join("\n");
  const anchor = doc.querySelector('head meta[name="description"]') || doc.querySelector("head title");
  anchor.insertAdjacentHTML("afterend", "\n" + head);

  return { html: dom.serialize(), missing, doc };
}

/* ---------- Immagini di anteprima (1200x630) ---------- */

async function buildOg(heroes, logoSvg) {
  const puppeteer = (await import("puppeteer-core")).default;
  const browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: "new",
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 630 });
  fs.mkdirSync(path.join(DIST, "og"), { recursive: true });
  for (const [lang, { kicker, h1 }] of Object.entries(heroes)) {
    await page.setContent(`<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Rubik:wght@500..800&family=Nunito+Sans:wght@600..800&display=swap">
<style>
*{box-sizing:border-box;margin:0}
body{width:1200px;height:630px;overflow:hidden;color:#f6f6fb;font-family:Rubik,sans-serif;background:radial-gradient(circle at 82% 30%,#302f82 0%,#1b1b3a 62%)}
.rings{position:absolute;top:-300px;right:-260px;width:860px;height:860px;border-radius:50%;background:repeating-radial-gradient(circle,rgba(255,92,184,.16) 0 3px,transparent 3px 70px);-webkit-mask-image:radial-gradient(circle,#000 30%,transparent 70%)}
.glow{position:absolute;bottom:-340px;left:-220px;width:700px;height:700px;border-radius:50%;background:radial-gradient(circle,rgba(230,5,127,.3) 0%,transparent 65%)}
main{position:relative;display:flex;flex-direction:column;justify-content:center;height:100%;padding:0 84px}
.logo{width:330px;margin-bottom:56px}.logo svg{width:100%;height:auto;display:block}
.k{display:flex;align-items:center;gap:14px;margin-bottom:20px;color:#ff5cb8;font-size:24px;font-weight:700;letter-spacing:.08em;text-transform:uppercase}
.k:before{content:"";width:34px;height:4px;border-radius:4px;background:currentColor}
h1{max-width:900px;font-size:74px;font-weight:700;line-height:1.04;letter-spacing:-.02em}
h1 .ah-hl{color:#ff5cb8}
.url{position:absolute;right:84px;bottom:56px;color:#c9c9e8;font-family:"Nunito Sans",sans-serif;font-size:26px;font-weight:700}
</style></head><body><div class="rings"></div><div class="glow"></div>
<main><div class="logo">${logoSvg}</div><p class="k">${kicker}</p><h1>${h1}</h1></main><p class="url">archeryhub.it</p></body></html>`, { waitUntil: "load", timeout: 60000 });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(DIST, "og", lang + ".png") });
  }
  await browser.close();
}

/* ---------- Avvio ---------- */

const withOg = process.argv.includes("--og");
const today = new Date().toISOString().slice(0, 10);
const keepOg = path.join(DIST, "og");
const ogBackup = !withOg && fs.existsSync(keepOg) ? fs.readdirSync(keepOg).map((f) => [f, fs.readFileSync(path.join(keepOg, f))]) : [];

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

let problems = 0;
const heroes = {};
let logoSvg = "";

for (const page of PAGES) {
  const src = fs.readFileSync(path.join(ROOT, page.file), "utf8");
  const m = src.match(/var DICT = (\{.*?\});\n/s);
  if (!m) throw new Error("Traduzioni non trovate in " + page.file);
  const dict = JSON.parse(m[1].replace(/<\\\//g, "</"));
  for (const [lang] of LANGS) {
    const { html, missing, doc } = buildPage(page, lang, src, dict);
    if (missing.length) {
      problems += missing.length;
      console.warn(`! ${pagePath(lang, page.slug)}: ${missing.length} testi senza traduzione, es. «${missing[0].slice(0, 70)}»`);
    }
    const file = outFile(lang, page.slug);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, html);
    if (!page.slug) {
      heroes[lang] = { kicker: doc.querySelector(".ah-hero .ah-kicker").innerHTML, h1: doc.querySelector(".ah-hero h1").innerHTML };
      logoSvg ||= doc.querySelector(".ah-brand__wordmark").innerHTML;
    }
  }
}

// pagine di servizio e icone
for (const f of ["grazie.html", "404.html"]) fs.copyFileSync(path.join(ROOT, f), path.join(DIST, f));
for (const f of fs.readdirSync(ASSETS)) fs.copyFileSync(path.join(ASSETS, f), path.join(DIST, f));

// sitemap con tutte le lingue collegate fra loro
const urls = PAGES.flatMap((page) =>
  LANGS.map(([lang]) => `  <url>
    <loc>${pageUrl(lang, page.slug)}</loc>
    <lastmod>${today}</lastmod>
    <priority>${page.priority}</priority>
${LANGS.map(([code]) => `    <xhtml:link rel="alternate" hreflang="${code}" href="${pageUrl(code, page.slug)}"/>`).join("\n")}
    <xhtml:link rel="alternate" hreflang="x-default" href="${pageUrl("it", page.slug)}"/>
  </url>`)
);
fs.writeFileSync(path.join(DIST, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join("\n")}
</urlset>
`);
fs.writeFileSync(path.join(DIST, "robots.txt"), `User-agent: *
Allow: /
Disallow: /grazie

Sitemap: ${SITE}/sitemap.xml
`);

if (withOg) await buildOg(heroes, logoSvg);
else if (ogBackup.length) {
  fs.mkdirSync(keepOg, { recursive: true });
  for (const [f, b] of ogBackup) fs.writeFileSync(path.join(keepOg, f), b);
}

console.log(`dist/: ${PAGES.length * LANGS.length} pagine in ${LANGS.length} lingue${withOg ? " + immagini di anteprima" : ""}. Testi senza traduzione: ${problems}.`);
