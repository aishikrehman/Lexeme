#!/usr/bin/env node
"use strict";
// Make the lemma-language packs (lib/lang/<code>.js) from Wikidata, so nothing about a language is typed by hand:
//   names          — the language item's labels in English, Bengali and the language itself
//   iso3           — its ISO 639-3 code (P220)
//   letters        — the first letters its lemmas really start with (none for scripts with thousands of them)
//   example        — its word for "water" (the lexeme whose sense is Q283), else its first noun
//   index: false   — too many lexemes to keep in the server's memory: read live from Wikidata instead
// Only the list below — each language's code (as Wikidata writes its lemmas) and item — is chosen by hand.
// English and Bengali keep their hand-made packs. Run: node tools/langpacks.js   (then restart the server)
const fs = require("fs"), path = require("path");
const OUT = path.join(__dirname, "..", "lib", "lang");
const WANT = [
  // South Asia. Hindi and Urdu are one language on Wikidata (Hindustani), each lexeme with both spellings.
  ["hi", "Q11051"], ["as", "Q29401"], ["or", "Q33810"], ["pa", "Q58635"], ["ta", "Q5885"], ["te", "Q8097"],
  ["ml", "Q36236"], ["mr", "Q1571"], ["gu", "Q5137"], ["kn", "Q33673"], ["ne", "Q33823"], ["sa", "Q11059"],
  // world
  ["es", "Q1321"], ["fr", "Q150"], ["de", "Q188"], ["ru", "Q7737"], ["ar", "Q13955"], ["zh", "Q727694"], ["ja", "Q5287"], ["pt", "Q5146"],
];
const MAX_INDEX = 150000; // above this many lexemes a language is read live (the English index is ~125 000 → ~125 MB)
const UA = { "User-Agent": "Lexeme-langpacks/1.0 (https://lexeme.toolforge.org)" };

async function sparql(q, retry = 1) {
  const r = await fetch("https://query.wikidata.org/sparql?query=" + encodeURIComponent(q), { headers: { ...UA, Accept: "application/sparql-results+json" }, signal: AbortSignal.timeout(90e3) })
    .catch(e => ({ ok: false, status: e.name }));
  if (!r.ok) { if (retry) { await new Promise(x => setTimeout(x, 5000)); return sparql(q, retry - 1); } throw new Error("SPARQL " + r.status); }
  return (await r.json()).results.bindings.map(b => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, v.value])));
}
async function item(qid, code) {
  const u = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${qid}&props=labels|claims&languages=en|bn|${code}&format=json`;
  return (await (await fetch(u, { headers: UA })).json()).entities[qid];
}

async function pack(code, qid) {
  const e = await item(qid, code);
  const label = l => e.labels?.[l]?.value || "";
  const iso3 = e.claims?.P220?.[0]?.mainsnak?.datavalue?.value || "";
  const [count] = await sparql(`SELECT (COUNT(*) AS ?n) WHERE { ?l dct:language wd:${qid} }`);
  const n = +count.n;
  // first letters of the lemmas written in this code (Hindustani: the Devanagari ones for "hi"); too slow for the biggest
  const firsts = n > MAX_INDEX ? [] : await sparql(`SELECT ?c (COUNT(*) AS ?n) WHERE { ?l dct:language wd:${qid} ; wikibase:lemma ?lemma . FILTER(LANG(?lemma) = "${code}" || STRSTARTS(LANG(?lemma), "${code}-")) BIND(UCASE(SUBSTR(STR(?lemma), 1, 1)) AS ?c) } GROUP BY ?c`).catch(() => []);
  const total = firsts.reduce((a, x) => a + +x.n, 0);
  let letters = firsts.filter(x => /^\p{L}$/u.test(x.c) && +x.n >= Math.max(2, total * 0.002)).map(x => x.c);
  // only the language's main script (Tamil has a few Arabic-script Arwi spellings, for one)
  const SCRIPTS = ["Latin", "Cyrillic", "Greek", "Arabic", "Hebrew", "Devanagari", "Bengali", "Gurmukhi", "Gujarati", "Oriya", "Tamil", "Telugu", "Kannada", "Malayalam", "Han", "Hiragana", "Katakana"];
  const scriptOf = c => SCRIPTS.find(s => new RegExp(`\\p{Script=${s}}`, "u").test(c)) || "";
  const weight = {}; for (const x of firsts) weight[scriptOf(x.c)] = (weight[scriptOf(x.c)] || 0) + +x.n;
  const main = Object.keys(weight).sort((a, b) => weight[b] - weight[a])[0];
  letters = letters.filter(c => scriptOf(c) === main);
  letters.sort(new Intl.Collator(code).compare);
  if (letters.length > 60 || letters.some(c => /\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}/u.test(c))) letters = []; // Chinese, Japanese: no letter bar
  // water, else fire, sun, house, mother, dog — whichever the language's lexemes are linked to first
  const ex = (await sparql(`SELECT ?lemma WHERE { VALUES (?item ?rank) { (wd:Q283 1) (wd:Q3196 2) (wd:Q525 3) (wd:Q3947 4) (wd:Q7560 5) (wd:Q144 6) }
      ?l dct:language wd:${qid} ; wikibase:lemma ?lemma ; ontolex:sense/wdt:P5137 ?item . FILTER(LANG(?lemma) = "${code}" || STRSTARTS(LANG(?lemma), "${code}-")) } ORDER BY ?rank STRLEN(?lemma) LIMIT 1`).catch(() => []))[0] ||
    (await sparql(`SELECT ?lemma WHERE { ?l dct:language wd:${qid} ; wikibase:lemma ?lemma ; wikibase:lexicalCategory wd:Q1084 . FILTER(LANG(?lemma) = "${code}" || STRSTARTS(LANG(?lemma), "${code}-")) } LIMIT 1`).catch(() => []))[0];
  const native = label(code) || label("en");
  return { code, qid, iso3, en: label("en"), bn: label("bn") || label("en"), native: native.charAt(0).toLocaleUpperCase(code) + native.slice(1),
    letters, collate: code, wikt: null, templates: false, example: ex?.lemma || "", count: n, ...(n > MAX_INDEX ? { index: false } : {}) };
}

const file = p => `"use strict";
// Language pack: ${p.en} — made from Wikidata by tools/langpacks.js (${p.count} lexemes then). Do not edit by hand:
// change the data on Wikidata, or the list in the tool, and run it again.
(function () {
const pack = ${JSON.stringify(p, null, 1).replace(/\n\s*/g, " ")};
if (typeof module !== "undefined" && module.exports) module.exports = pack;
else ((window.LX = window.LX || {}).langs = window.LX.langs || {})[pack.code] = pack;
})();
`;

// node tools/langpacks.js          makes the packs not made yet
// node tools/langpacks.js es de    makes these again
const REDO = process.argv.slice(2);
(async () => {
  const done = ["en", "bn"];
  for (const [code, qid] of WANT) {
    if (REDO.length ? !REDO.includes(code) : fs.existsSync(path.join(OUT, code + ".js"))) { if (fs.existsSync(path.join(OUT, code + ".js"))) done.push(code); continue; }
    try {
      const p = await pack(code, qid);
      fs.writeFileSync(path.join(OUT, code + ".js"), file(p));
      done.push(code);
      console.log(code, qid, p.en, "/", p.native, "—", p.count, "lexemes,", p.letters.length, "letters, e.g.", p.example, p.index === false ? "(live, no index)" : "");
    } catch (e) { console.warn(code, qid, "failed:", e.message); }
    await new Promise(r => setTimeout(r, 500));
  }
  // the order of the lemma-language list (config.js and the browser bundle read it)
  fs.writeFileSync(path.join(OUT, "packs.json"), JSON.stringify(done) + "\n");
})();
