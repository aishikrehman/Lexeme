#!/usr/bin/env node
"use strict";
// Which interface texts can be translated from data instead of by hand? Writes lib/lang/data-keys.json:
//   Bengali text → "Q123" / "P5191"           a name the code ties to that Wikidata ID (its label, any language)
//   Bengali text → "mw:key|map|head|tail"      a MediaWiki interface message with the same (or nearly the same)
//                                             English, translated on translatewiki.net into hundreds of languages
//   Bengali text → "q:Q123|head|tail"          a Wikidata item whose English label is the text (a near word)
// head/tail: marks our text has around the words (“+ ”, “:”, “…”, “ →”). map: which $n is which {n}.
// The server fetches them in the visitor's language (lib/uidata.js); what none of these cover is translated
// by hand in lib/lang/<code>.ui.js, else shown in English. Run again after texts change: node tools/i18n-data.js
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const en = require(path.join(ROOT, "lib/lang/en.ui.js"));
const UA = { "User-Agent": "Lexeme-i18n/1.0 (https://lexeme.toolforge.org)" };
const SRC = ["public/js", "public", "lib"].flatMap(d => fs.readdirSync(path.join(ROOT, d)).filter(f => /\.(js|html)$/.test(f)).map(f => path.join(ROOT, d, f)));
const src = SRC.map(f => fs.readFileSync(f, "utf8")).join("\n");
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const getJson = async url => (await fetch(url, { headers: UA })).json();

// our English split into marks around + the words: "+ Add a form…" → ["+ ", "Add a form", "…"]
const MARK = "[\\s+＋•·:;,.…!?→←↗⇄✓✗✎⚠🎙🔊▶()\\-–—]";
const split = v => { const m = v.match(new RegExp(`^(${MARK}*)([\\s\\S]*?)(${MARK}*)$`, "u")); return m ? [m[1], m[2], m[3]] : ["", v, ""]; };
// words compared loosely: case, plural -s, spaces and quotes aside; run-time values as #
const norm = s => String(s).toLowerCase().replace(/[“”"'‘’]/g, "").replace(/\s+/g, " ").trim().replace(/\b(\w{3,})s\b/g, "$1");

// 1) names next to their ID: `P5191: "…"`, `["Q123", "…"]`, `{ qid: "Q123", en: "…", bn: "…" }`
const ids = {};
for (const k of Object.keys(en)) {
  if (/\{\d+\}/.test(k) || k.length > 45 || /[?।!]|: /.test(k)) continue;
  const q = esc(JSON.stringify(k));
  const m = src.match(new RegExp(`\\b([QP]\\d+)"?\\s*[:,]\\s*${q}`)) ||
    src.match(new RegExp(`qid: "([QP]\\d+)"[^\\n{}]{0,120}?\\bbn: ${q}`)) ||
    src.match(new RegExp(`${q}\\s*,\\s*"([QP]\\d+)"`));
  if (m) ids[k] = m[1];
}

// 2) MediaWiki messages, plain or with $1 … (PLURAL reduced to its general form)
const plain = c => c.replace(/\{\{PLURAL:\$\d+\|([^{}]*)\}\}/gi, (_, f) => f.split("|").pop()).replace(/\{\{GENDER:[^{}]*\|([^{}|]*)[^{}]*\}\}/gi, "$1");
async function messages(done) {
  const j = await getJson("https://www.wikidata.org/w/api.php?action=query&meta=allmessages&amlang=en&format=json&formatversion=2");
  // core and Wikibase wording first; admin tools and tests are the wrong context
  const rank = n => (/^(wikibase|wikibaselexeme|datatypes|upload|mwe-upwiz)-/.test(n) ? 0 : /^[a-z]+$/.test(n) ? 1 : 2);
  const byText = new Map();
  for (const m of j.query.allmessages.sort((a, b) => rank(a.name) - rank(b.name))) {
    if (!m.content || m.content.length > 90 || /test|^(abusefilter|checkuser|securepoll|centralnotice|growthexperiments|campaignevents|communityrequests|donate|articleguidance|oathauth|globalblocking)-/.test(m.name)) continue;
    const c = plain(m.content);
    if (/[{}<[\]]/.test(c)) continue; // other wikitext or HTML: not a plain text
    const order = [...c.matchAll(/\$(\d+)/g)].map(x => +x[1]);
    const [mh, mw, mt] = split(c.replace(/\$\d+/g, "#")), t = norm(mw);
    if (t && !byText.has(t)) byText.set(t, { name: m.name, order, mh: mh.replace(/#/g, "").trim(), mt: mt.replace(/#/g, "").trim() });
  }
  const out = {};
  for (const [k, v] of Object.entries(en)) {
    if (done[k]) continue;
    if (!split(v.replace(/\{\d+\}/g, ""))[1]) continue; // nothing but a value
    const ours = [...v.matchAll(/\{(\d+)\}/g)].map(x => +x[1]);
    const [head, words, tail] = split(v.replace(/\{\d+\}/g, "#"));
    const hit = byText.get(norm(words));
    if (!hit || hit.order.length !== ours.length) continue;
    // i-th $n in the message ↔ i-th {n} in our English
    const map = hit.order.map((n, i) => `${n}=${ours[i]}`).join(",");
    // our marks around it, unless the message has the same ones itself (“← Previous page” already has its arrow)
    const h = head.replace(/#/g, ""), t = tail.replace(/#/g, "");
    out[k] = ["mw:" + hit.name, map, h.trim() === hit.mh ? "" : h, t.trim() === hit.mt ? "" : t].join("|");
  }
  return out;
}

// 3) short names: a Wikidata item labelled exactly so in English (not a film, song, person, place …)
const NOT = /film|album|song|single|band|novel|book by|television|tv series|episode|video game|magazine|newspaper|family name|given name|surname|disambiguation|village|city|town|commune|river|mountain|company|software|record label|play by|painting|species|genus|asteroid|wikimedia|journal|scientific article|character|musician|rapper|footballer/i;
async function items(done) {
  const out = {};
  const todo = Object.entries(en).filter(([k, v]) => !done[k] && !/\{\d+\}/.test(k)).map(([k, v]) => [k, ...split(v)]).filter(([, , w]) => w && w.split(" ").length <= 3 && /^[A-Za-z][A-Za-z \-']*$/.test(w));
  // words checked by hand and found to land on the wrong thing
  const WRONG = /^(account|area|reverse|reversed|bulk|song|nothing|vocals|key|keyboard)$/i;
  for (const [k, head, words, tail] of todo) {
    // questions, sentences and verb phrases are not names
    if (/[?.]/.test(tail) || WRONG.test(words) || /^(add|remove|delete|show|hide|open|close|save|load|make|create|choose|use|get|set|try|go|see|undo|redo|play|stop|record|search|find|edit|copy|paste|with|from|to|for|in|on|by)\b/i.test(words)) continue;
    const j = await getJson(`https://www.wikidata.org/w/api.php?action=wbsearchentities&search=${encodeURIComponent(words)}&language=en&uselang=en&type=item&limit=7&format=json`).catch(() => null);
    // an established item (not one made in the last couple of years) with a description of what it is
    const hit = (j?.search || []).find(r => r.label && r.label.toLowerCase() === words.toLowerCase() && r.description && !NOT.test(r.description) && +r.id.slice(1) < 125000000);
    if (hit) out[k] = ["q:" + hit.id, head, tail].join("|");
    await new Promise(r => setTimeout(r, 120));
  }
  return out;
}

(async () => {
  const mw = await messages(ids);
  const q = await items({ ...ids, ...mw });
  const all = { ...q, ...mw, ...ids };
  const sorted = Object.fromEntries(Object.keys(all).sort().map(k => [k, all[k]]));
  fs.writeFileSync(path.join(ROOT, "lib/lang/data-keys.json"), JSON.stringify(sorted, null, 1) + "\n");
  console.log(`${Object.keys(ids).length} Wikidata names, ${Object.keys(mw).length} MediaWiki messages, ${Object.keys(q).length} near-word items — ${Object.keys(all).length} of ${Object.keys(en).length} texts`);
})();
