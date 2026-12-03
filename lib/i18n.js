"use strict";
// Interface language. The site is written in Bengali; another interface language is a dictionary from each
// Bengali text to its translation (lib/lang/<code>.ui.js). A text with run-time values is a key with {0}, {1} …
// in their place ("{0}টি শব্দ" → "{0} words"). The server translates the page it sends; in the browser a
// MutationObserver translates whatever scripts add later, before it is painted. Bengali needs none of this.
(function () {
const isNode = typeof window === "undefined";
const BN = /[ঀ-৿]/;
const latin = s => String(s).replace(/[০-৯]/g, d => d.charCodeAt(0) - 0x09E6);
const norm = s => String(s).replace(/\s+/g, " ").trim();
const escRx = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const NUMERIC = /^[\s০-৯0-9.,:;%()\/–\-+×#]+$/;

// dict → t(text): the translation, or null when there is none
function compile(dict) {
  const exact = new Map(), pats = [];
  for (const [k, v] of Object.entries(dict || {})) {
    if (v == null || v === "") continue;
    if (!/\{\d+\}/.test(k)) { exact.set(norm(k), v); continue; }
    const order = [], parts = k.split(/(\{\d+\})/);
    const rx = new RegExp("^" + parts.map(p => { const m = p.match(/^\{(\d+)\}$/); if (m) { order.push(+m[1]); return "([\\s\\S]*?)"; } return escRx(norm(p) === "" ? p : p.replace(/\s+/g, " ")); }).join("") + "$");
    const lits = parts.filter(p => !/^\{\d+\}$/.test(p)).map(p => p.trim()).filter(p => p.length > 1).sort((a, b) => b.length - a.length);
    pats.push({ rx, order, v, need: lits[0] || "", weight: lits.join("").length });
  }
  pats.sort((a, b) => b.weight - a.weight); // the most specific pattern wins
  // keep the text's own leading and trailing spaces
  const keep = (s, r) => { if (r == null) return null; s = String(s); return s.match(/^\s*/)[0] + r + s.match(/\s*$/)[0]; };
  const one = s => {
    const n = norm(s);
    if (!n || !BN.test(n)) return null;
    if (exact.has(n)) return exact.get(n);
    for (const p of pats) {
      if (p.need && !n.includes(p.need)) continue;
      const m = n.match(p.rx); if (!m) continue;
      const vals = {}; p.order.forEach((k, i) => { const x = m[i + 1]; vals[k] = keep(x, exact.get(norm(x)) ?? (NUMERIC.test(x) ? latin(x) : BN.test(x) && x.length < n.length ? one(x) : null)) ?? x; });
      return p.v.replace(/\{(\d+)\}/g, (_, k) => vals[k] ?? "");
    }
    if (NUMERIC.test(n)) return latin(n);
    // a known text with marks around it: “সমার্থক:”, “← উদ্ভূত ←”, “+ শব্দমূল”, “(উৎস:”
    const m = n.match(/^([^\p{L}\p{M}\p{N}]*)([\s\S]*?)([^\p{L}\p{M}\p{N}]*)$/u);
    if (m && (m[1] || m[3]) && m[2] && exact.has(m[2])) return m[1] + exact.get(m[2]) + m[3];
    // parts joined by “ — ” or “ · ”, each known on its own (or already English)
    for (const sep of [" — ", " · ", ", "]) if (n.includes(sep)) {
      const parts = n.split(sep).map(p => (BN.test(p) ? one(p) : p));
      if (parts.every(p => p != null)) return parts.join(sep);
    }
    return null;
  };
  return s => keep(s, one(s));
}

// A whole HTML page (server side): text between tags and the readable attributes; scripts and styles untouched.
const ATTRS = /\b(title|placeholder|aria-label|alt|data-tip|data-badge|content|label)="([^"]*)"/g;
function html(page, t, code) {
  const unesc = s => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
  const reesc = s => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return page.split(/(<script\b[^>]*>[\s\S]*?<\/script>|<style\b[^>]*>[\s\S]*?<\/style>|<textarea\b[^>]*>[\s\S]*?<\/textarea>)/i).map((part, i) => {
    if (i % 2) return part;
    return part
      .replace(/<html lang="bn"/, `<html lang="${code}"`)
      .replace(/<[^>]+>/g, tag => (BN.test(tag) ? tag.replace(ATTRS, (m, a, v) => { const r = t(unesc(v)); return r == null ? m : `${a}="${reesc(r).replace(/"/g, "&quot;")}"`; }) : tag))
      .replace(/>([^<]+)</g, (m, text) => { if (!BN.test(text)) return m; const r = t(unesc(text)); return r == null ? m : `>${reesc(r)}<`; });
  }).join("");
}

// Browser: translate the page as it is built and whenever scripts change it.
function live(t, code) {
  const SKIP = "script,style,textarea,code,pre,[contenteditable],[translate=no],.notranslate";
  const ATTR = ["title", "placeholder", "aria-label", "alt", "data-tip", "data-badge", "label"];
  const done = new WeakMap(); // node → the text we wrote (so our own change is not translated again)
  const text = n => {
    const v = n.nodeValue; if (!v || done.get(n) === v || !BN.test(v)) return;
    const p = n.parentElement; if (p && p.closest(SKIP)) return;
    const r = t(v); if (r != null && r !== v) { done.set(n, r); n.nodeValue = r; }
  };
  const attrs = el => { for (const a of ATTR) { const v = el.getAttribute(a); if (v && BN.test(v)) { const r = t(v); if (r != null) el.setAttribute(a, r); } } };
  const walk = root => {
    if (root.nodeType === 3) return text(root);
    if (root.nodeType !== 1 || root.closest?.(SKIP)) return;
    attrs(root);
    for (const el of root.querySelectorAll("*")) if (el.attributes.length) attrs(el);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) text(n);
  };
  new MutationObserver(ms => { for (const m of ms) {
    if (m.type === "childList") m.addedNodes.forEach(walk);
    else if (m.type === "characterData") text(m.target);
    else if (m.type === "attributes" && m.target.nodeType === 1 && !m.target.closest(SKIP)) { const v = m.target.getAttribute(m.attributeName); if (v && BN.test(v)) { const r = t(v); if (r != null && r !== v) m.target.setAttribute(m.attributeName, r); } }
  } }).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTR });
  if (document.body) walk(document.body);
  document.documentElement.lang = code;
  // messages in the browser's own boxes
  for (const f of ["alert", "confirm", "prompt"]) { const orig = window[f]; window[f] = function (msg, ...rest) { return orig.call(window, msg == null ? msg : String(msg).split("\n").map(l => t(l) ?? l).join("\n"), ...rest); }; }
}

const __exp = { compile, html, live, latin };
if (isNode) module.exports = __exp;
else {
  (window.LX = window.LX || {}).i18n = __exp;
  // the server puts the interface language in LX_UI and loads its dictionary (LX.ui) before this file
  if (window.LX_UI && window.LX_UI !== "bn" && window.LX.ui) { const t = compile(window.LX.ui); window.LX.t = s => t(s) ?? s; live(t, window.LX_UI); }
  else window.LX.t = s => s;
}
})();
