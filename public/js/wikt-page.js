"use strict";
// bn.wiktionary page for a lexeme, written as {{লে|L…}}: bn.wiktionary's Module:আভিধানিক উপাত্ত builds the whole
// entry from the Wikidata lexeme, so the page never needs hand-copied text. The user decides, per save:
//   off (default) · create the page if missing (or add the lexeme to a page that already uses {{লে}}) ·
//   also replace a hand-written page (only after seeing its current text and confirming).
(function () {
  if (!document.getElementById("p-review") || document.body.classList.contains("is-bulk")) return;
  if (window.LX_PREFS?.wikt === false) { // Wiktionary off in the user's settings: the wizard works with Wikidata only
    document.querySelectorAll("#src-wikt, .pv-tabs, #pv-wikt").forEach(el => { el.hidden = true; }); $("#src-wd")?.closest(".src-pick")?.setAttribute("hidden", ""); return;
  }
  // only Bengali Wiktionary is supported: for a word in another language the Wiktionary parts stay out of the way
  const bnOnly = () => draft.language === "Q9610";
  const syncVis = () => { const on = bnOnly(); document.querySelectorAll("#src-wikt, .pv-tabs").forEach(el => { el.hidden = !on; }); if (!on && pvTab === "wikt") setPv("plain"); };
  const WIKT = window.LX_PROXY ? "/proxy/wikt" : "https://bn.wiktionary.org/w/api.php";
  const PAGE = t => `https://bn.wiktionary.org/wiki/${encodeURIComponent(t.replace(/ /g, "_"))}`;
  const LEX_RX = /\{\{\s*লে\s*\|\s*(L\d+)/g;
  let mode = (() => { try { return localStorage.getItem("lx_wikt_mode") || "off"; } catch (e) { return "off"; } })();
  let page = null; // { title, exists, text, lexemes:[…], handWritten }

  // The preview's উইকিঅভিধান tab: whether to make the page on save (decided here, not in the review tab), what is
  // there now, and the page as bn.wiktionary's own parser renders it.
  const box = $("#pv-wikt");
  box.innerHTML = `<div class="wikt-modes" role="radiogroup" aria-label="সংরক্ষণের পর উইকিঅভিধানে"><span class="wm-k">সংরক্ষণের পর:</span>
      <label title="উইকিঅভিধানে কিছু করা হবে না"><input type="radio" name="wikt" value="off"><span>কিছু নয়</span></label><label title="পাতা না থাকলে তৈরি; অন্য লেক্সিমের {{লে}} থাকলে পাশে যোগ"><input type="radio" name="wikt" value="create"><span>তৈরি</span></label><label title="পাতার বাংলা অংশ হাতে লেখা হলে সেটিও {{লে}} দিয়ে বদলাবে — শুধু বাংলা, অন্য ভাষা নয়; আগে নিশ্চিত করতে বলা হবে"><input type="radio" name="wikt" value="replace"><span>বাংলা অংশ বদলান</span></label>
    </div>
    <div class="wikt-status" id="wikt-status"></div>
    <div class="pvw-head"><span class="muted" id="pvw-note"></span></div>
    <div id="pvw-frame" class="pvw-frame" aria-label="উইকিঅভিধানে পাতাটি যেমন দেখাবে"></div>`;
  // the rendered page sits in its own shadow root: bn.wiktionary's markup and styles stay apart from the wizard's
  const pvRoot = $("#pvw-frame").attachShadow({ mode: "open" });
  const showHtml = html => {
    const tpl = document.createElement("template"); tpl.innerHTML = html;
    tpl.content.querySelectorAll("script,style,link,meta,iframe,object,embed").forEach(n => n.remove());
    tpl.content.querySelectorAll("*").forEach(n => { for (const a of [...n.attributes]) if (/^on/i.test(a.name)) n.removeAttribute(a.name); });
    tpl.content.querySelectorAll("a[href]").forEach(a => { a.href = new URL(a.getAttribute("href"), "https://bn.wiktionary.org/wiki/").href; a.target = "_blank"; a.rel = "noopener"; });
    pvRoot.innerHTML = `<style>:host{display:block}.pg{font:15px/1.6 "Google Sans","Noto Serif Bengali",sans-serif;color:#202122;padding:8px 12px}h2{font-size:1.35em;border-bottom:1px solid #a2a9b1;margin:.4em 0 .3em;font-weight:normal}h3{font-size:1.1em;margin:.8em 0 .2em}h4{font-size:1em;margin:.6em 0 .2em}a{color:#36c;text-decoration:none}a.new{color:#d73333}ol,ul{margin:.2em 0 .4em 1.4em;padding:0}dl,dd{margin:0 0 0 1.2em}.IPA{font-family:"Charis SIL","Doulos SIL",sans-serif}table{border-collapse:collapse;font-size:.92em}td,th{border:1px solid #c8ccd1;padding:2px 6px}.mw-editsection{display:none}.ed{display:inline-flex;gap:2px;margin:0 6px 0 0;vertical-align:1px}.ed button{border:1px solid #c8ccd1;background:#f8f9fa;border-radius:6px;padding:0 6px;font-size:12px;line-height:18px;cursor:pointer;color:#36c}.ed button.x{color:#d73333}.ed button:hover{background:#eaf3ff}h3 .ed{margin-left:6px}</style><div class="pg"></div>`;
    pvRoot.querySelector(".pg").append(tpl.content);
    addEditButtons();
  };
  // Edit from this preview too: ✎ opens the item in its tab, × removes it — as in the plain preview.
  // The page is written from the draft in a fixed order, so the n-th meaning in it is draft.senses[n].
  const eb = (kind, i, label, del = true) => `<span class="ed"><button data-k="${kind}" data-i="${i}" data-a="goto" title="${label} বদলান">✎</button>${del ? `<button data-k="${kind}" data-i="${i}" data-a="pvRemove" class="x" title="${label} সরান">×</button>` : ""}</span>`;
  function addEditButtons() {
    const pg = pvRoot.querySelector(".pg"); if (!pg) return;
    const heads = [...pg.querySelectorAll("h3")], posHead = heads.find(h => !/উচ্চারণ/.test(h.textContent));
    posHead?.insertAdjacentHTML("beforeend", ` <span class="ed"><button data-a="cat" title="শব্দশ্রেণি বদলান">✎</button></span>`);
    const ol = pg.querySelector("ol");
    if (ol) [...ol.children].forEach((li, i) => { if (draft.senses[i]) li.insertAdjacentHTML("afterbegin", eb("sense", i, `অর্থ ${toBn(i + 1)}`)); });
    const lf = draft.forms.findIndex(f => nfc(f.rep) === nfc(draft.lemma || ""));
    const pron = heads.find(h => /উচ্চারণ/.test(h.textContent)); if (pron && lf >= 0) pron.insertAdjacentHTML("beforeend", eb("form", lf, "উচ্চারণ", false));
    const formsHead = heads.find(h => /রূপ/.test(h.textContent)); if (formsHead) formsHead.insertAdjacentHTML("beforeend", ` <span class="ed"><button data-a="forms" title="রূপ বদলান">✎</button></span>`);
  }
  pvRoot.addEventListener("click", e => {
    const b = e.target.closest("button[data-a]"); if (!b) return; e.preventDefault();
    const a = b.dataset.a;
    if (a === "cat") { selectTab("lexeme"); $("#cat")?.focus(); return; }
    if (a === "forms") return selectTab("forms");
    ACTS[a]?.({ kind: b.dataset.k, i: b.dataset.i }); setTimeout(renderWikt, 50);
  });
  box.querySelectorAll('input[name="wikt"]').forEach(r => { r.checked = r.value === mode; r.onchange = () => { mode = r.value; try { localStorage.setItem("lx_wikt_mode", mode); } catch (e) {} draw(); }; });
  // tabs: সাধারণ | উইকিঅভিধান (remembered)
  let pvTab = (() => { try { return localStorage.getItem("lx_pv_tab") || "plain"; } catch (e) { return "plain"; } })();
  const setPv = k => { pvTab = k; try { localStorage.setItem("lx_pv_tab", k); } catch (e) {}
    document.querySelectorAll(".pv-tabs [data-pv]").forEach(b => b.setAttribute("aria-selected", String(b.dataset.pv === k)));
    $("#preview").hidden = k !== "plain"; box.hidden = k !== "wikt"; if (k === "wikt") { if (!page) check(); renderWikt(); } };
  document.querySelector(".pv-tabs")?.addEventListener("click", e => { const b = e.target.closest("[data-pv]"); if (b) setPv(b.dataset.pv); });

  // The draft as a bn.wiktionary entry (for a new lexeme the module cannot draw it yet, so the same parts are
  // written out as ordinary wikitext); an existing lexeme is shown through {{লে|L…}} itself.
  function draftWikitext() {
    const d = draft, cat = catBy(d.category), lem = nfc(d.lemma || ""), lf = d.forms.find(f => nfc(f.rep) === lem);
    const ipa = (lf?.claims || []).filter(c => c.prop === "P898" && c.value).map(c => `{{IPA|bn|${c.value}}}`);
    const tr = (lf?.claims || []).filter(c => c.prop === "P2440" && c.value).map(c => c.value);
    const ex = s => d.claims.filter(c => c.prop === P.usage && c.value?.text && c.quals?.some(q => q.prop === P.subjSense && q.value === senseRef(s))).map(c => `#: {{উদা|bn|${c.value.text}}}`);
    const out = ["==বাংলা=="];
    if (ipa.length || tr.length) out.push("===উচ্চারণ===", ...ipa.map(x => "* " + x), ...tr.map(x => "* প্রতিবর্ণ: " + x));
    out.push(`===${cat ? cat.bn : "শব্দ"}===`, `'''${lem}'''`);
    d.senses.forEach(s => { out.push("# " + (s.gloss.bn || s.gloss.en || "—")); out.push(...ex(s)); });
    if (d.forms.length > 1) out.push("====রূপ====", d.forms.map(f => f.rep).filter(Boolean).join(" · "));
    return out.join("\n");
  }
  let pvSeq = 0, pvT;
  async function renderWikt() {
    if (pvTab !== "wikt" || !bnOnly()) return;
    const lem = nfc(draft.lemma || ""), my = ++pvSeq, frame = $("#pvw-frame"), note = $("#pvw-note");
    if (!lem) { note.textContent = "শব্দ লিখলে পূর্বরূপ আসবে।"; pvRoot.innerHTML = ""; return; }
    const text = draftWikitext(); // always the draft as it is now (with unsaved changes), so it can be edited from here
    note.textContent = "খসড়া থেকে, উইকিঅভিধানের পার্সারে — ✎ চেপে যেকোনো অংশ বদলান";
    try {
      const j = await api(WIKT, { action: "parse", text, title: lem, contentmodel: "wikitext", prop: "text", disablelimitreport: "1", disableeditsection: "1" }, { post: true });
      if (my !== pvSeq) return;
      showHtml(j.parse?.text || "");
    } catch (e) { if (my === pvSeq) note.textContent = "পূর্বরূপ আনা গেল না: " + e.message; }
  }
  // redraw (debounced) whenever the draft changes while this tab is open
  const origSP = schedulePreview;
  schedulePreview = function () { origSP(); syncVis(); clearTimeout(pvT); pvT = setTimeout(renderWikt, 900); };
  setTimeout(() => { setPv(pvTab); syncVis(); }, 0);
  // What is on bn.wiktionary under this title now.
  let seq = 0, t;
  async function check() {
    const title = (draft.lemma || "").trim(); const my = ++seq;
    if (!title || !bnOnly()) { page = null; return draw(); }
    $("#wikt-status").innerHTML = `<span class="muted">উইকিঅভিধানে “${esc(title)}” দেখা হচ্ছে…</span>`;
    try {
      const j = await api(WIKT, { action: "query", titles: title, prop: "revisions", rvprop: "content", rvslots: "main", redirects: "1" });
      if (my !== seq) return;
      const pg = j.query.pages[0], text = pg.missing ? "" : pg.revisions?.[0]?.slots?.main?.content || "";
      const lexemes = [...text.matchAll(LEX_RX)].map(m => m[1]);
      const rest = text.replace(/\{\{\s*লে\s*\|[^}]*\}\}/g, "").replace(/\{\{[^{}]*\}\}/g, "").replace(/\[\[(বিষয়শ্রেণী|Category):[^\]]*\]\]/gi, "").trim();
      page = { title: pg.title || title, exists: !pg.missing, text, lexemes, handWritten: !!rest, bn: window.LX?.wikt ? LX.wikt.parse(text, "bn") : null };
    } catch (e) { page = { title, error: e.message }; }
    draw(); drawRef();
  }
  // Box under the search hits: what bn.wiktionary says, with buttons to put it into the draft — the word class,
  // meanings (with their examples), IPA, transliteration — and the page source for picking anything else by hand.
  const ref = document.createElement("div"); ref.id = "wikt-ref"; $("#found").after(ref);
  const tip = s => `<span class="tip" tabindex="0" data-tip="${esc(s)}">ⓘ</span>`;
  // the lemma's own form (made if missing): IPA and transliteration belong there
  function lemmaForm() {
    rerender("forms"); // let the word class's template make its forms first, then use the one spelled like the word
    const lem = nfc(draft.lemma || "");
    let f = draft.forms.find(x => nfc(x.rep) === lem);
    if (!f) { f = newForm(lem, []); draft.forms.push(f); }
    return f;
  }
  function addFormClaim(prop, v) { v = String(v || "").trim(); if (!v) return 0; const f = lemmaForm(); if (f.claims.some(c => c.prop === prop && c.value === v)) return 0; f.claims.push(newClaim(prop, v)); return 1; }
  // one sense per definition (its text in the Bengali gloss), each example as a usage example tied to that sense
  function addSenses(p, withText = true) {
    let n = 0;
    p.defs.slice(0, 15).forEach((d, i) => {
      let s = draft.senses.find(x => x._ref === d);
      if (!s) { s = draft.senses.find(x => !x._id && !x._ref && !x.gloss.bn && !x.gloss.en) || null; if (s) s._ref = d; else draft.senses.push(s = Object.assign(newSense(), { _ref: d })); n++; }
      if (withText && !s.gloss.bn) s.gloss.bn = d;
      for (const ex of p.ex?.[i] || []) if (!draft.claims.some(c => c.prop === P.usage && c.value?.text === ex))
        draft.claims.push(newClaim(P.usage, { text: ex, language: draft.langCode || "bn" }, [[P.subjSense, senseRef(s)]]));
    });
    return n;
  }
  const done = (btn, text) => { rerender("forms,senses,lexeme"); if (btn && text) btn.textContent = text; setTimeout(renderWikt, 50); };
  function drawRef() {
    const b = page?.bn;
    if (!page || page.error) { ref.innerHTML = ""; return; }
    if (!page.exists) { ref.innerHTML = `<div class="msg wikt-ref"><b>বাংলা উইকিঅভিধান:</b> “${esc(page.title)}” পাতাটি নেই।</div>`; return; }
    // Built from lexemes only: the lexeme is the content, so just the link.
    if (page.lexemes.length && !page.handWritten) {
      ref.innerHTML = `<div class="msg wikt-ref"><b>বাংলা উইকিঅভিধানে আছে:</b> <a href="${PAGE(page.title)}" target="_blank" rel="noopener">${esc(page.title)} ↗</a> <span class="muted">— লেক্সিম থেকে তৈরি: ${page.lexemes.map(l => `<a href="https://www.wikidata.org/wiki/Lexeme:${l}" target="_blank" rel="noopener">${l}</a>`).join(", ")}</span></div>`;
      return;
    }
    const cats = CFG.categories, has = b && (b.pos.length || b.ipa.length || b.translit.length || b.syn.length || b.ant.length || b.ety.length);
    let open = true; try { open = localStorage.getItem("lx_wikt_ref_open") !== "0"; } catch (e) {}
    const n = has ? b.pos.reduce((a, p) => a + p.defs.length, 0) : 0;
    // compact: one header line, then meanings (left) and facts as small chips (right); a chip with + places itself
    const put = (w, v, label) => `<button type="button" class="wk-chip" data-w="${w}"${v != null ? ` data-v="${esc(v)}"` : ""} title="খসড়ায় বসান">${esc(label ?? v)} <b>+</b></button>`;
    const show = a => a.map(w => `<span class="wk-chip plain">${esc(w)}</span>`).join("");
    const fact = (k, v) => v ? `<div class="wk-fact"><span class="wk-k">${k}</span><span class="wk-v">${v}</span></div>` : "";
    const lexLinks = page.lexemes.length ? ` <span class="muted">(${page.lexemes.map(l => `<a href="https://www.wikidata.org/wiki/Lexeme:${l}" target="_blank" rel="noopener">${l}</a>`).join(", ")})</span>` : "";
    ref.innerHTML = `<details class="wikt-ref wk"${open ? " open" : ""}><summary class="wk-head"><b>উইকিঅভিধান</b> <a href="${PAGE(page.title)}" target="_blank" rel="noopener">${esc(page.title)} ↗</a>${lexLinks}
        ${has ? `<span class="muted">${[b.pos.map(p => p.label || p.key).join(", "), n ? `${toBn(n)}টি অর্থ` : ""].filter(Boolean).map(esc).join(" · ")}</span><button type="button" class="btn small wk-all" data-w="all" title="শব্দশ্রেণি, সব অর্থ (উদাহরণসহ), আধ্বব আর প্রতিবর্ণ একসঙ্গে">সব বসান</button>` : ""}</summary>
      ${has ? `<div class="wk-body">
        <div class="wk-means">${b.pos.filter(p => p.defs.length).map(p => `<div class="wk-pos"><div class="wk-k">${esc(p.label || p.key)} ${put("senses", b.pos.indexOf(p), "অর্থ")}</div>
          <ol>${p.defs.slice(0, 8).map((d, i) => `<li>${esc(d)}${p.ex[i]?.length ? ` <span class="wk-ex">— ${p.ex[i].map(x => `“${esc(x)}”`).join(" ")}</span>` : ""}</li>`).join("")}</ol></div>`).join("") || `<span class="muted">অর্থ পাওয়া যায়নি</span>`}</div>
        <div class="wk-facts">
          ${fact("শ্রেণি", b.pos.map(p => cats.find(x => x.key === p.key)).filter(Boolean).filter((c, k, a) => a.indexOf(c) === k).map(c => `<button type="button" class="wk-chip" data-w="cat" data-q="${c.qid}" title="শব্দশ্রেণি হিসেবে বসান">${esc(c.bn)} <b>+</b></button>`).join(""))}
          ${fact("আধ্বব", b.ipa.map(v => put("ipa1", v)).join(""))}
          ${fact("প্রতিবর্ণ", b.translit.map(v => put("tr1", v)).join(""))}
          ${fact(`সমার্থক ${tip("অর্থ ট্যাবে প্রতিটি অর্থের “সমার্থক শব্দ” ঘরে খুঁজে বাছুন")}`, show(b.syn))}
          ${fact("বিপরীত", show(b.ant))}
          ${fact("ব্যুৎপত্তি", b.ety.length ? `<span class="wk-ety" title="${esc(b.ety.join(" · "))}">${esc(b.ety.join(" · "))}</span>` : "")}
        </div></div>` : ""}
      <details class="wikt-src"><summary>পাতার উৎস</summary>
        <textarea readonly rows="8" spellcheck="false">${esc((b?.raw || page.text).slice(0, 20000))}</textarea>
        <div class="wikt-src-acts"><span class="muted">লেখা বেছে চাপুন:</span>
          <button type="button" class="btn ghost small" data-s="sense">নতুন অর্থ</button><button type="button" class="btn ghost small" data-s="ex">শেষ অর্থের উদাহরণ</button>
          <button type="button" class="btn ghost small" data-s="ipa">আধ্বব</button><button type="button" class="btn ghost small" data-s="tr">প্রতিবর্ণ</button><span class="wikt-src-msg muted"></span></div>
      </details></details>`;
    const outer = ref.querySelector("details.wk");
    outer.addEventListener("toggle", e => { if (e.target === outer) try { localStorage.setItem("lx_wikt_ref_open", outer.open ? "1" : "0"); } catch (err) {} });
    ref.querySelector(".wk-all")?.addEventListener("click", e => e.preventDefault(), true); // a button in the header must not fold the box
    ref.querySelectorAll("[data-w]").forEach(btn => btn.onclick = () => {
      const w = btn.dataset.w;
      if (w === "cat") { draft.category = btn.dataset.q; renderHero(); btn.classList.add("done"); return done(null); }
      if (w === "senses") { const p = b.pos[+(btn.dataset.v ?? btn.dataset.i)], c = cats.find(x => x.key === p.key); if (c && !draft.category) { draft.category = c.qid; renderHero(); } addSenses(p); btn.classList.add("done"); done(null); return selectTab("senses"); }
      if (w === "ipa1" || w === "tr1") { addFormClaim(w === "ipa1" ? "P898" : "P2440", btn.dataset.v); btn.classList.add("done"); return done(null); }
      if (w === "all") {
        const c = b.pos.map(p => cats.find(x => x.key === p.key)).find(Boolean); if (c && !draft.category) { draft.category = c.qid; renderHero(); }
        b.pos.forEach(p => addSenses(p)); b.ipa.forEach(v => addFormClaim("P898", v)); b.translit.forEach(v => addFormClaim("P2440", v));
        done(btn, "✓ সব বসানো হলো"); selectTab("senses");
      }
    });
    // by hand from the source: whatever is selected in the box
    const ta = ref.querySelector(".wikt-src textarea"), smsg = ref.querySelector(".wikt-src-msg");
    ref.querySelectorAll("[data-s]").forEach(btn => btn.onclick = () => {
      const sel = ta.value.slice(ta.selectionStart, ta.selectionEnd); if (!sel.trim()) { smsg.textContent = "আগে বাক্স থেকে লেখা বেছে নিন"; return; }
      const v = LX.wikt.clean(sel.replace(/^[#*:]+/gm, "")), s = btn.dataset.s;
      if (s === "sense") draft.senses.push(Object.assign(newSense(), { gloss: { bn: v, en: "" } }));
      if (s === "ex") { const last = draft.senses[draft.senses.length - 1]; draft.claims.push(newClaim(P.usage, { text: v, language: draft.langCode || "bn" }, [[P.subjSense, last ? senseRef(last) : ""]])); }
      if (s === "ipa") { const ipa = (sel.match(/\/[^\/\n]+\/|\[[^\]\n]+\]/) || [v])[0]; addFormClaim("P898", ipa); }
      if (s === "tr") addFormClaim("P2440", v);
      rerender("forms,senses,lexeme"); setTimeout(renderWikt, 50); smsg.textContent = `✓ “${v.slice(0, 40)}” বসানো হলো`;
    });
  }  const schedule = () => { clearTimeout(t); t = setTimeout(check, 600); };
  // The Bengali section of a page: its "== বাংলা ==" heading up to the next language heading. A page with no
  // language headings at all counts as Bengali throughout. Other languages are never touched.
  function bnSpan(text) {
    const m = text.match(/^==\s*(\{\{ভাষা\|bn\}\}|বাংলা)\s*==\s*$/m);
    if (!m) return /^==[^=]/m.test(text) ? null : { start: 0, end: text.length };
    const after = m.index + m[0].length, nx = text.slice(after).search(/^==[^=].*==\s*$/m);
    return { start: m.index, end: nx < 0 ? text.length : after + nx };
  }
  // What a save would do, given the page and the chosen mode.
  function plan(lid) {
    if (!page || page.error || mode === "off") return { act: "none" };
    if (lid && page.lexemes.includes(lid)) return { act: "none", why: "পাতায় এই লেক্সিম আগে থেকেই আছে" };
    const tag = `{{লে|${lid || "L…"}}}`, text = page.text;
    if (!page.exists) return { act: "create", text: tag };
    const sp = bnSpan(text);
    if (!sp) return { act: "append", text: tag + "\n\n" + text.replace(/^\s+/, ""), why: "বাংলা অংশ নেই — ওপরে যোগ হবে, অন্য ভাষা যেমন আছে থাকবে" };
    const bn = text.slice(sp.start, sp.end);
    const handBn = !!bn.replace(/^==[^=].*==\s*$/m, "").replace(/\{\{\s*লে\s*\|[^}]*\}\}/g, "").replace(/\{\{[^{}]*\}\}/g, "").replace(/\[\[(বিষয়শ্রেণী|Category):[^\]]*\]\]/gi, "").replace(/-{4,}/g, "").trim();
    if (!handBn) return { act: "append", text: text.slice(0, sp.end).replace(/\s*$/, "") + `\n${tag}\n` + text.slice(sp.end) };
    if (mode === "replace") return { act: "replace", text: (text.slice(0, sp.start) + tag + "\n" + (sp.end < text.length ? "\n" + text.slice(sp.end).replace(/^\s+/, "") : "")).replace(/^\s+/, "") };
    return { act: "none", why: "পাতার বাংলা অংশ হাতে লেখা; বদলাতে “হাতে লেখা পাতাও বদলান” বাছুন" };
  }  function draw() {
    const s = $("#wikt-status"); if (!s) return;
    if (!page) { s.innerHTML = ""; return; }
    if (page.error) { s.innerHTML = `<div class="msg err">উইকিঅভিধানে দেখা যায়নি: ${esc(page.error)}</div>`; return; }
    const link = `<a href="${PAGE(page.title)}" target="_blank" rel="noopener">${esc(page.title)}</a>`;
    const state = !page.exists ? `উইকিঅভিধানে ${link} পাতাটি নেই।`
      : page.lexemes.length && !page.handWritten ? `${link} পাতাটি লেক্সিম থেকে তৈরি ({{লে|${page.lexemes.join("}}, {{লে|")}}})।`
      : `${link} পাতাটি হাতে লেখা${page.lexemes.length ? ` (সঙ্গে {{লে|${page.lexemes.join("}}, {{লে|")}}})` : ""}।`;
    const p = plan(draft.existingId);
    const what = mode === "off" ? "সংরক্ষণের সময় উইকিঅভিধানে কিছু করা হবে না।"
      : p.act === "create" ? "সংরক্ষণের পর নতুন পাতা তৈরি হবে।" : p.act === "append" ? "সংরক্ষণের পর পাতায় এই লেক্সিম যোগ হবে।"
      : p.act === "replace" ? "<b>সংরক্ষণের পর শুধু বাংলা অংশটি {{লে}} দিয়ে বদলাবে</b>, অন্য ভাষা যেমন আছে থাকবে — আগে নিশ্চিত করতে বলা হবে।" : (p.why || "") + "।";
    s.innerHTML = `<div class="msg${p.act === "replace" ? " warn" : ""}">${state} ${what}</div>
      ${page.exists && page.handWritten ? `<details><summary>বর্তমান লেখা দেখুন</summary><pre class="wikt-pre">${esc(page.text.slice(0, 4000))}${page.text.length > 4000 ? "\n…" : ""}</pre></details>` : ""}`;
  }

  // After a successful save: do it, with a final confirmation for replacing hand-written text.
  window.LX_afterSave = async function (lid) {
    if (mode === "off" || !bnOnly()) return;
    const linkify = s => s.replace(/https?:\/\/[^\s<]+/g, u => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
    const log = m => { const lb = $("#submit-log"); if (lb) { lb.hidden = false; lb.insertAdjacentHTML("beforeend", `<div>${linkify(esc(m))}</div>`); } };
    await check();
    const p = plan(lid);
    // Nothing to do: say why in the save log, so a skipped step (e.g. a hand-written page) is never silent.
    if (p.act === "none") {
      if (page?.error) log(`উইকিঅভিধান: দেখা যায়নি — ${page.error}`);
      else if (p.why) log(`উইকিঅভিধান: কিছু করা হয়নি — ${p.why} (${PAGE(page.title)})`);
      return;
    }
    if (p.act === "replace" && !confirm(`উইকিঅভিধানের “${page.title}” পাতার বাংলা অংশটি হাতে লেখা। শুধু সেই অংশের জায়গায় {{লে|${lid}}} বসবে; অন্য ভাষার অংশ যেমন আছে থাকবে (পুরোনো লেখা ইতিহাসে থাকবে)। নিশ্চিত?`)) { log("উইকিঅভিধান: প্রতিস্থাপন বাতিল করা হলো।"); return; }
    try {
      const token = await csrf(WIKT);
      const summary = { create: `${window.LX_SITE?.siteName || "Lexeme"}: উইকি উপাত্ত লেক্সিম ${lid} থেকে পাতা ({{লে}})`, append: `${window.LX_SITE?.siteName || "Lexeme"}: লেক্সিম ${lid} যোগ ({{লে}})`, replace: `${window.LX_SITE?.siteName || "Lexeme"}: বাংলা অংশ উইকি উপাত্ত লেক্সিম ${lid} ({{লে}}) দিয়ে প্রতিস্থাপন` }[p.act];
      const params = { action: "edit", title: page.title, text: p.text, summary, token, ...(p.act === "create" ? { createonly: "1" } : { nocreate: "1" }) };
      const r = await api(WIKT, params, { post: true });
      log(`উইকিঅভিধান: ${r.edit?.result === "Success" ? "সম্পন্ন" : JSON.stringify(r.edit || r)} — ${PAGE(page.title)}`);
    } catch (e) { log("উইকিঅভিধান: হয়নি — " + e.message); }
  };

  // Lookup sources next to “খুঁজুন”: [ডাটা] Wikidata lexemes, [অভিধান] bn.wiktionary — both on by default.
  const SRC = { wd: true, wikt: true };
  try { Object.assign(SRC, JSON.parse(localStorage.getItem("lx_wiz_src") || "{}")); } catch (e) {}
  const drawSrc = () => {
    $("#src-wd")?.setAttribute("aria-pressed", String(SRC.wd)); $("#src-wikt")?.setAttribute("aria-pressed", String(SRC.wikt));
    document.body.classList.toggle("no-wikt", !SRC.wikt);
  };
  ["wd", "wikt"].forEach(k => $(`#src-${k}`)?.addEventListener("click", () => {
    SRC[k] = !SRC[k]; if (!SRC.wd && !SRC.wikt) SRC[k === "wd" ? "wikt" : "wd"] = true; // one stays on
    try { localStorage.setItem("lx_wiz_src", JSON.stringify(SRC)); } catch (e) {} drawSrc();
  }));
  drawSrc();
  document.addEventListener("click", e => {
    if (!e.target.closest("#lookup")) return;
    if (SRC.wikt) { check().then(() => { const d = ref.querySelector("details"); if (d) d.open = true; }); }
    if (!SRC.wd) { e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);

  // “নতুন করে শুরু”: once the draft is really cleared (after its confirm), the Wiktionary box goes too.
  document.addEventListener("click", e => {
    if (!e.target.closest("#reset")) return;
    setTimeout(() => { if (!(draft.lemma || "").trim()) { ++seq; clearTimeout(t); page = null; ref.innerHTML = ""; draw(); } }, 0);
  });
  // Re-check when the word changes or the review tab is opened.
  document.addEventListener("input", e => { if (e.target.id === "lemma") schedule(); });
  document.addEventListener("click", e => { if (e.target.closest('[data-tab="review"]')) check(); });
  const origLoad = loadExisting; // also refresh after a lexeme is loaded
  loadExisting = async function (lid) { const r = await origLoad(lid); schedule(); return r; };
  schedule();
})();
