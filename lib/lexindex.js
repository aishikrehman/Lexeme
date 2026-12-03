"use strict";
(function () {
// Local word index per language: every lexeme's lemma, category and bn/en definitions, plus every
// inflected form. Built from three parallel SPARQL queries (~3 s), kept for 12 h and refreshed in the
// background. Node keeps it in memory + cache/*.json; the browser keeps it in IndexedDB.
// With the index, search / browse / lists / counts / prev-next run locally in milliseconds.
const isNode = typeof window === "undefined";
const W = isNode ? require("./wikidata") : LX.wd;
const CFG = isNode ? require("./config") : LX.config;
// a word's definitions in its own language first (an English word's English ones), else English, else Bengali
const codeOf = lang => (CFG.languages.find(l => l.qid === lang) || {}).code || "bn";
const primary = (r, code) => (code !== "en" && code !== "bn" && r.own?.length ? r.own : code === "en" ? (r.en.length ? r.en : r.bn) : (r.bn.length ? r.bn : r.en));
// Rows are kept small (125 000 English words must fit a 512 MB server): one shared empty list, a form count
// instead of the form IDs, definitions joined only when searched (defsOf).
const NONE = Object.freeze([]);
const defsOf = r => (r.own.length ? r.own.concat(r.bn, r.en) : r.bn.length && r.en.length ? r.bn.concat(r.en) : r.bn.length ? r.bn : r.en);
const VERSION = 3; // 3: definitions in the word’s own language (own)
const MAX_AGE = 12 * 60 * 60e3;

const store = isNode ? (() => {
  // kept in the data folder (outside the code), so a restart or a new Toolforge build starts with it ready
  const fs = require("fs"), path = require("path"); const dir = require("./datadir").file("cache");
  return {
    async get(k) { try { return JSON.parse(await fs.promises.readFile(path.join(dir, k + ".json"), "utf8")); } catch (e) { return null; } },
    async set(k, v) { try { await fs.promises.mkdir(dir, { recursive: true }); await fs.promises.writeFile(path.join(dir, k + ".json"), JSON.stringify(v)); } catch (e) {} },
  };
})() : {
  db: null,
  open() { return (this.db = this.db || new Promise((ok, no) => { const r = indexedDB.open("lexeme-index", 1); r.onupgradeneeded = () => r.result.createObjectStore("idx"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); })); },
  async get(k) { try { const db = await this.open(); return await new Promise(ok => { const q = db.transaction("idx").objectStore("idx").get(k); q.onsuccess = () => ok(q.result || null); q.onerror = () => ok(null); }); } catch (e) { return null; } },
  async set(k, v) { try { const db = await this.open(); db.transaction("idx", "readwrite").objectStore("idx").put(v, k); } catch (e) {} },
};

// A query's rows as arrays of plain values, read from tab-separated output: for 100 000+ rows it is a fraction
// of the JSON (which also stayed in the request cache), so building a big index needs far less memory.
async function rows(query) {
  const r = await fetch(`${CFG.sparql}?query=${encodeURIComponent(query)}`, { headers: { Accept: "text/tab-separated-values", ...(isNode ? { "User-Agent": CFG.userAgent } : {}) } });
  if (!r.ok) throw new Error("SPARQL " + r.status);
  const val = c => { if (c[0] === "<") return c.slice(1, -1).replace(/^.*\/entity\//, ""); const m = c.match(/^"((?:[^"\\]|\\.)*)"/); return m ? m[1].replace(/\\(.)/g, (_, x) => ({ t: "\t", n: "\n", r: "\r" })[x] ?? x) : c; };
  const out = [], text = await r.text(); let i = text.indexOf("\n") + 1;
  while (i > 0 && i < text.length) { let j = text.indexOf("\n", i); if (j < 0) j = text.length; if (j > i) out.push(text.slice(i, j).split("\t").map(val)); i = j + 1; }
  return out;
}
async function fetchRaw(lang) {
  const own = codeOf(lang); // definitions in the word's own language too (a Hindi word's Hindi ones)
  const [L, D, F] = await Promise.all([
    rows(`SELECT ?l ?lemma ?cat WHERE { ?l dct:language wd:${lang} ; wikibase:lemma ?lemma ; wikibase:lexicalCategory ?cat }`),
    rows(`SELECT ?l (LANG(?d) AS ?dl) ?d WHERE { ?l dct:language wd:${lang} ; ontolex:sense/skos:definition ?d . FILTER(LANG(?d) IN ("bn","en","${own}")) }`),
    rows(`SELECT ?f ?rep WHERE { ?l dct:language wd:${lang} ; ontolex:lexicalForm ?f . ?f ontolex:representation ?rep }`),
  ]);
  const raw = { v: VERSION, t: Date.now(), lang, L, D, F };
  // Labels of every category (and the language) travel with the index, so lists need no extra request.
  raw.labels = await W.labelsFor([...new Set(raw.L.map(x => x[2]))].concat(lang)).catch(() => ({}));
  return raw;
}

function prepare(raw) {
  const byId = new Map();
  for (const [id, lemma, cat] of raw.L) {
    const r = byId.get(id);
    if (r) { if (!r.lemmas.includes(lemma)) r.lemmas.push(lemma); }
    else byId.set(id, { id, lemmas: [lemma], category: cat, bn: NONE, en: NONE, own: NONE, nf: 0 });
  }
  for (const [id, dl, d] of raw.D) { const r = byId.get(id); if (!r) continue; const k = dl === "bn" ? "bn" : dl === "en" ? "en" : "own"; if (r[k] === NONE) r[k] = []; r[k].push(d); }
  const forms = new Map(); // representation → [form id]
  for (const [fid, rep] of raw.F) {
    (forms.get(rep) || forms.set(rep, []).get(rep)).push(fid);
    const r = byId.get(fid.split("-")[0]); if (r) r.nf++;
  }
  const list = [...byId.values()];
  const code = codeOf(raw.lang);
  for (const r of list) { r.lemma = r.lemmas.join(" / "); r.prim = primary(r, code); r.gloss = r.prim[0] || ""; }
  // Alphabetical ignoring capitals (English "Apple" next to "apple"), then code-unit order as SPARQL sorts.
  const key = r => r.lemmas[0].toLowerCase();
  list.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : a.lemmas[0] < b.lemmas[0] ? -1 : a.lemmas[0] > b.lemmas[0] ? 1 : a.id.localeCompare(b.id)));
  list.forEach((r, i) => (r.pos = i));
  const byLemma = new Map();
  for (const r of list) for (const l of r.lemmas) (byLemma.get(l) || byLemma.set(l, []).get(l)).push(r);
  return { lang: raw.lang, t: raw.t, list, byId, forms, byLemma, labels: raw.labels || {} };
}

const mem = {}; // lang → { ready, building, used }
// Only a few languages stay in memory (the server has little): the default one always, then the ones used most
// recently. A dropped one is read back from the disk cache when someone needs it again (a second or two).
const MAX = (isNode && +process.env.LX_MAX_INDEXES) || CFG.maxIndexes || 3;
const DEF_Q = () => (CFG.languages.find(l => l.code === CFG.defaultLang) || {}).qid;
function evict() {
  const live = Object.entries(mem).filter(([q, m]) => m.ready && !m.building && q !== DEF_Q()).sort((a, b) => b[1].used - a[1].used);
  for (const [, m] of live.slice(Math.max(0, MAX - 1))) m.ready = null;
}
async function load(lang, m) {
  if (!m.ready) {
    const raw = await store.get("idx-" + lang);
    if (raw && raw.v === VERSION) { m.ready = prepare(raw); if (Date.now() - raw.t < MAX_AGE) return; }
  }
  const raw = await fetchRaw(lang);
  m.ready = prepare(raw);
  store.set("idx-" + lang, raw);
}
// The index if it is ready (else null); starts loading / refreshing it in the background either way.
function get(lang) {
  if (!/^Q\d+$/.test(lang || "")) return null;
  // a language too big to keep (its pack says index: false) is always read live from Wikidata
  if (CFG.languages.find(l => l.qid === lang)?.index === false) return null;
  const m = (mem[lang] = mem[lang] || { ready: null, building: null, used: 0 }); m.used = Date.now();
  if (!m.building && (!m.ready || Date.now() - m.ready.t > MAX_AGE)) m.building = load(lang, m).catch(e => { console.warn("index", lang, e.message); }).finally(() => { m.building = null; evict(); });
  return m.ready;
}
// The index only if already in memory — never starts a download.
const peek = lang => { const m = mem[lang]; if (m?.ready) m.used = Date.now(); return m?.ready || null; };
// Wait (up to `ms`) for the index; resolves to it or null.
async function ready(lang, ms = 0) {
  const ix = get(lang); if (ix || !ms) return ix;
  const m = mem[lang];
  await Promise.race([m.building, new Promise(r => setTimeout(r, ms))]);
  return m.ready;
}
// Keep the index current after an edit: replace one lexeme's row from its fresh entity.
function patch(e) {
  const ix = mem[e.language]?.ready; if (!ix) return;
  const old = ix.byId.get(e.id);
  const val = o => Object.values(o || {}).map(x => x.value);
  const lemmas = val(e.lemmas);
  const senses = e.senses || [];
  const r = old || { id: e.id, nf: 0, pos: ix.list.length };
  Object.assign(r, { lemmas, lemma: lemmas.join(" / "), category: e.lexicalCategory,
    bn: senses.map(s => s.glosses?.bn?.value).filter(Boolean), en: senses.map(s => s.glosses?.en?.value).filter(Boolean),
    own: /^(bn|en)$/.test(codeOf(e.language)) ? [] : senses.map(s => s.glosses?.[codeOf(e.language)]?.value).filter(Boolean) });
  r.prim = primary(r, codeOf(e.language)); r.gloss = r.prim[0] || "";
  for (const f of e.forms || []) for (const rep of val(f.representations)) { const a = ix.forms.get(rep) || ix.forms.set(rep, []).get(rep); if (!a.includes(f.id)) a.push(f.id); }
  r.nf = (e.forms || []).length;
  if (!old) { ix.byId.set(e.id, r); ix.list.push(r); }
  for (const l of lemmas) { const a = ix.byLemma.get(l) || ix.byLemma.set(l, []).get(l); if (!a.includes(r)) a.push(r); }
}

const __exp = { get, peek, ready, patch, defsOf };
if (typeof module !== "undefined" && module.exports) module.exports = __exp; else (window.LX = window.LX || {}).index = __exp;
})();
