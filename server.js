"use strict";
// Lexeme — Node.js server (no external dependencies; Node 18+).
// Serves the reader/dictionary pages and the Lexeme Wizard, a cached JSON API over Wikidata,
// and a pass-through proxy the wizard uses for all Wikidata / Commons / SPARQL traffic.
require("./lib/log"); // first: keeps the last lines of console output for the admin dashboard
const http = require("http");
const fs = require("fs");
const path = require("path");
const R = require("./lib/reader");
const CFG = require("./lib/config");
const OAUTH1 = require("./lib/oauth1");
const SEO = require("./lib/seo");
const WIKT = require("./lib/wiktionary");
const FOOT = require("./lib/footer");
const SSR = require("./lib/ssr"); // <noscript> content: pages keep working with JavaScript blocked
const PANEL = require("./lib/panel"); // /settings, /feedback, /admin — server-made pages
const STORE = require("./lib/store");
const I18N = require("./lib/i18n"), UIDATA = require("./lib/uidata"); // interface language (lib/lang/<code>.ui.js) // স্টুডিও লিব্রে: recordings and word lists per logged-in user // titles, descriptions, structured data, sitemap // Wikimedia OAuth 1.0a login, server-side (secret stays here)

// Port: PORT, or `node server.js 3001`, or the port of the public URL (oauth.local.json "publicUrl"), else 3000.
const PORT = +process.env.PORT || +process.argv[2] || +(OAUTH1.publicUrl && new URL(OAUTH1.publicUrl).port) || 3000;
const PUB = path.join(__dirname, "public");
const LIB = path.join(__dirname, "lib");
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml", ".wav": "audio/wav", ".png": "image/png", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json", ".ttf": "font/ttf", ".woff2": "font/woff2", ".woff": "font/woff" };

// Pages have clean URLs only (no .html): /, /search, /browse, /wizard, /word/L123, /etymology/L123, /collection/idiom.
const CLEAN = [
  [/^\/$/, "index.html"],
  [/^\/(search|browse|wizard|lexinary)\/?$/, m => `${m[1]}.html`],
  [/^\/studio\/?$/, "sound.html"], // লিব্রে স্টুডিও
  [/^\/bulk\/?$/, "wizard.html"], // “একসঙ্গে অনেক” — same engine as the wizard, its own page
  [/^\/word\/(L\d+)\/?$/, "word.html"],
  [/^\/etymology\/(L\d+)\/?$/, "etymology.html"],
  [/^\/collection\/(idiom|proverb)\/?$/, "collection.html"],
];
// The pages link each other as x.html (they also work without this server); here those become clean URLs.
function cleanRedirect(p, search) {
  const q = new URLSearchParams(search);
  let to = null;
  if (/^\/wizard\/?$/.test(p) && q.get("mode") === "bulk") { q.delete("mode"); to = "/bulk"; }
  const m = p.match(/^\/(index|search|browse|wizard|lexinary|word|etymology|collection)\.html$/);
  if (m) {
    to = m[1] === "index" ? "/" : `/${m[1]}`;
    if ((m[1] === "word" || m[1] === "etymology") && /^L\d+$/.test(q.get("id") || "")) { to += "/" + q.get("id"); q.delete("id"); }
    if (m[1] === "wizard" && q.get("mode") === "bulk") { to = "/bulk"; q.delete("mode"); }
    if (m[1] === "collection") { to += "/" + (/^(idiom|proverb)$/.test(q.get("cat") || "") ? q.get("cat") : "idiom"); q.delete("cat"); }
  }
  if (!to) return null;
  const rest = q.toString();
  return to + (rest ? "?" + rest : "");
}
// The admin's names (site, studio, wizard, bulk, lexinary) on every page the server sends: titles, search-engine
// tags, headings — wherever the default name stands.
function rename(h) {
  const s = STORE.site(), D = STORE.SITE_DEFAULTS, esc = v => String(v).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  if (s.siteName !== D.siteName) h = h.split(">Lexeme<").join(">" + esc(s.siteName) + "<");
  for (const k of ["siteName", "studioName", "wizardName", "lexinaryName", "bulkName"]) if (s[k] && s[k] !== D[k]) h = h.split(D[k]).join(esc(s[k]));
  return h;
}
// Names, notice and footer text from the admin's site settings (safe to put inside a <script>).
// the dictionary source a logged-in user chose (both / wd / wikt), so every page starts with it
// the few per-user switches pages read at once (logged in only)
const prefsOf = req => { const u = OAUTH1.loggedIn(req) && OAUTH1.userOf(req), d = (u && STORE.getPrefs(u).data) || {}; return JSON.stringify({ editplan: !!d.editplan, wikt: d.wikt !== false }); };
const wiktOff = req => { const u = OAUTH1.loggedIn(req) && OAUTH1.userOf(req); return dictOf(req) !== "bn" || (!!u && STORE.getPrefs(u).data?.wikt === false); };
const sourceOf = req => { const u = OAUTH1.loggedIn(req) && OAUTH1.userOf(req); return (u && STORE.getPrefs(u).data?.source) || ""; };
// Two separate choices, each from the account's settings when logged in, else a cookie, else English:
//   site language (lang / lx_lang) — the interface;
//   lemma language (dict / lx_dict) — which language's lexemes the dictionary, lists and the wizard work with.
const CODES = CFG.languages.map(l => l.code), UI_CODES = CFG.uiLanguages;
// the packs as the browser reads them (window.LX.langs), in the configured order; made once
let langBundle = null;
const LANG_BUNDLE = () => (langBundle = langBundle || `(function () { const L = ((window.LX = window.LX || {}).langs = window.LX.langs || {});\n` +
  CFG.languages.map(({ reader, ...l }) => `L[${JSON.stringify(l.code)}] = ${JSON.stringify(l).replace(/</g, "\\u003c")};`).join("\n") + "\n})();\n");
const cookieOf = (req, k) => (String(req.headers.cookie || "").match(new RegExp("(?:^|;\\s*)" + k + "=([^;]*)")) || [])[1] || "";
const choice = (pref, cookie, codes) => req => {
  const u = OAUTH1.loggedIn(req) && OAUTH1.userOf(req), p = u && STORE.getPrefs(u).data?.[pref];
  if (codes.includes(p)) return p;
  const c = cookieOf(req, cookie); return codes.includes(c) ? c : CFG.defaultLang;
};
const langOf = choice("lang", "lx_lang", UI_CODES), dictOf = choice("dict", "lx_dict", CODES);
// The interface dictionaries (lib/uidata.js: Wikidata labels and MediaWiki messages, English for the rest),
// compiled again when their data part arrives.
const UI = {}; const uiT = code => { const v = UIDATA.version(code); if (!UI[code] || UI[code].v !== v) UI[code] = { v, t: I18N.compile(UIDATA.dict(code)) }; return UI[code].t; };
const translate = (req, h) => { const code = langOf(req); if (code === "bn") return h; h = I18N.html(h, uiT(code), code); return dirOf(code) === "rtl" ? h.replace(/<html lang="[^"]*"/, m => m + " dir=\"rtl\"") : h; };
// writing direction of a site language, from the browser-independent Unicode data in Node (Urdu, Arabic: rtl)
const dirOf = code => { try { const l = new Intl.Locale(code); return (l.getTextInfo?.() || l.textInfo)?.direction || "ltr"; } catch (e) { return "ltr"; } };
const siteJson = () => { const s = STORE.site(); delete s.admins; return JSON.stringify(s).replace(/</g, "\\u003c"); };
// Tell every page it is behind this server (clean links, wizard proxy) and who is logged in.
// the site languages for the header picker, each named in itself (from Unicode data in Node, not typed in)
const nativeName = c => { try { const n = new Intl.DisplayNames([c], { type: "language" }).of(c); return n.charAt(0).toLocaleUpperCase(c) + n.slice(1); } catch (e) { return c; } };
UI_CODES.filter(c => c !== "bn").forEach(c => UIDATA.data(c)); // fetch (or read) each site language’s data part at start
const UI_LIST = JSON.stringify(UI_CODES.map(c => ({ code: c, name: nativeName(c), dir: dirOf(c) }))).replace(/</g, "\\u003c");
const nodeFlag = req => h => h.replace("<head>", () => { const code = langOf(req), dict = CFG.languages.find(l => l.code === dictOf(req));
    return `<head><base href="/"><script>window.LX_UI = "${code}"; window.LX_LANG = "${dict.qid}"; window.LX_UIS = ${UI_LIST};</script>` + (code === "bn" ? "" : `<script src="lib/lang/${code}.ui.js"></script><script src="lib/i18n.js"></script>`)
      + `<link rel="preload" href="/fonts/GoogleSans-${code === "bn" ? "bengali" : "latin"}.woff2" as="font" type="font/woff2" crossorigin>`; }).replace("</head>", `<script>window.LX_NODE = true; window.LX_OAUTH1 = ${OAUTH1.enabled}; window.LX_PASTEBACK = ${OAUTH1.pasteBack}; window.LX_USER = ${JSON.stringify(OAUTH1.loggedIn(req) ? OAUTH1.userOf(req) || "অ্যাকাউন্ট" : "").replace(/</g, "\\u003c")}; window.LX_CAN_EDIT = ${OAUTH1.canEdit(req)}; window.LX_GRANTS = ${JSON.stringify(OAUTH1.grantsOf(req)).replace(/</g, "\\u003c")}; window.LX_OAUTH_CLIENT = ${JSON.stringify(process.env.OAUTH_CLIENT_ID || CFG.oauthClientId || "")}; window.LX_SITE = ${siteJson()}; window.LX_ADMIN = ${PANEL.isAdmin(OAUTH1.loggedIn(req) && OAUTH1.userOf(req))}; window.LX_SOURCE = ${JSON.stringify(sourceOf(req))}; window.LX_PREFS = ${prefsOf(req)};</script></head>`).replace("<!--NODE-->", "<script>window.LX_PROXY = true;</script>")
  .replace(/<\/body>/, m => (/class="sd-body"|<body[^>]*class="[^"]*\bwz\b|id="single"/.test(h) ? "" : FOOT.footer(STORE.site(), { wikt: !wiktOff(req) })) + m); // the footer, on every page but the work tools (studio, lexeme wizard, bulk)

// Wikidata Lexeme Forms templates for every language (lexeme-forms.toolforge.org), fetched once a day and slimmed to
// what the wizard needs: { name: { label, lang, cat, forms: [[label, example, [features]]] } }. Bengali keeps the
// wizard's own copy (with its sentence rules), so it is left out here.
let tplCache = null;
async function lexemeTemplates() {
  if (tplCache && Date.now() - tplCache.t < 864e5) return tplCache.v;
  try {
    const r = await fetch("https://lexeme-forms.toolforge.org/api/v1/template/", { headers: { "User-Agent": CFG.userAgent }, signal: AbortSignal.timeout(20e3) });
    if (!r.ok) throw new Error("HTTP " + r.status);
    const v = {};
    for (const [k, t] of Object.entries(await r.json())) {
      if (t.language_item_id === "Q9610" || !Array.isArray(t.forms)) continue;
      v[k] = { label: t.label, lang: t.language_item_id, cat: t.lexical_category_item_id,
        forms: t.forms.filter(x => x.grammatical_features_item_ids).map(x => [x.label || "", x.example || "", x.grammatical_features_item_ids]) };
    }
    tplCache = { t: Date.now(), v };
  } catch (e) { console.warn("lexeme forms templates:", e.message); if (!tplCache) return {}; }
  return tplCache.v;
}

// JSON API.
const API = {
  "/api/templates": () => lexemeTemplates(),
  "/api/config": () => R.config(),
  "/api/search": q => R.search(q),
  "/api/forms": q => R.formIds(q), // the wizard's "is this already a form?" check, instant from the index
  "/api/home": q => R.home(q),
  "/api/browse": q => R.browse(q),
  "/api/random": q => R.random(q.lang),
  "/api/collection": q => R.collection(q),
  // bn.wiktionary: Bengali entries with no Wikidata lexeme yet, and one parsed entry (reference only)
  "/api/wikt/missing": q => WIKT.missing(q),
  "/api/wikt/entry": q => WIKT.entry(q.title),
};
const API_RX = [
  [/^\/api\/word\/(L\d+)$/, (m, q) => R.word(m[1], q)],
  [/^\/api\/same\/(L\d+)$/, m => R.sameLemma(m[1])],
  [/^\/api\/descendants\/(L\d+)$/, (m, q) => R.descendants(m[1], q)],
  [/^\/api\/neighbors\/(L\d+)$/, m => R.neighbors(m[1])],
  [/^\/api\/etymology\/(L\d+)$/, (m, q) => R.etymology(m[1], q)],
];

// Proxy targets for the wizard. With an OAuth 1.0a session each call is signed here with the user's token;
// otherwise a browser OAuth 2 token (if any) is forwarded as it came.
const PROXY = { "/proxy/wd": "https://www.wikidata.org/w/api.php", "/proxy/commons": "https://commons.wikimedia.org/w/api.php", "/proxy/sparql": "https://query.wikidata.org/sparql", "/proxy/wikt": "https://bn.wiktionary.org/w/api.php", "/proxy/books": "https://www.googleapis.com/books/v1/volumes" }; // books: through here, so visitors' IPs never reach Google

function send(res, status, body, type = "application/json; charset=utf-8", extra = {}) {
  res.writeHead(status, { "Content-Type": type, "X-Content-Type-Options": "nosniff", ...extra });
  res.end(body);
}
// Every script, stylesheet and font a page links gets ?v=<its modification time>. A new upload therefore has a
// new address, so neither the browser nor Cloudflare can hand out the old copy, and versioned files may be
// cached for a year (below).
function stamp(html) {
  return html.replace(/\b(src|href)="((?:\.\.\/)?(?:js|css|fonts|lib)\/[^"?#]+)"/g, (m, attr, ref) => {
    const f = ref.startsWith("../lib/") || ref.startsWith("lib/") ? path.join(LIB, ref.replace(/^(\.\.\/)?lib\//, "")) : path.join(PUB, ref.replace(/^\.\.\//, ""));
    try { return `${attr}="${ref}?v=${fs.statSync(f).mtimeMs.toString(36).replace(".", "")}"`; } catch (e) { return m; }
  });
}
// Browsers must re-check every file on each load (no-cache) and get a quick 304 when it is unchanged,
// so a code update is never hidden behind a stale cached copy.
function sendFile(res, file, transform, req) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, "Not found", "text/plain; charset=utf-8");
    const lastMod = st.mtime.toUTCString();
    // HTML is personalised (login state), so it is always sent; other files can be answered with 304.
    if (!transform && req && req.headers["if-modified-since"] === lastMod) { res.writeHead(304, { "Cache-Control": "no-cache", "Last-Modified": lastMod }); return res.end(); }
    fs.readFile(file, (err2, buf) => {
      if (err2) return send(res, 404, "Not found", "text/plain; charset=utf-8");
      const ext = path.extname(file);
      const versioned = (req && /[?&]v=/.test(req.url || "")) || /\.(woff2?|ttf)$/.test(file); // fonts never change in place: cache them a year
      send(res, 200, transform ? transform(buf.toString("utf8")) : buf, MIME[ext] || "application/octet-stream", transform ? { "Cache-Control": "no-store" } : { "Cache-Control": versioned ? "public, max-age=31536000, immutable" : "no-cache", "Last-Modified": lastMod });
    });
  });
}
function readBody(req) {
  return new Promise((ok, fail) => { const parts = []; req.on("data", c => parts.push(c)); req.on("end", () => ok(Buffer.concat(parts))); req.on("error", fail); });
}
async function proxy(req, res, target, search) {
  const headers = { "User-Agent": CFG.userAgent, Accept: req.headers.accept || "application/json" };
  if (req.headers["content-type"]) headers["Content-Type"] = req.headers["content-type"];
  const body = req.method === "POST" ? await readBody(req) : undefined;
  // CORS flags only make sense from a browser; server-to-server they would make MediaWiki reject or anonymise the call.
  const q = new URLSearchParams(search); q.delete("origin"); q.delete("crossorigin");
  const full = target + (q.toString() ? "?" + q : "");
  const signed = target !== PROXY["/proxy/sparql"] && target !== PROXY["/proxy/books"] && OAUTH1.proxyAuth(req, req.method, full, headers["Content-Type"], body);
  if (signed) Object.assign(headers, signed);
  else if (target !== PROXY["/proxy/books"] && req.headers.authorization && !/server-session/.test(req.headers.authorization)) headers.Authorization = req.headers.authorization;
  let r = await fetch(full, { method: req.method, headers, body });
  let buf = Buffer.from(await r.arrayBuffer());
  // Reading never needs the login: if a read was refused for permissions, repeat it anonymously.
  if (req.method === "GET" && headers.Authorization && /"code":"(readapidenied|mwoauth-[a-z-]+)"/.test(buf.toString("utf8"))) {
    delete headers.Authorization;
    r = await fetch(full, { method: "GET", headers }); buf = Buffer.from(await r.arrayBuffer());
  }
  // A permission error on a call made with the user's login almost always means the OAuth consumer was
  // registered without editing grants: say so in Bengali instead of the raw API code.
  if (signed && /"code":"(readapidenied|permissiondenied|writeapidenied|mwoauth-[a-z-]+)"/.test(buf.toString("utf8"))) {
    try {
      const j = JSON.parse(buf.toString("utf8"));
      j.error.info = `আপনার লগ ইন দিয়ে এই কাজের অনুমতি নেই (${j.error.code})। OAuth consumer-টি সম্ভবত শুধু “User identity verification only” অনুমতিতে নিবন্ধিত। meta.wikimedia.org-এ নতুন consumer নিবন্ধন করুন — অনুমতি: Edit existing pages, Create, edit, and move pages, Upload new files — তারপর oauth.local.json-এ নতুন key/secret দিন।`;
      buf = Buffer.from(JSON.stringify(j));
    } catch (e) {}
  }
  send(res, r.status, buf, r.headers.get("content-type") || "application/json", { "Cache-Control": "no-store" });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const p = decodeURIComponent(url.pathname);
  try {
    // Login (OAuth 1.0a). Wikimedia returns to the consumer's registered callback with oauth_verifier + oauth_token;
    // whatever path that is, it is handled here.
    if (url.searchParams.has("oauth_verifier") && url.searchParams.has("oauth_token")) {
      const r = await OAUTH1.callback(req, res, url.searchParams); if (OAUTH1.loggedIn(req)) STORE.log(OAUTH1.userOf(req), "login");
      res.writeHead(302, { Location: r.redirect }); return res.end();
    }
    // Login must start on the same host the callback returns to (e.g. 127.0.0.1:5000, not localhost),
    // otherwise the browser comes back without its session cookie.
    // Paste-back login: the address Wikimedia sent the browser to (with oauth_verifier) is pasted on this site.
    if (p === "/auth/complete") {
      let q2; try { q2 = new URL(url.searchParams.get("u") || "").searchParams; } catch (e) { q2 = new URLSearchParams(); }
      if (!q2.get("oauth_verifier") || !q2.get("oauth_token")) return send(res, 400, JSON.stringify({ ok: false, error: "ঠিকানায় oauth_verifier পাওয়া যায়নি" }));
      const r = await OAUTH1.callback(req, res, q2);
      return send(res, 200, JSON.stringify({ ok: OAUTH1.loggedIn(req), user: OAUTH1.userOf(req), redirect: r.redirect }), undefined, { "Cache-Control": "no-store" });
    }
    if (p === "/auth/login" && url.searchParams.get("json") === "1") {
      const r = await OAUTH1.login(req, res, url.searchParams.get("back"));
      return send(res, r.redirect ? 200 : r.status || 500, JSON.stringify(r.redirect ? { url: r.redirect } : { error: r.error }), undefined, { "Cache-Control": "no-store" });
    }
    if (p === "/auth/login" && !OAUTH1.pasteBack && OAUTH1.publicUrl && req.headers.host !== new URL(OAUTH1.publicUrl).host) {
      res.writeHead(302, { Location: OAUTH1.publicUrl + "/auth/login" + url.search }); return res.end();
    }
    if (p === "/auth/callback") { res.writeHead(302, { Location: "/?login=failed" }); return res.end(); } // reached without oauth_verifier
    if (p === "/auth/login") {
      const r = await OAUTH1.login(req, res, url.searchParams.get("back"));
      if (r.redirect) { res.writeHead(302, { Location: r.redirect }); return res.end(); }
      return send(res, r.status || 500, `<!doctype html><meta charset="utf-8"><p style="font:16px sans-serif;padding:20px">লগ ইন করা যায়নি: ${String(r.error).replace(/[<&]/g, "")}</p><p style="font:16px sans-serif;padding:0 20px"><a href="/">ফিরে যান</a></p>`, "text/html; charset=utf-8");
    }
    if (p === "/auth/logout") { OAUTH1.logout(req, res); return send(res, 200, JSON.stringify({ ok: true })); }
    // Search engines
    if (p === "/robots.txt") return send(res, 200, SEO.robots(req), "text/plain; charset=utf-8", { "Cache-Control": "public, max-age=3600" });
    if (p === "/sitemap.xml") return send(res, 200, SEO.sitemap(req), "application/xml; charset=utf-8", { "Cache-Control": "public, max-age=3600" });
    if (p === "/auth/me") return send(res, 200, JSON.stringify({ user: OAUTH1.userOf(req), oauth1: OAUTH1.enabled, publicUrl: OAUTH1.publicUrl, callback: OAUTH1.callbackUrl, missing: OAUTH1.missing }), undefined, { "Cache-Control": "no-store" });
    if (PROXY[p]) {
      if (req.method !== "GET" && req.method !== "POST") return send(res, 405, JSON.stringify({ error: "method not allowed" }));
      return await proxy(req, res, PROXY[p], url.search);
    }
    // স্টুডিও লিব্রে storage (needs the Wikimedia login; same-site requests only for changes)
    if (p.startsWith("/store/")) {
      const user = OAUTH1.loggedIn(req) && OAUTH1.userOf(req);
      if (!user) return send(res, 401, JSON.stringify({ error: "login" }), undefined, { "Cache-Control": "no-store" });
      if (req.method !== "GET" && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) return send(res, 403, JSON.stringify({ error: "origin" }));
      const ok = o => send(res, 200, JSON.stringify(o), undefined, { "Cache-Control": "no-store" });
      try {
        if (p === "/store/clips" && req.method === "GET") return ok(await STORE.list(user));
        if (p === "/store/words") {
          if (req.method === "GET") return ok(await STORE.getWords(user));
          if (req.method === "PUT") return ok({ n: await STORE.putWords(user, JSON.parse((await readBody(req)).toString("utf8") || "[]")) });
        }
        if (p === "/store/source" && req.method === "PUT") { // just the dictionary source, without touching the other settings
          const v = JSON.parse((await readBody(req)).toString("utf8") || "{}").source; if (!/^(both|wd|wikt)$/.test(v)) throw new Error("bad source");
          const cur = STORE.getPrefs(user).data || {}; cur.source = v; return ok(STORE.putPrefs(user, cur)); }
        if (p === "/store/prefs") {
          if (req.method === "GET") return ok(STORE.getPrefs(user));
          if (req.method === "PUT") return ok(STORE.putPrefs(user, JSON.parse((await readBody(req)).toString("utf8") || "{}")));
        }
        if (p === "/store/speakers") { // shared speakers: the studio's list goes up, every speaker this account may use comes back
          if (req.method === "GET") return ok(STORE.speakersOf(user));
          if (req.method === "PUT") return ok(STORE.syncSpeakers(user, JSON.parse((await readBody(req)).toString("utf8") || "[]")));
          if (req.method === "POST") { const b = JSON.parse((await readBody(req)).toString("utf8") || "{}"); return ok(STORE.linkSpeaker(user, b.id, b.code)); }
        }
        const m = p.match(/^\/store\/clips\/([a-z0-9]+)$/i); // details only; audio is never stored here
        if (m && req.method === "PUT") { const b = JSON.parse((await readBody(req)).toString("utf8") || "{}"), was = (STORE.list(user).find(c => c.id === m[1]) || {}).status;
          const r = STORE.putMeta(user, m[1], b); if (r.status === "done" && was !== "done") STORE.log(user, "clip.upload", r.file || r.word); return ok(r); }
        if (m && req.method === "DELETE") { await STORE.remove(user, m[1]); return ok({ ok: true }); }
      } catch (e) { return send(res, 400, JSON.stringify({ error: e.message })); }
      return send(res, 404, JSON.stringify({ error: "not found" }));
    }
    if (p.startsWith("/api/")) {
      if (req.method !== "GET") return send(res, 405, JSON.stringify({ error: "method not allowed" }));
      const q = Object.fromEntries(url.searchParams);
      let out;
      if (API[p]) out = await API[p](q);
      else { const hit = API_RX.map(([rx, fn]) => [p.match(rx), fn]).find(([m]) => m); if (!hit) return send(res, 404, JSON.stringify({ error: "not found" })); out = await hit[1](hit[0], q); }
      // Random answers must never be reused from a cache; everything else may be kept for a minute.
      return send(res, 200, JSON.stringify(out), undefined, { "Cache-Control": p === "/api/random" || p.startsWith("/api/wikt/") ? "no-store" : "public, max-age=60" });
    }
    const user = OAUTH1.loggedIn(req) && OAUTH1.userOf(req);
    if (await PANEL.handle(req, res, url, user, readBody, h => stamp(translate(req, rename(nodeFlag(req)(h)))))) return;
    const moved = cleanRedirect(p, url.search);
    if (moved) { res.writeHead(301, { Location: moved }); return res.end(); }
    // Every page learns it runs behind this server (clean links; the wizard routes its Wikidata calls through /proxy).
    for (const [rx, file] of CLEAN) { const m = p.match(rx); if (m) {
      const name = typeof file === "function" ? file(m) : file;
      req.lxUi = langOf(req); const ns = await SSR.noscript(name, m, url, STORE.site(), dictOf(req)); // the page's content for browsers without JavaScript
      return sendFile(res, path.join(PUB, name), h => stamp(translate(req, rename(SEO.apply(nodeFlag(req)(h), req, name, m)).replace(/<body[^>]*>/, b => b + ns)))); } }
    // Only the reader engine files are shared with browsers (not oauth1.js and other server code).
    // a site language's dictionary is made here (lib/uidata.js), not read from a file
    { const m = p.match(/^\/lib\/lang\/([a-z]{2,3})\.ui\.js$/);
      if (m && UI_CODES.includes(m[1]) && m[1] !== "bn") { await UIDATA.ready(m[1]).catch(() => {});
        return send(res, 200, `(window.LX = window.LX || {}).ui = ${JSON.stringify(UIDATA.dict(m[1])).replace(/</g, "\\u003c")};`, "application/javascript; charset=utf-8", { "Cache-Control": "public, max-age=3600" }); } }
    // every dictionary-language pack in one file (the pages load this instead of one script per language)
    if (p === "/lib/lang/all.js") return send(res, 200, LANG_BUNDLE(), "application/javascript; charset=utf-8", { "Cache-Control": "public, max-age=3600" });
    if (/^\/lib\/((config|wikidata|lexindex|reader|wiktparse|i18n)|lang\/[a-z]{2,3})\.js$/.test(p)) return sendFile(res, path.join(LIB, p.slice(5)), null, req);
    if (p.startsWith("/lib/")) return send(res, 404, "Not found", "text/plain; charset=utf-8");
    const file = path.normalize(path.join(PUB, p));
    if (!file.startsWith(PUB)) return send(res, 403, "Forbidden", "text/plain; charset=utf-8");
    return sendFile(res, file, null, req);
  } catch (e) {
    console.error(req.url, e.message);
    send(res, e.status || 502, JSON.stringify({ error: e.message }));
  }
});

server.listen(PORT, () => {
  console.log(`Lexeme running at ${OAUTH1.publicUrl || "http://localhost:" + PORT}`);
  if (OAUTH1.enabled) console.log(`OAuth login: callback ${OAUTH1.callbackUrl} — open the site at ${OAUTH1.publicUrl || "the consumer's callback host"}`);
  // Build (or load from cache/) the local word index of every language right away, so searches are instant.
  const IX = require("./lib/lexindex");
  { const d = CFG.languages.find(l => l.code === CFG.defaultLang); if (d) IX.get(d.qid); } // only the default language at start; the others load when first used (lib/lexindex.js keeps a few)
});
