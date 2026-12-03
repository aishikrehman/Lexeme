"use strict";
// A site language made from data, so a new one needs as little hand translation as possible:
//   1. names tied to a Wikidata ID (properties, grammatical features, word classes …) → their Wikidata label
//   2. texts MediaWiki also has (Search, Upload, “{0} results” …) → that message, as translated on translatewiki.net
//   3. other short names → the label of a Wikidata item with the same English name (a near word)
//   4. everything else → lib/lang/<code>.ui.js (translated by hand), else English (lib/lang/en.ui.js)
// Which text is which comes from lib/lang/data-keys.json (made by tools/i18n-data.js). Results are kept in the
// data folder for a week.
const fs = require("fs"), path = require("path");
const W = require("./wikidata");
const CFG = require("./config");
const KEYS = require("./lang/data-keys.json");
const DIR = require("./datadir").file("cache");
const WEEK = 7 * 24 * 3600e3;

const handFile = code => { try { return require("./lang/" + code + ".ui"); } catch (e) { return {}; } };
const NAMES_EN = () => Object.fromEntries([...CFG.categories, ...Object.values(CFG.features || {}), ...CFG.languages].filter(x => x.bn && x.en).map(x => [x.bn, x.en]));
// PLURAL/GENDER reduced to the general (last) form: a message here has no number to choose by
const plain = c => String(c).replace(/\{\{PLURAL:\$\d+\|([^{}]*)\}\}/gi, (_, f) => f.split("|").pop()).replace(/\{\{GENDER:[^{}]*\|([^{}|]*)[^{}]*\}\}/gi, "$1");

async function fetchData(code) {
  const vals = Object.values(KEYS);
  const ids = [...new Set(vals.map(v => (v.match(/^(?:q:)?([QP]\d+)/) || [])[1]).filter(Boolean))];
  const msgs = [...new Set(vals.filter(v => v.startsWith("mw:")).map(v => v.slice(3).split("|")[0]))];
  const labels = {}, messages = {};
  for (let i = 0; i < ids.length; i += 50) {
    const j = await W.api({ action: "wbgetentities", ids: ids.slice(i, i + 50).join("|"), props: "labels", languages: code });
    for (const [id, e] of Object.entries(j.entities || {})) { const l = e.labels?.[code]; if (l) labels[id] = l.value; }
  }
  const get = async (names, lang) => {
    const out = {};
    for (let i = 0; i < names.length; i += 50) {
      const j = await W.api({ action: "query", meta: "allmessages", ammessages: names.slice(i, i + 50).join("|"), amlang: lang });
      for (const m of j.query?.allmessages || []) if (m.content != null && !m.missing) out[m.name] = plain(m.content);
    }
    return out;
  };
  const mine = await get(msgs, code), english = code === "en" ? {} : await get(msgs, "en");
  // a message nobody has translated comes back in English: leave it to the hand file / English fallback
  for (const [n, c] of Object.entries(mine)) if (!/[{}<]/.test(c) && c !== english[n]) messages[n] = c;
  return { t: Date.now(), labels, messages };
}

const mem = {};
// The data part of a language, from the disk cache or Wikidata (null until it is there; it refreshes itself).
function data(code) {
  const m = (mem[code] = mem[code] || { val: null, busy: null, ver: 0 });
  if (!m.busy && (!m.val || Date.now() - m.val.t > WEEK)) {
    const f = path.join(DIR, `ui-${code}.json`);
    m.busy = (async () => {
      if (!m.val) { try { m.val = JSON.parse(await fs.promises.readFile(f, "utf8")); m.ver++; if (Date.now() - m.val.t < WEEK) return; } catch (e) {} }
      const v = await fetchData(code); m.val = v; m.ver++;
      await fs.promises.mkdir(DIR, { recursive: true }); await fs.promises.writeFile(f, JSON.stringify(v));
    })().catch(e => console.warn("ui data", code, e.message)).finally(() => { m.busy = null; });
  }
  return m.val;
}
const ready = async code => { data(code); await mem[code].busy; return mem[code].val; };

// The whole dictionary for a site language: Bengali text → text in that language.
function dict(code) {
  const en = handFile("en");
  if (code === "en") return { ...NAMES_EN(), ...en };
  const d = data(code) || { labels: {}, messages: {} };
  const out = { ...en }; // English where nothing better is known
  for (const [bn, key] of Object.entries(KEYS)) {
    // Wikidata labels are lower case; as a heading or button (English starts with a capital) start with one too
    const cap = l => (/^[^\p{L}]*\p{Lu}/u.test(en[bn] || "") ? l.charAt(0).toLocaleUpperCase(code) + l.slice(1) : l);
    if (/^[QP]\d+$/.test(key)) { if (d.labels[key]) out[bn] = cap(d.labels[key]); continue; }
    if (key.startsWith("q:")) { const [id, head = "", tail = ""] = key.slice(2).split("|"); if (d.labels[id]) out[bn] = head + cap(d.labels[id]) + tail; continue; }
    // mw:name|$n=n,…|head|tail — the message with our {n} in place of its $n, inside our marks
    const [name, map = "", head = "", tail = ""] = key.slice(3).split("|"); const msg = d.messages[name]; if (!msg) continue;
    const to = Object.fromEntries(map.split(",").filter(Boolean).map(x => x.split("=")));
    out[bn] = head + msg.replace(/\$(\d+)/g, (m, n) => (to[n] != null ? "{" + to[n] + "}" : m)) + tail;
  }
  return { ...out, ...handFile(code) };
}
// changes when the data part arrives, so callers can rebuild what they compiled
const version = code => mem[code]?.ver || 0;
// which texts a language still needs by hand (tools/i18n.js uses it)
const needsHand = code => { const d = dict(code), en = handFile("en"), hand = handFile(code); return Object.keys(en).filter(k => d[k] === en[k] && !hand[k]); };

module.exports = { dict, data, ready, version, needsHand };
