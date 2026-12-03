"use strict";
// Language pack: English (see bn.js). Interface text: en.ui.js.
(function () {
const pack = {
  code: "en", qid: "Q1860", iso3: "eng", en: "English", bn: "ইংরেজি", native: "English",
  letters: "A B C D E F G H I J K L M N O P Q R S T U V W X Y Z".split(" "),
  collate: "en",
  wikt: null, // the Wiktionary tools only understand Bengali Wiktionary pages
  templates: false,
  example: "water",
};
if (typeof module !== "undefined" && module.exports) module.exports = pack;
else ((window.LX = window.LX || {}).langs = window.LX.langs || {}).en = pack;
})();
