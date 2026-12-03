"use strict";
// Shared header for every page (reader pages and the wizard): navigation, search box, account and theme buttons.
// Reading never needs an account; logging in is only for creating or editing lexemes in the wizard.

/* Clean URLs. Behind the Node server (window.LX_NODE) pages live at /, /search, /browse, /word/L123,
   /etymology/L123, /collection/idiom, /wizard. Opened as plain files the .html names keep working.
   Code may write either form; cleanUrl() turns a .html link into the clean one. */
function cleanUrl(href) {
  if (!window.LX_NODE || !href || /^(https?:|mailto:|#|\/api\/|\/proxy\/)/.test(href)) return href;
  const m = String(href).match(/^\/?([a-z]+)\.html(?:\?([^#]*))?(#.*)?$/); if (!m) return href;
  const [, page, query = "", hash = ""] = m; const q = new URLSearchParams(query);
  let path = page === "index" ? "/" : "/" + page;
  if ((page === "word" || page === "etymology") && /^L\d+$/.test(q.get("id") || "")) { path = `/${page}/${q.get("id")}`; q.delete("id"); }
  if (page === "collection" && /^(idiom|proverb)$/.test(q.get("cat") || "")) { path = `/collection/${q.get("cat")}`; q.delete("cat"); }
  if (page === "wizard" && q.get("mode") === "bulk") { path = "/bulk"; q.delete("mode"); }
  if (page === "sound") path = "/studio";
  const rest = q.toString();
  return path + (rest ? "?" + rest : "") + hash;
}
// Site language and lemma language (see server.js): a cookie the server reads, and the account's settings when
// logged in (sent with keepalive, so it arrives even though the page reloads at once).
const getDictQ = () => { if (window.LX_LANG) return window.LX_LANG; try { return localStorage.getItem("reader_lang") || "Q1860"; } catch (e) { return "Q1860"; } };
const LXLang = {
  save(pref, cookie, code) {
    document.cookie = `${cookie}=${code}; path=/; max-age=31536000; samesite=lax`;
    if (window.LX_USER) fetch("/store/prefs", { method: "PUT", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [pref]: code }) }).catch(() => {});
  },
  setUi(code) { this.save("lang", "lx_lang", code); location.reload(); },
  // q: a language item (Q1860) or code (en); reload: show the page again in that language
  setDict(q, reload) {
    const p = Object.values(window.LX?.langs || {}).find(l => l.qid === q || l.code === q); if (!p) return;
    try { localStorage.setItem("reader_lang", p.qid); } catch (e) {}
    window.LX_LANG = p.qid; this.save("dict", "lx_dict", p.code);
    if (reload) location.reload();
  },
};
(function () {
  if (window.LX_NODE) {
    // Rewrite every link and form on the page, including ones added later by scripts.
    const fix = root => {
      root.querySelectorAll?.("a[href]").forEach(a => { const h = a.getAttribute("href"), c = cleanUrl(h); if (c !== h) a.setAttribute("href", c); });
      root.querySelectorAll?.("form[action]").forEach(f => { const h = f.getAttribute("action"), c = cleanUrl(h); if (c !== h) f.setAttribute("action", c); });
      if (root.matches?.("a[href]")) { const h = root.getAttribute("href"), c = cleanUrl(h); if (c !== h) root.setAttribute("href", c); }
    };
    new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => n.nodeType === 1 && fix(n)))).observe(document.documentElement, { childList: true, subtree: true });
    document.addEventListener("DOMContentLoaded", () => fix(document));
    // Address bar: show the clean form even when a page was reached through an old .html link.
    const c = cleanUrl(location.pathname.replace(/^\//, "") + location.search + location.hash);
    if (c && c !== location.pathname + location.search + location.hash && /\.html/.test(location.pathname)) history.replaceState(null, "", c);
  }

  const file = location.pathname.split("/").pop() || "index.html";
  const curCat = (location.pathname.match(/\/collection\/(idiom|proverb)/) || [])[1] || new URLSearchParams(location.search).get("cat");
  const isBulkPage = /\/bulk\/?$/.test(location.pathname) || (/wizard/.test(file) && new URLSearchParams(location.search).get("mode") === "bulk");
  const page = /\/studio\/?$/.test(location.pathname) ? "sound" : /collection/.test(location.pathname) ? `collection-${curCat}` : isBulkPage ? "bulk" : (file.replace(/\.html$/, "") || "index");
  const pageKey = page === "browse" && curCat ? `browse-${curCat}` : page;
  // Menu: অভিধান · তালিকা ▾ · লেক্সিম ▾ · লিব্রে স্টুডিও
  const chev = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m6 9 6 6 6-6"/></svg>';
  // tool names can be changed by the site admin (/admin → সাইটের সেটিংস)
  const S = Object.assign({ siteName: "Lexeme", studioName: "লিব্রে স্টুডিও", wizardName: "লেক্সিম উইজার্ড", bulkName: "একসঙ্গে অনেক", lexinaryName: "লেক্সিনারি উইজার্ড" }, window.LX_SITE || {});
  // the dictionary language being read (its word classes in the menu): the reader's choice, else the site language
  const LANG = Object.values(window.LX?.langs || {}).find(l => l.qid === getDictQ())?.code || "en";
  const MENU = [
    ["অভিধান", "index.html", "index"],
    ["তালিকা", [["browse.html", "সব শব্দ", "browse", "বর্ণানুক্রমে, পাতায় পাতায়"], ["collection.html?cat=idiom", "বাগধারা", "collection-idiom", "অর্থসহ সংকলন"], ["collection.html?cat=proverb", "প্রবাদ-প্রবচন", "collection-proverb", "লোকমুখের কথা"],
      ...[["noun", "বিশেষ্য"], ["proper_noun", "নামবাচক বিশেষ্য"], ["pronoun", "সর্বনাম"], ["verb", "ক্রিয়া"], ["adjective", "বিশেষণ"], ["adverb", "ক্রিয়াবিশেষণ"], ["postposition", "অনুসর্গ", "bn"], ["preposition", "পূর্বসর্গ", "en"], ["determiner", "নির্দেশক", "en"], ["article", "আর্টিকেল", "en"], ["conjunction", "সংযোজক অব্যয়"], ["interjection", "আবেগসূচক অব্যয়"], ["numeral", "সংখ্যাবাচক শব্দ"], ["phrase", "বাক্যাংশ"], ["prefix", "উপসর্গ"], ["suffix", "প্রত্যয়"]]
        .filter(([, , only]) => !only || only === LANG).map(([k, t]) => [`browse.html?cat=${k}`, t, `browse-${k}`])], "grid"],
    ["লেক্সিম", [["wizard.html", S.wizardName, "wizard", "একটি শব্দ যোগ বা সম্পাদনা"], ["wizard.html?mode=bulk", S.bulkName, "bulk", "স্প্রেডশিটে অনেক শব্দ"], ...(window.LX_PREFS?.wikt === false || getDictQ() !== "Q9610" ? [] : [["lexinary.html", S.lexinaryName, "lexinary", "লেক্সিম থেকে উইকিঅভিধানের ভুক্তি"]])]],
    [S.studioName, "sound.html", "sound"],
  ];
  const cur = k => (k === pageKey ? ' aria-current="page"' : "");
  const P = { index: '<path d="M4 19V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zm0 0a2 2 0 0 0 2 2h13"/>', list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
    lexeme: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12 4 7.5"/>', sound: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    browse: '<path d="M4 7V4h16v3M9 20h6M12 4v16"/>', tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.2"/>', idiom: '<path d="M5 8h5v5c0 3-2 5-5 5M14 8h5v5c0 3-2 5-5 5"/>',
    proverb: '<path d="M4 5h16v11H9l-5 4z"/>', libre: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>', wizard: '<path d="M4 20l4-1L19 8l-3-3L5 16zM14 7l3 3"/>', bulk: '<path d="M3 5h18v14H3zM3 10h18M3 15h18M9 5v14"/>', lexinary: '<path d="M4 19V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM12 7v6M9 10h6"/>' };
  const ico = k => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${P[k] || P[/^browse-/.test(k) ? "tag" : /^collection-idiom/.test(k) ? "idiom" : /^collection-proverb/.test(k) ? "proverb" : "list"]}</svg>`;
  const TOP = { "তালিকা": "list", "লেক্সিম": "lexeme", [S.studioName]: "sound" };
  // তালিকা: on the left the main ways to read (all words, idioms, proverbs) with icons; on the right the word
  // classes as plain chips — one icon each would only repeat the same picture twelve times.
  const listMenu = h => {
    const main = h.filter(x => !/^browse-/.test(x[2])), classes = h.filter(x => /^browse-/.test(x[2]));
    return `<span class="sn-mcol">${main.map(([u, n, kk, d]) => `<a href="${cleanUrl(u)}"${cur(kk)}>${ico(kk)}<span><b>${n}</b>${d ? `<small>${d}</small>` : ""}</span></a>`).join("")}</span>
      <span class="sn-mcol sn-mcats"><span class="sn-mh">শব্দশ্রেণি ধরে</span><span class="sn-chips">${classes.map(([u, n, kk]) => `<a href="${cleanUrl(u)}"${cur(kk)}>${n}</a>`).join("")}</span></span>`;
  };
  const menuHtml = MENU.map(([t, h, k]) => !Array.isArray(h) ? `<a class="nl" href="${cleanUrl(h)}"${cur(k)}>${ico(k)}${t}</a>`
    : `<span class="sn-drop${h.some(x => x[2] === pageKey) ? " on" : ""}${k === "grid" ? " sn-wide" : ""}"><button type="button" class="nl sn-dbtn" aria-expanded="false" aria-haspopup="true">${ico(TOP[t])}${t}${chev}</button>
      <span class="sn-dmenu"><span class="sn-dhead">${t}</span>${k === "grid" ? listMenu(h) : h.map(([u, n, kk, d]) => `<a href="${cleanUrl(u)}"${cur(kk)}>${ico(kk)}<span><b>${n}</b>${d ? `<small>${d}</small>` : ""}</span></a>`).join("")}</span></span>`).join("");
  let user = ""; try { user = sessionStorage.getItem("wd_token") ? sessionStorage.getItem("wd_user") || "" : ""; } catch (e) {}
  const nav = document.createElement("nav");
  nav.className = "sitenav"; nav.setAttribute("aria-label", "সাইটের পাতা");
  nav.innerHTML = `<div class="sn-in"><a class="logo" href="${cleanUrl("index.html")}"><img class="logo-img" src="/LexemBangla.svg" alt="" width="46" height="32"><span>${S.siteName === "Lexeme" ? "Lexeme" : S.siteName.replace(/[<>&"]/g, "")}</span></a><button type="button" class="sn-burger" aria-label="মেনু" aria-expanded="false"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button><span class="sn-links">${menuHtml}</span>
    <span class="nav-acct" id="nav-acct"><a class="nl-btn" href="${cleanUrl("search.html")}"${page === "search" ? ' aria-current="page"' : ""}><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg><span>অনুসন্ধান</span></a><button type="button" class="login-btn${user ? " on" : ""}" id="login-btn"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg><span${user ? ` title="${user.replace(/[<>&"]/g, "")}"` : ""}>${user ? user.replace(/[<>&"]/g, "") : "লগ ইন"}</span></button></span></div>`;
  document.body.prepend(nav);
  // the admin's notice, above every page (closable for this visit)
  if (S.notice && sessionStorage.getItem("lx_notice_x") !== S.notice) {
    const n = document.createElement("div"); n.className = "site-notice"; n.setAttribute("role", "status");
    n.innerHTML = `<span></span><button type="button" aria-label="বন্ধ করুন">✕</button>`; n.firstChild.textContent = S.notice;
    n.lastChild.onclick = () => { try { sessionStorage.setItem("lx_notice_x", S.notice); } catch (e) {} n.remove(); };
    nav.after(n);
  }
  // Phones: the page links fold into the ☰ button.
  const burger = nav.querySelector(".sn-burger");
  burger.addEventListener("click", () => { const open = nav.classList.toggle("open"); burger.setAttribute("aria-expanded", String(open)); });
  const drops = [...nav.querySelectorAll(".sn-drop")];
  const setDrop = (d, o) => { d.classList.toggle("open", o); d.querySelector(".sn-dbtn").setAttribute("aria-expanded", String(o)); };
  drops.forEach(d => d.querySelector(".sn-dbtn").addEventListener("click", e => { e.stopPropagation(); const o = !d.classList.contains("open"); drops.forEach(x => setDrop(x, false)); setDrop(d, o); }));
  document.addEventListener("click", e => drops.forEach(d => { if (!d.contains(e.target)) setDrop(d, false); }));
  document.addEventListener("keydown", e => { if (e.key === "Escape") drops.forEach(d => setDrop(d, false)); });
  // Light / dark / auto — one button, same on every page (the choice is kept in localStorage "theme").
  const THEMES = [["auto", "স্বয়ংক্রিয়", '<circle cx="12" cy="12" r="9"/><path d="M12 3v18a9 9 0 0 0 0-18z" fill="currentColor" stroke="none"/>'],
    ["light", "হালকা", '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'],
    ["dark", "গাঢ়", '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>']];
  const tb = document.createElement("button"); tb.type = "button"; tb.className = "theme-btn"; tb.id = "theme-btn";
  nav.querySelector(".sn-in").appendChild(tb);
  const applyTheme = t => {
    if (t === "auto") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
    const [, label, icon] = THEMES.find(x => x[0] === t) || THEMES[0];
    tb.innerHTML = `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icon}</svg>`;
    tb.title = `রং: ${label} (বদলাতে চাপুন)`; tb.setAttribute("aria-label", tb.title); tb.dataset.t = t;
    try { localStorage.setItem("theme", t); } catch (e) {}
  };
  // Two language controls: the lemma language (whose words to read and edit) and the site language (English ⇄ বাংলা).
  if (window.LX_NODE) {
    const packs = Object.values(window.LX?.langs || {}), cur = packs.find(l => l.qid === getDictQ());
    // each shows its CURRENT choice, with its own icon and a short caption, so the two are not confused
    const pick = (cls, icon, cap, title, opts, onChange) => {
      const el = document.createElement("label"); el.className = "lx-pick " + cls; el.title = title;
      el.innerHTML = `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icon}</svg><span class="cap">${cap}</span><select aria-label="${title}" translate="no">${opts.map(([v, t, on]) => `<option value="${v}"${on ? " selected" : ""}>${t}</option>`).join("")}</select>`;
      el.querySelector("select").addEventListener("change", e => onChange(e.target.value));
      return el;
    };
    const dp = pick("dict-pick", "<path d=\"M4 19V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zm0 0a2 2 0 0 0 2 2h13\"/>", "শব্দ", "লেমার ভাষা — কোন ভাষার শব্দ পড়বেন ও সম্পাদনা করবেন",
      packs.map(l => [l.qid, l.native, l === cur]), q => LXLang.setDict(q, true));
    const ui = window.LX_UI || "bn";
    const lb = pick("ui-pick", "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18\"/>", "সাইট", "সাইটের ভাষা — মেনু, বোতাম আর লেখা কোন ভাষায় দেখাবে",
      (window.LX_UIS || packs.map(l => ({ code: l.code, name: l.native }))).map(u => [u.code, u.name, u.code === ui]), code => LXLang.setUi(code));
    nav.querySelector(".sn-in").insertBefore(dp, tb); nav.querySelector(".sn-in").insertBefore(lb, tb);
  }
  // keep the desktop header on one row: if it wraps, hide captions, then link icons, then button words
  const row = nav.querySelector(".sn-in");
  const fit = () => {
    nav.classList.remove("fit1", "fit2", "fit3", "fit4", "fit5");
    if (window.innerWidth <= 860) return; // the mobile header (sitenav.css)
    const wraps = () => { const k = [...row.children].filter(c => c.offsetWidth); return k.length > 1 && k[k.length - 1].offsetTop > k[0].offsetTop + 8; };
    for (let i = 1; i <= 5 && wraps(); i++) nav.classList.add("fit" + i);
  };
  let fitT; addEventListener("resize", () => { clearTimeout(fitT); fitT = setTimeout(fit, 80); });
  fit(); document.fonts?.ready.then(fit); setTimeout(fit, 1500); window.LX_fitNav = fit; // auth.js may widen the login button later
  tb.addEventListener("click", () => { const i = THEMES.findIndex(x => x[0] === (tb.dataset.t || "auto")); applyTheme(THEMES[(i + 1) % 3][0]); });
  applyTheme((() => { try { return localStorage.getItem("theme") || "auto"; } catch (e) { return "auto"; } })());
  // The login button is handled by auth.js on every page (straight to Wikimedia).
})();
