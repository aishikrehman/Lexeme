"use strict";
// Interface strings: the site is written in Bengali; other interface languages translate those strings.
//   node tools/i18n.js            → how many strings each language pack still lacks
//   node tools/i18n.js missing en → the missing ones as JSON ({ "বাংলা": "" }), to fill into lib/lang/en.ui.js
// A string with ${…} inside becomes a key with {0}, {1} … in their place (see lib/i18n.js). Some stay missing on
// purpose: Bengali data such as word endings and sample sentences is never translated.
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const BN = /[ঀ-৿]/;
const FILES = () => [
  "server.js",
  ...fs.readdirSync(path.join(ROOT, "lib")).filter(f => f.endsWith(".js")).map(f => "lib/" + f),
  ...fs.readdirSync(path.join(ROOT, "public/js")).filter(f => f.endsWith(".js")).map(f => "public/js/" + f),
  ...fs.readdirSync(path.join(ROOT, "public")).filter(f => f.endsWith(".html")).map(f => "public/" + f),
];
// Strings that are data, not interface: Bengali letters, digits, word lists the code matches against.
const SKIP_FILE = /lib\/(log|wikidata)\.js$/;

// The pieces of text a browser will show as one text node: split at HTML tags, trim, keep Bengali ones.
function pieces(s, out) {
  for (const a of s.matchAll(/\b(?:title|placeholder|aria-label|alt|data-tip|content|label)=(?:"([^"]*)"|'([^']*)')/g)) add(a[1] ?? a[2], out);
  for (let t of s.split(/<[^>]*>/)) {
    t = t.replace(/&nbsp;/g, " ").trim();
    if (BN.test(t) && !/^[<]/.test(t)) add(t, out);
  }
}
function add(t, out) {
  t = String(t).replace(/\s+/g, " ").trim();
  if (!BN.test(t) || t.length > 600) return;
  if (/^[ঀ-৿\s]{1,2}$/.test(t) && !/[০-৯]/.test(t)) return; // single letters (alphabet lists)
  out.add(t);
}
// String literals of a JS file; template literals have their ${…} turned into {0}, {1} …
function fromJs(src, out) {
  let i = 0; const n = src.length;
  const tpl = () => { // at the char after the opening backtick; returns [text, end]
    let s = "", k = 0;
    while (i < n && src[i] !== "`") {
      if (src[i] === "\\") { s += src[i + 1]; i += 2; continue; }
      if (src[i] === "$" && src[i + 1] === "{") {
        i += 2; let depth = 1; const start = i;
        while (i < n && depth) { const c = src[i];
          if (c === "`") { i++; const inner = tpl(); pieces(inner, out); i++; continue; }
          if (c === '"' || c === "'") { const q = c; i++; let lit = ""; while (i < n && src[i] !== q) { if (src[i] === "\\") { lit += src[i + 1]; i += 2; } else lit += src[i++]; } i++; if (BN.test(lit)) pieces(lit, out); continue; }
          if (c === "{") depth++; else if (c === "}") depth--; i++; }
        const expr = src.slice(start, i - 1).trim();
        // ${esc(x)} or ${n} inside text: a placeholder; ${"literal"} keeps its text
        s += /^["'][^"'`]*["']$/.test(expr) ? expr.slice(1, -1) : `{${k++}}`;
        continue;
      }
      s += src[i++];
    }
    return s;
  };
  while (i < n) {
    const c = src[i];
    if (c === "/" && src[i + 1] === "/") { while (i < n && src[i] !== "\n") i++; continue; }
    if (c === "/" && src[i + 1] === "*") { i = src.indexOf("*/", i + 2); if (i < 0) break; i += 2; continue; }
    if (c === '"' || c === "'") { const q = c; i++; let s = ""; while (i < n && src[i] !== q && src[i] !== "\n") { if (src[i] === "\\") { s += src[i + 1]; i += 2; } else s += src[i++]; } i++; if (BN.test(s)) pieces(s, out); continue; }
    if (c === "`") { i++; const s = tpl(); i++; if (BN.test(s)) pieces(s, out); continue; }
    i++;
  }
}
function fromHtml(src, out) {
  src = src.replace(/<!--[\s\S]*?-->/g, "");
  for (const m of src.split(/(<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>)/i)) {
    if (/^<script/i.test(m)) fromJs(m.replace(/^<script[^>]*>|<\/script>$/gi, ""), out);
    else if (!/^<style/i.test(m)) pieces(m, out);
  }
}
function extract() {
  const all = new Map(); // string → files
  for (const f of FILES()) {
    if (SKIP_FILE.test(f)) continue;
    const src = fs.readFileSync(path.join(ROOT, f), "utf8"), out = new Set();
    (f.endsWith(".html") ? fromHtml : fromJs)(src, out);
    for (const s of out) (all.get(s) || all.set(s, []).get(s)).push(f);
  }
  return all;
}
if (require.main === module) {
  const [cmd, lang] = process.argv.slice(2);
  const all = extract();
  const packs = fs.readdirSync(path.join(ROOT, "lib/lang")).filter(f => /^[a-z]{2,3}\.ui\.js$/.test(f)).map(f => f.split(".")[0]);
  if (cmd === "missing" && lang !== "en") {
    // another site language: only what neither the data (lib/uidata.js) nor the hand file gives
    const UIDATA = require(path.join(ROOT, "lib/uidata"));
    UIDATA.ready(lang).catch(() => {}).then(() => {
      const d = UIDATA.dict(lang), en = require(path.join(ROOT, "lib/lang/en.ui.js"));
      const o = {}; for (const [s] of all) if (!(s in d) || (s in en && d[s] === en[s])) o[s] = "";
      process.stdout.write(JSON.stringify(o, null, 1) + "\n");
    });
  } else if (cmd === "missing" || cmd === "all") {
    const ui = cmd === "all" ? {} : require(path.join(ROOT, "lib/lang", lang + ".ui.js"));
    const o = {}; for (const [s, files] of all) if (!(s in ui)) o[s] = cmd === "all" ? files.join(" ") : "";
    process.stdout.write(JSON.stringify(o, null, 1) + "\n");
  } else {
    console.log(`${all.size} interface strings in Bengali`);
    for (const l of packs) { const ui = require(path.join(ROOT, "lib/lang", l + ".ui.js")); console.log(`${l}: ${[...all.keys()].filter(s => !(s in ui)).length} missing`); }
  }
}
module.exports = { extract };
