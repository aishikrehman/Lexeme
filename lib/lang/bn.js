"use strict";
// Language pack: Bengali. A pack says what the site needs to know about one dictionary language;
// the interface text in that language (if it is not Bengali, the source) lives in <code>.ui.js.
(function () {
const pack = {
  code: "bn", qid: "Q9610", iso3: "ben", en: "Bengali", bn: "বাংলা", native: "বাংলা",
  // browse by first letter
  letters: "অ আ ই ঈ উ ঊ ঋ এ ঐ ও ঔ ক খ গ ঘ ঙ চ ছ জ ঝ ঞ ট ঠ ড ঢ ণ ত থ দ ধ ন প ফ ব ভ ম য র ল শ ষ স হ ড় ঢ় য়".split(" "),
  collate: "bn", // sorting (Intl locale)
  wikt: "bn", // the Wiktionary this language's tools read and write (bn.wiktionary.org); null = none
  templates: true, // the wizard's ready-made form tables (Bengali inflection)
  example: "জল", // shown in search hints
};
if (typeof module !== "undefined" && module.exports) module.exports = pack;
else ((window.LX = window.LX || {}).langs = window.LX.langs || {}).bn = pack;
})();
