"use strict";
(function () {
// Shared configuration for the reader (mirrors CFG in public/js/wizard.js).
// Node: the list in lib/lang/packs.json (made by tools/langpacks.js); the browser: /lib/lang/all.js, the same packs.
const LANGS = typeof require === "function"
  ? (() => { let c = ["en", "bn"]; try { c = require("./lang/packs.json"); } catch (e) {} return c.map(x => { try { return require("./lang/" + x); } catch (e) { return null; } }).filter(Boolean); })()
  : Object.values(window.LX?.langs || {});
const __exp = {
  wd: "https://www.wikidata.org/w/api.php",
  sparql: "https://query.wikidata.org/sparql",
  // Login uses the OAuth 1.0a consumer in oauth.local.json (key + secret, server-side). Leave this empty;
  // it is only for an optional OAuth 2.0 client ID. Do not put the OAuth 1.0a key here.
  oauthClientId: "",
  userAgent: "Lexeme/3.0 (https://lexeme.toolforge.org; User:Aishik_Rehman) node",
  // Dictionary languages: one pack each in lib/lang/ (English first: it is the default).
  languages: LANGS.map(l => ({ ...l, reader: true })),
  defaultLang: "en",
  // site (interface) languages. Bengali is the source text; any other is made from Wikidata labels and MediaWiki
  // messages, English for the rest (lib/uidata.js), plus lib/lang/<code>.ui.js where someone has translated more.
  uiLanguages: ["en", "bn", "hi", "ur", "es", "fr"],
  categories: [
    { key: "noun", qid: "Q1084", en: "Noun", bn: "বিশেষ্য" },
    { key: "proper_noun", qid: "Q147276", en: "Proper noun", bn: "নামবাচক বিশেষ্য" },
    { key: "pronoun", qid: "Q36224", en: "Pronoun", bn: "সর্বনাম" },
    { key: "verb", qid: "Q24905", en: "Verb", bn: "ক্রিয়া" },
    { key: "adjective", qid: "Q34698", en: "Adjective", bn: "বিশেষণ" },
    { key: "adverb", qid: "Q380057", en: "Adverb", bn: "ক্রিয়াবিশেষণ" },
    { key: "postposition", qid: "Q161873", en: "Postposition", bn: "অনুসর্গ", only: "bn" },
    { key: "preposition", qid: "Q4833830", en: "Preposition", bn: "পূর্বসর্গ", only: "en" },
    { key: "determiner", qid: "Q576271", en: "Determiner", bn: "নির্দেশক", only: "en" },
    { key: "article", qid: "Q103184", en: "Article", bn: "আর্টিকেল", only: "en" },
    { key: "conjunction", qid: "Q36484", en: "Conjunction", bn: "সংযোজক অব্যয়" },
    { key: "interjection", qid: "Q83034", en: "Interjection", bn: "আবেগসূচক অব্যয়" },
    { key: "numeral", qid: "Q63116", en: "Numeral", bn: "সংখ্যাবাচক শব্দ" },
    { key: "phrase", qid: "Q187931", en: "Phrase", bn: "বাক্যাংশ" },
    { key: "idiom", qid: "Q184511", en: "Idiom", bn: "বাগধারা" },
    { key: "proverb", qid: "Q35102", en: "Proverb", bn: "প্রবাদ" },
    { key: "prefix", qid: "Q134830", en: "Prefix", bn: "উপসর্গ" },
    { key: "suffix", qid: "Q102047", en: "Suffix", bn: "প্রত্যয়" },
  ],
  // Bengali labels for properties shown in the reader.
  plabelBn: {
    P5191: "যে শব্দ থেকে উদ্ভূত", P5886: "উদ্ভবের ধরন", P5238: "খণ্ডাংশ", P1545: "ক্রমিক সংখ্যা", P5831: "প্রয়োগের উদাহরণ",
    P5830: "উদাহরণে ব্যবহৃত রূপ", P6072: "উদাহরণে ব্যবহৃত অর্থ", P5137: "এই অর্থের আইটেম", P5973: "সমার্থক শব্দ", P5974: "বিপরীত শব্দ",
    P5972: "অনুবাদ", P1343: "বর্ণিত উৎস", P304: "পৃষ্ঠা", P248: "উৎস", P6084: "ব্যবহারের অঞ্চল", P18: "ছবি", P443: "উচ্চারণের অডিও",
    P898: "আইপিএ উচ্চারণ", P5279: "অক্ষরবিভাজন", P2440: "প্রতিবর্ণীকরণ", P5237: "উচ্চারণভেদ", P6593: "ঊর্ধ্বতন শব্দ", P5975: "যার সুনির্দিষ্ট রূপ",
    P8471: "সম্পর্কিত বিশেষণ", P6191: "ভাষার রীতি", P1552: "বৈশিষ্ট্য", P7481: "রূপভেদ", P460: "একই বলে কথিত", P5323: "যেখানে পাওয়া যায়",
    P1932: "উৎসে যেভাবে আছে", P1810: "যে নামে উল্লিখিত", P8394: "সংজ্ঞার উদ্ধৃতি", P973: "বর্ণনার URL", P5187: "শব্দমূল", P5186: "ক্রিয়ারূপের শ্রেণি",
    P5923: "যে ধরনের লেক্সিম গড়ে", P5194: "স্বীকৃতিদাতা", P5713: "আবশ্যিক ব্যাকরণগত বৈশিষ্ট্য", P5185: "ব্যাকরণগত লিঙ্গ", P31: "নিদর্শন",
    P5402: "সমবানান শব্দ", P5920: "ধাতু/মূল", P8530: "বিকল্প রূপ", P5911: "রূপসাধন শ্রেণি", P5976: "ভ্রান্ত মিত্র", P854: "তথ্যসূত্রের URL",
    P1476: "শিরোনাম", P813: "সংগ্রহের তারিখ", P9763: "প্রধান অংশের অবস্থান", P9764: "প্রধান অংশের সঙ্গে সম্পর্ক", P5548: "নির্দিষ্ট রূপ",
  },
};
if (typeof module !== "undefined" && module.exports) module.exports = __exp; else (window.LX = window.LX || {}).config = __exp;
})();
