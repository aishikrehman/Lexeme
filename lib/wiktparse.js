"use strict";
(function () {
// Reads the Bengali section of a bn.wiktionary page (hand-written wikitext): word classes, meanings with their
// example sentences, pronunciation (IPA / আধ্বব), transliteration, synonyms, antonyms and etymology notes.
// The lexeme wizard offers to put these into the draft; `raw` is the section itself, for picking things out by hand.
const POS = [
  [/নামবাচক\s*বিশেষ্য|নামবাচক/, "proper_noun"], [/ক্রিয়া\s*বিশেষণ|ক্রিয়াবিশেষণ/, "adverb"], [/বিশেষ্য/, "noun"], [/বিশেষণ/, "adjective"],
  [/ক্রিয়া/, "verb"], [/সর্বনাম/, "pronoun"], [/অনুসর্গ/, "postposition"], [/সংযোজক|সমুচ্চয়ী/, "conjunction"],
  [/আবেগ|অনুভূতিসূচক|বিস্ময়সূচক/, "interjection"], [/সংখ্যা/, "numeral"], [/বাগধারা/, "idiom"], [/প্রবাদ/, "proverb"],
  [/উপসর্গ/, "prefix"], [/বাক্যাংশ|শব্দবন্ধ/, "phrase"],
];
const posOf = s => (POS.find(([rx]) => rx.test(s)) || [])[1] || "";
const SKIP_HEAD = /উচ্চারণ|ব্যুৎপত্তি|উদ্ভূত|তথ্যসূত্র|টীকা|টিকা|অনুবাদ|সমার্থক|বিপরীত|সম্পর্কিত|বহিঃসংযোগ|অন্যান্য|ভিন্ন বানান|রূপ|উদাহরণ|ব্যবহার|প্রতিবর্ণ|লিপ্যন্তর/;
const SYN = /সমার্থক|প্রতিশব্দ|synonym/i, ANT = /বিপরীত|antonym/i, TRL = /প্রতিবর্ণ|লিপ্যন্তর|রোমান|translit/i, IPA_HINT = /IPA|আধ্বব|আ\.ধ্ব\.ব|উচ্চারণ/i;

// bn.wiktionary templates turned into their plain meaning before the rest is cleaned away
const LANG = { sa: "সংস্কৃত", pi: "পালি", pra: "প্রাকৃত", "inc-pra": "প্রাকৃত", fa: "ফারসি", ar: "আরবি", en: "ইংরেজি", pt: "পর্তুগিজ", hi: "হিন্দি", ur: "উর্দু", tr: "তুর্কি", bn: "বাংলা", as: "অসমীয়া",
  "ine-pro": "প্রত্ন-ইন্দো-ইউরোপীয়", "iir-pro": "প্রত্ন-ইন্দো-ইরানীয়", "inc-pro": "প্রত্ন-ইন্দো-আর্য", "inc-obn": "প্রাচীন বাংলা", "inc-mbn": "মধ্য বাংলা" };
const tplArgs = args => args.split("|").slice(1).map(x => x.trim()).filter(x => x && !/^[\w-]+=/.test(x));
function expand(s) {
  return String(s).replace(/\{\{\s*([^{}|]+?)\s*((?:\|[^{}]*)?)\}\}/g, (m, name, args) => {
    const a = tplArgs(args);
    if (/^(gloss|gl)$/.test(name)) return a[0] || "";
    if (/^(lb|lbl|label|বোধ)$/.test(name)) { const v = (/^lb/.test(name) ? a.slice(1) : a).join(", "); return v ? `(${v})` : ""; }
    if (/^(l|m|link|mention|l-self)$/.test(name)) return a[1] || "";
    if (/^(der|inh|bor|lbor|der\+|inh\+|bor\+)$/.test(name)) return `${LANG[a[1]] || a[1] || ""} ${a[2] || ""}${a[3] ? ` (${a[3]})` : ""}`.trim();
    if (name === "cog") return `${LANG[a[0]] || a[0] || ""} ${a[1] || ""}`.trim();
    return m;
  });
}
// a template on a line: [name, args]
const tplsIn = l => [...String(l).matchAll(/\{\{\s*([^{}|]+?)\s*((?:\|[^{}]*)?)\}\}/g)].map(m => [m[1], tplArgs(m[2])]);
const EX_TPL = /^(ux|uxi|ex|উদা|উদাহরণ|quote|ক্রিয়া-উদা)$/, SYN_TPL = /^(syn|synonyms|সমার্থক)$/, ANT_TPL = /^(ant|antonyms|বিপরীত|বিপরীতার্থক)$/;
function clean(s) {
  s = expand(s);
  return String(s)
    .replace(/<ref[^>]*\/>|<ref[^>]*>[\s\S]*?<\/ref>/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\{\{[^{}]*\}\}/g, "")
    .replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
    .replace(/\[https?:\/\/\S+\s+([^\]]*)\]/g, "$1")
    .replace(/'{2,}/g, "")
    .replace(/\s+/g, " ").replace(/\s*[;,]\s*$/, "").trim();
}
// IPA in a raw line: /…/ or […] (inside a template or as text), not wiki links
function ipaIn(raw) {
  const out = [];
  for (const m of raw.matchAll(/(?<![\[\/])(\/[^\/\n|{}]{1,60}\/|\[(?!\[)[^\]\n|{}]{1,60}\](?!\]))/g)) if (/[ɐ-ʯʰ-˿ˈˌːəɔɛʃʒθðŋɾʈɖɽ]|[a-z]/.test(m[1])) out.push(m[1].trim());
  return out;
}
// words in a synonym/antonym line: the linked ones, else the comma-separated text
function wordsIn(raw) {
  const links = [...raw.matchAll(/\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g)].map(m => m[1].trim()).filter(w => !/:/.test(w));
  return links.length ? links : clean(raw.replace(/^[*#:]+/, "").replace(/^[^:：]*[:：]/, "")).split(/[,،;।]/).map(s => s.trim()).filter(Boolean);
}

function parse(wikitext, lang = "bn") {
  const text = String(wikitext || "");
  let start = text.search(new RegExp(`^==\\s*(\\{\\{ভাষা\\|${lang}\\}\\}|${lang === "bn" ? "বাংলা" : lang})\\s*==\\s*$`, "m"));
  // a page with no language headings at all (e.g. only {{লে}} plus synonym lists) is read as a whole
  if (start < 0) { if (/^==[^=]/m.test(text) || !text.trim()) return null; return parse(`== ${lang === "bn" ? "বাংলা" : lang} ==\n` + text, lang); }
  const after = text.slice(start).split("\n").slice(1);
  const end = after.findIndex(l => /^==[^=].*==\s*$/.test(l));
  const lines = end < 0 ? after : after.slice(0, end);
  const out = { pos: [], pron: [], ety: [], ipa: [], translit: [], syn: [], ant: [], raw: text.slice(start).split("\n").slice(0, (end < 0 ? after.length : end) + 1).join("\n") };
  const add = (arr, ...v) => v.forEach(x => { if (x && !arr.includes(x)) arr.push(x); });
  let head = "", cur = null;
  const open = key => { if (!key) return null; let p = out.pos.find(x => x.key === key && !x.defs.length); if (!p) { p = { key, label: head, defs: [], ex: [], syn: [], examples: [] }; out.pos.push(p); } return p; };
  for (const raw of lines) {
    const l = raw.trim();
    const h = l.match(/^(={3,6})\s*(.*?)\s*\1$/);
    if (h) { head = clean(h[2]); cur = SKIP_HEAD.test(head) ? null : open(posOf(head)); continue; }
    // pronunciation, transliteration, synonyms, antonyms: by section heading, or by a label on the line itself
    if (IPA_HINT.test(l) || /উচ্চারণ/.test(head)) add(out.ipa, ...ipaIn(l));
    const tr = l.match(/\btr\s*=\s*([^|}]+)/); if (tr) add(out.translit, tr[1].trim());
    if (TRL.test(head) && /^[*#:]/.test(l)) add(out.translit, clean(l.replace(/^[*#:]+/, "")));
    else if (TRL.test(l) && /[:：]/.test(l)) add(out.translit, clean(l.replace(/^[^:：]*[:：]/, "")));
    if (SYN.test(head) && /^[*#:]/.test(l)) { add(out.syn, ...wordsIn(l)); continue; }
    if (ANT.test(head) && /^[*#:]/.test(l)) { add(out.ant, ...wordsIn(l)); continue; }
    if (/^[*#:]+\s*(''+)?\s*(সমার্থক|প্রতিশব্দ)/.test(l)) { add(out.syn, ...wordsIn(l)); continue; }
    if (/^[*#:]+\s*(''+)?\s*বিপরীত/.test(l)) { add(out.ant, ...wordsIn(l)); continue; }
    const tpl = l.match(/^\{\{\s*(বিশেষ্য|বিশেষণ|ক্রিয়া|ক্রিয়াবিশেষণ|সর্বনাম|অব্যয়|অনুসর্গ|সংখ্যা|বাগধারা|প্রবাদ)\s*\|/);
    if (tpl) { const k = posOf(tpl[1]); if (k) { cur = out.pos.find(x => x.key === k && !x.defs.length) || null; if (!cur) { cur = { key: k, label: tpl[1], defs: [], ex: [], syn: [], examples: [] }; out.pos.push(cur); } } continue; }
    if (/উচ্চারণ/.test(head) && /^[*#]/.test(l)) { const v = clean(l.replace(/^[*#:]+/, "")); if (v) out.pron.push(v); continue; }
    if (/ব্যুৎপত্তি|উদ্ভূত/.test(head) && l && !/^\{\{\s*(tls|লে)\b|^\[\[বিষয়শ্রেণী/.test(l)) { const v = clean(l.replace(/^[*#:]+/, "")); if (v) out.ety.push(v); continue; }
    // "#: …" / "#* …" under a meaning: its example sentence, or its synonyms/antonyms ({{ux}}, {{উদা}}, {{syn}}, {{সমার্থক}} …)
    if (cur && /^#[:*]/.test(l)) {
      const T = tplsIn(l), i = cur.defs.length - 1;
      const syn = T.filter(([n]) => SYN_TPL.test(n)).flatMap(([, a]) => a.slice(1)), ant = T.filter(([n]) => ANT_TPL.test(n)).flatMap(([, a]) => a.slice(1));
      if (syn.length || ant.length) { add(out.syn, ...syn); add(out.ant, ...ant); if (i >= 0) { (cur.syn[i] ||= []).push(...syn); } continue; }
      const ux = T.find(([n]) => EX_TPL.test(n)), v = ux ? clean(ux[1][1] || "") : clean(l.replace(/^#[:*]+/, ""));
      if (v) { cur.examples.push(v); if (i >= 0) cur.ex[i].push(v); } continue;
    }
    if (cur && /^#\s*[^#:*]/.test(l)) { const v = clean(l.replace(/^#+/, "")); if (v) { cur.defs.push(v); cur.ex.push([]); } }
  }
  out.pos = out.pos.filter(p => p.defs.length || p.key);
  return out;
}

const __exp = { parse, posOf, clean, expand };
if (typeof module !== "undefined" && module.exports) module.exports = __exp; else (window.LX = window.LX || {}).wikt = __exp;
})();
