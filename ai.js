/* Deep Stacks AI layer. Runs on the user's own OpenRouter key, pasted in Settings.
   Nothing here is needed for search: with no key, each AI button explains itself and the app works as before. */
(() => {
"use strict";
const D = window.DS; if (!D) return;
const { $, h, store, toast, cut, fmtYear, SOURCES, S, A } = D;
const OR = "https://openrouter.ai/api/v1";
const PREF = ["google/gemini-3.8-flash", "google/gemini-3.7-flash", "google/gemini-3.5-flash", "google/gemini-3-flash-preview", "google/gemini-3.5-flash-lite", "google/gemini-3.1-flash-lite", "google/gemini-2.5-flash", "google/gemini-2.0-flash-001", "openai/gpt-4o-mini"];
const AI = { key: store.get("orKey", ""), model: store.get("orModel", ""), spent: store.get("orSpent", 0), cache: store.get("aiCache", {}), models: store.get("orModels", null) };
class AIErr extends Error { constructor(kind, msg) { super(msg || kind); this.kind = kind; } }
const MSG = {
  nokey: "Add your OpenRouter key in Settings to use this. Everything else works without it.",
  badkey: "OpenRouter didn't accept that key. Check it in Settings.",
  credits: "Your OpenRouter account is out of credit. Add some at openrouter.ai, then try again.",
  busy: "The AI is busy right now. Try again in a minute.",
  net: "Couldn't reach OpenRouter. Check your connection.",
  toolong: "That was too much to send in one go. Try a smaller batch.",
  badjson: "The AI answered in a form I couldn't read. Try again.",
  empty: "The AI sent back nothing. Try again.",
  noimg: "The AI couldn't open this picture from the archive. Try another find."
};
const aiMsg = e => MSG[e && e.kind] || "Something went wrong with the AI call.";

/* ---- models ---- */
async function loadModels() {
  if (AI.models && AI.models.v === 2 && Date.now() - AI.models.at < 864e5) return AI.models.list;
  try {
    const r = await fetch(OR + "/models"); const d = await r.json();
    const list = (d.data || []).filter(m => { const o = (m.architecture || {}).output_modalities; return (!o || (o.length === 1 && o[0] === "text")) && !/router|switchyard|fusion|body builder|toolcall/i.test(m.name || ""); }).map(m => ({ id: m.id, name: m.name, ctx: m.context_length || 0, vision: ((m.architecture || {}).input_modalities || []).includes("image"),
      price: +((m.pricing || {}).prompt || 0) + +((m.pricing || {}).completion || 0) }));
    AI.models = { v: 2, at: Date.now(), list }; store.set("orModels", AI.models); return list;
  } catch (e) { return (AI.models && AI.models.list) || []; }
}
async function pickModel({ vision = false } = {}) {
  const list = await loadModels();
  const ok = m => m && (!vision || m.vision);
  if (AI.model) { const m = list.find(x => x.id === AI.model); if (!list.length || ok(m)) return AI.model; }
  for (const id of PREF) { const m = list.find(x => x.id === id); if (ok(m)) return id; }
  return list.length ? (list.filter(ok).sort((a, b) => a.price - b.price)[0] || {}).id || PREF[6] : PREF[6];
}

/* ---- one call ---- */
function hashStr(s) { let a = 5381; for (let i = 0; i < s.length; i++) a = (a * 33 ^ s.charCodeAt(i)) >>> 0; return a.toString(36); }
async function call({ system, user, image, json = true, maxTokens = 1400, cacheKey }) {
  if (!AI.key) throw new AIErr("nokey");
  const ck = cacheKey ? hashStr(cacheKey) : null;
  if (ck && AI.cache[ck]) return AI.cache[ck].v;
  const model = await pickModel({ vision: !!image });
  const content = image ? [{ type: "text", text: user }, { type: "image_url", image_url: { url: image } }] : user;
  let r;
  try {
    r = await fetch(OR + "/chat/completions", { method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + AI.key, "HTTP-Referer": location.origin + location.pathname, "X-Title": "Deep Stacks" },
      body: JSON.stringify({ model, max_tokens: maxTokens, temperature: 0.3, messages: [{ role: "system", content: system }, { role: "user", content }],
        reasoning: { effort: "low", exclude: true }, usage: { include: true }, ...(json ? { response_format: { type: "json_object" } } : {}) }) });
  } catch (e) { throw new AIErr("net"); }
  let d = null; try { d = await r.json(); } catch (e) {}
  if (!r.ok || (d && d.error)) {
    const code = r.ok ? (d.error.code || 500) : r.status, m = String((d && d.error && d.error.message) || "");
    if (code === 401) throw new AIErr("badkey");
    if (code === 402) throw new AIErr("credits");
    if (code === 429 || code === 503 || code === 502) throw new AIErr("busy");
    if (code === 413 || /context|too long|maximum/i.test(m)) throw new AIErr("toolong");
    if (image && /image|url|fetch|download/i.test(m)) throw new AIErr("noimg");
    throw new AIErr("busy", m);
  }
  if (d.usage && typeof d.usage.cost === "number") { AI.spent += d.usage.cost; store.set("orSpent", AI.spent); paintMeter(); }
  const txt = (((d.choices || [])[0] || {}).message || {}).content || "";
  if (!txt.trim()) throw new AIErr("empty");
  const v = json ? parseJ(txt) : txt.trim();
  if (ck) {
    AI.cache[ck] = { v, at: Date.now() };
    const keys = Object.keys(AI.cache); if (keys.length > 150) keys.sort((a, b) => AI.cache[a].at - AI.cache[b].at).slice(0, keys.length - 150).forEach(k => delete AI.cache[k]);
    store.set("aiCache", AI.cache);
  }
  return v;
}
function parseJ(t) {
  const s = t.replace(/^```(?:json)?\s*|\s*```$/g, "").trim();
  try { return JSON.parse(s); } catch (e) {}
  const a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a >= 0 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch (e) {} }
  throw new AIErr("badjson");
}
async function asDataURL(url) {
  const r = await fetch(url, { referrerPolicy: "no-referrer" }); if (!r.ok) throw new Error("img");
  const b = await r.blob(); if (b.size > 4e6) throw new Error("big");
  return await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(b); });
}
async function callImage(opts, urls) {
  // Send the picture itself when the archive lets the browser read it; otherwise hand the AI the address.
  for (const u of urls.filter(Boolean)) { try { return await call({ ...opts, image: await asDataURL(u) }); } catch (e) { if (e instanceof AIErr && e.kind !== "noimg") throw e; } }
  for (const u of urls.filter(Boolean)) { try { return await call({ ...opts, image: u }); } catch (e) { if (!(e instanceof AIErr) || e.kind !== "noimg") throw e; } }
  throw new AIErr("noimg");
}

/* ---- shared bits ---- */
const sh = n => h("div", null, Array.from({ length: n }, (_, i) => h("div", { class: "shimmer", style: { width: (92 - i * 17) + "%" } })));
function lockNote(slot, extra) {
  slot.replaceChildren(h("div", { class: "lamp" }, h("p", { class: "k", text: MSG.nokey }), extra || null,
    h("div", { class: "row" }, h("button", { class: "btn ai sm", type: "button", text: "Open settings", onclick: () => { D.closeSheets(); D.openSettings(); } }))));
}
function errNote(slot, e, retry) {
  slot.replaceChildren(h("div", { class: "lamp" }, h("p", { class: "k", text: aiMsg(e) }),
    h("div", { class: "row" }, retry ? h("button", { class: "btn ghost sm", type: "button", text: "Try again", onclick: retry }) : null,
      e.kind === "badkey" || e.kind === "nokey" ? h("button", { class: "btn ai sm", type: "button", text: "Open settings", onclick: () => { D.closeSheets(); D.openSettings(); } }) : null)));
}
const list = (arr, map) => arr && arr.length ? h("ul", null, arr.map(x => h("li", null, map ? map(x) : String(x)))) : null;
const warn = t => h("div", { class: "warnline", text: t || "The AI can be wrong. Check anything you rely on against the source." });

/* ---- 1. Their words: how people in each era would have said it ---- */
async function thenSpeak() {
  const q = $("#q").value.trim() || S.q;
  const body = $("#panelBody");
  const slot = h("div");
  body.replaceChildren(D.sheetTop("Their words"), h("h2", { class: "d-title", text: "Their words" }),
    h("p", { style: "color:var(--dim);margin:0 0 12px", text: "Archives are catalogued in the words of the time. A search for UFO finds little before 1947; airship and strange light find hundreds. This turns your words into theirs, era by era, and adds them to the search." }),
    slot);
  if (!$("#panel").open) $("#panel").showModal();
  if (!q) { slot.replaceChildren(h("p", { class: "k", text: "Type what you're looking for in the search box first, in today's words." })); return; }
  const local = D.periodTerms(q);
  if (!AI.key) {
    lockNote(slot, local.length ? h("p", null, "Without a key, the built-in list already adds: ", h("b", { text: local.join(", ") }), ". Turn on Period words to use them.") : h("p", { class: "k", text: "The built-in list has nothing for these words." }));
    return;
  }
  slot.replaceChildren(h("div", { class: "lamp" }, h("h4", { text: `Asking how people said “${q}”…` }), sh(3)));
  const from = D.P.from, to = D.P.to;
  try {
    const r = await call({ cacheKey: `then|${q}|${from}|${to}`, maxTokens: 900,
      system: "You are a historical lexicographer helping someone search library and museum catalogues. Reply with JSON only.",
      user: `Modern search: "${q}". Years searched: ${fmtYear(from)} to ${fmtYear(to)}.
List how people and cataloguers would actually have worded this, split into 2 to 4 eras that fall inside those years (skip eras with no real record).
For each era give 2 to 5 short search terms (1 to 3 words each) that a catalogue record or newspaper of that time would use, most common first. Use period spellings and names (places, objects, ideas). Never repeat the modern words. No made-up terms.
JSON: {"eras":[{"label":"1840 to 1899","from":1840,"to":1899,"terms":["..."],"why":"one short line"}],"note":"one short line on the biggest shift in wording, or empty"}. Use negative numbers for BC years.` });
    const eras = (r.eras || []).filter(e => e && Array.isArray(e.terms) && e.terms.length).map(e => ({ label: String(e.label || ""), from: +e.from || from, to: +e.to || to, terms: e.terms.map(String).slice(0, 5), why: String(e.why || "") }));
    if (!eras.length) throw new AIErr("empty");
    S.aiTerms = { q, eras };
    const box = h("div", { class: "lamp" }, h("h4", { text: `How they said “${q}”` }), r.note ? h("p", { text: r.note }) : null,
      eras.map(e => h("div", { style: { margin: "10px 0" } }, h("div", { style: "font-weight:600", text: e.label }), e.why ? h("div", { class: "k", text: e.why }) : null,
        h("div", { class: "terms", style: { padding: "6px 0 0" } }, e.terms.map(t => h("span", { class: "t ai", text: t }))))),
      h("div", { class: "row" }, h("button", { class: "btn ai", type: "button", text: "Search with their words", onclick: () => { $("#panel").close(); $("#q").value = q; S.q = q; D.runSearch(); } }),
        h("button", { class: "btn ghost sm", type: "button", text: "Clear these", onclick: () => { S.aiTerms = null; $("#panel").close(); if (S.q) D.runSearch(); } })),
      warn("Matched finds show which old word found them."));
    slot.replaceChildren(box);
  } catch (e) { errNote(slot, e, thenSpeak); }
}

/* ---- 2. Look closer + find its twins ---- */
function detailTools(x, slot) {
  if (x.kind === "account") return accountTools(x, slot);
  const img = x.large || x.thumb;
  if (!img) return;
  const out = h("div");
  const btn = h("button", { class: "btn ai", type: "button" }, h("span", { "aria-hidden": "true", text: "✦ " }), "Look closer");
  btn.addEventListener("click", () => lookCloser(x, out, btn));
  slot.replaceChildren(h("div", { class: "lamp" }, h("h4", { text: "Read this picture" }),
    h("p", { class: "k", text: "The AI studies the image itself: the lettering, the clothes, the printing method, anything odd. Then it can hunt every archive for other copies and versions of it." }),
    h("div", { class: "row" }, btn)), out);
}
async function lookCloser(x, out, btn) {
  if (!AI.key) { lockNote(out); return; }
  btn.disabled = true; out.replaceChildren(h("div", { class: "lamp" }, h("h4", { text: "Looking closely…" }), sh(4)));
  const src = SOURCES[x.src] || {};
  try {
    const r = await callImage({ cacheKey: `look|${x.id}`, maxTokens: 1300,
      system: "You are a curator and print historian. You look at a digitised archive item and say what can actually be seen, plainly. Reply with JSON only.",
      user: `Catalogue says: title "${x.title}"; date ${x.year != null ? fmtYear(x.year) : x.yearText || "unknown"}; by ${x.creator || "unknown"}; held by ${x.holder || src.name || "unknown"}; medium ${x.medium || "unknown"}.
Study the image. Report only what you can see or reasonably infer from it. Where the catalogue looks wrong, say so.
JSON: {"what":"one or two sentences on what this shows","lettering":"any readable text, transcribed, or empty","date":{"guess":"e.g. 1860s","clues":["visible clue"]},"place":{"guess":"","clues":[""]},"technique":"how it was made (e.g. wood engraving, albumen print) and the tell","odd":["details most people would miss"],"twins":[{"query":"2 to 5 word catalogue search likely to find other copies, prints, versions or the same scene","why":"short"}],"period_terms":["words a cataloguer of the time would use for this subject"]}
Give 3 twin queries: the exact work if it has a known title, the scene or subject in period words, and the maker or publication.` }, [x.large, x.thumb]);
    const twins = (r.twins || []).filter(t => t && t.query).slice(0, 3);
    const twinOut = h("div");
    const twinBtn = twins.length ? h("button", { class: "btn ai", type: "button", text: "Find its twins", onclick: () => findTwins(x, twins, twinOut, twinBtn) }) : null;
    out.replaceChildren(h("div", { class: "lamp" }, h("h4", { text: "What the AI sees" }), r.what ? h("p", { text: r.what }) : null,
      r.lettering ? h("p", null, h("span", { class: "k", text: "Lettering: " }), "“" + r.lettering + "”") : null,
      r.date && r.date.guess ? h("p", null, h("span", { class: "k", text: "Date from the picture: " }), r.date.guess, r.date.clues && r.date.clues.length ? h("span", { class: "k", text: ` (${r.date.clues.slice(0, 3).join("; ")})` }) : null) : null,
      r.place && r.place.guess ? h("p", null, h("span", { class: "k", text: "Place: " }), r.place.guess, r.place.clues && r.place.clues.filter(Boolean).length ? h("span", { class: "k", text: ` (${r.place.clues.filter(Boolean).slice(0, 3).join("; ")})` }) : null) : null,
      r.technique ? h("p", null, h("span", { class: "k", text: "Made by: " }), r.technique) : null,
      r.odd && r.odd.length ? h("div", null, h("div", { class: "k", text: "Easy to miss" }), list(r.odd.slice(0, 4))) : null,
      twins.length ? h("div", null, h("div", { class: "k", text: "Where its twins may be hiding" }), list(twins, t => [h("b", { text: t.query }), t.why ? h("span", { class: "k", text: " · " + t.why }) : null])) : null,
      h("div", { class: "row" }, twinBtn), warn()), twinOut);
  } catch (e) { errNote(out, e, () => lookCloser(x, out, btn)); }
  finally { btn.disabled = false; }
}
async function findTwins(x, twins, out, btn) {
  if (btn) btn.disabled = true;
  out.replaceChildren(h("div", { class: "lamp" }, h("h4", { text: "Searching every archive for its twins…" }), sh(2)));
  const keys = ["loc", "wm", "bl", "eu", "aic", "cma", "ia"].filter(k => S.on[k] !== false && !(SOURCES[k].needsKey && !S.keys[SOURCES[k].needsKey]));
  const ctl = new AbortController(); setTimeout(() => ctl.abort(), 45000);
  const found = new Map();
  await Promise.allSettled(twins.flatMap(t => keys.map(k => SOURCES[k].search({ q: t.query, terms: [t.query], from: -10000, to: 1950, kind: "pictures", sort: "best", page: 1, keys: S.keys, signal: ctl.signal })
    .then(r => { for (const y of (r.items || []).slice(0, 4)) if (y.id !== x.id && !found.has(y.id)) found.set(y.id, Object.assign(y, { _q: t.query })); }).catch(() => {}))));
  const items = [...found.values()].slice(0, 24);
  if (btn) btn.disabled = false;
  if (!items.length) { out.replaceChildren(h("div", { class: "lamp" }, h("p", { class: "k", text: "No twins turned up in the archives that answered. Try the searches above by hand with wider years." }))); return; }
  out.replaceChildren(h("div", { class: "lamp" }, h("h4", { text: `${items.length} possible twins from ${new Set(items.map(i => i.src)).size} archives` }),
    h("p", { class: "k", text: "Tap one to open it. Add both to Compare to see them side by side." }),
    h("div", { class: "strip" }, items.map(y => D.card(y)))));
}
function accountTools(x, slot) {
  const out = h("div");
  const btn = h("button", { class: "btn ai", type: "button" }, h("span", { "aria-hidden": "true", text: "✦ " }), "Explain this page");
  btn.addEventListener("click", () => explainPage(x, out, btn));
  slot.replaceChildren(h("div", { class: "lamp" }, h("h4", { text: "Read it like a historian" }),
    h("p", { class: "k", text: "Old print is hard going. The AI retells the story in plain words, explains the old terms, and says what to check." }),
    h("div", { class: "row" }, btn)), out);
}
async function explainPage(x, out, btn) {
  if (!AI.key) { lockNote(out); return; }
  btn.disabled = true; out.replaceChildren(h("div", { class: "lamp" }, h("h4", { text: "Reading the page…" }), sh(3)));
  try {
    await D.enrichCA(x);
    const text = pickText(x);
    if (!text) throw new AIErr("empty");
    const r = await call({ cacheKey: `page|${x.id}`, maxTokens: 1100,
      system: "You are a historian reading old newspapers and books with a curious modern reader. Reply with JSON only.",
      user: `Source: ${x.paper || x.title}, ${x.yearText || fmtYear(x.year)}, ${x.place || ""}. Search was "${x.q || A.q}".
The OCR text below may be garbled; read through the errors. Find the account about the search words.
TEXT:
${text}
JSON: {"story":"the account retold plainly in 2 to 4 sentences, who/what/where/when","claims":["each specific claim the writer makes"],"words":[{"old":"period word or phrase","means":"plain meaning"}],"tone":"is it reported as news, a joke, a hoax, an advert or fiction, and the tell","check":["what a careful reader would verify next"]}` });
    out.replaceChildren(h("div", { class: "lamp" }, h("h4", { text: "In plain words" }), r.story ? h("p", { text: r.story }) : null,
      r.tone ? h("p", null, h("span", { class: "k", text: "How it was meant: " }), r.tone) : null,
      r.claims && r.claims.length ? h("div", null, h("div", { class: "k", text: "What it claims" }), list(r.claims.slice(0, 6))) : null,
      r.words && r.words.length ? h("div", null, h("div", { class: "k", text: "Old words" }), list(r.words.slice(0, 6), w => [h("b", { text: w.old }), " means " + w.means])) : null,
      r.check && r.check.length ? h("div", null, h("div", { class: "k", text: "Worth checking" }), list(r.check.slice(0, 4))) : null, warn()));
  } catch (e) { errNote(out, e, () => explainPage(x, out, btn)); }
  finally { btn.disabled = false; }
}
function pickText(x, n = 2400) {
  const ex = D.plain(String(x.excerpt || "").replace(/\[\[\/?tag\]\]/g, ""));
  const ft = String(x.fulltext || "");
  if (ft.length > 200) {
    const words = String(x.q || A.q || "").toLowerCase().replace(/"/g, "").split(/\s+/).filter(w => w.length > 2);
    const low = ft.toLowerCase(); let at = -1; for (const w of words) { at = low.indexOf(w); if (at >= 0) break; }
    const s = Math.max(0, (at < 0 ? 0 : at) - n / 3);
    return ft.slice(s, s + n);
  }
  return ex;
}

/* ---- 3. Cross-examine the witnesses ---- */
function witnessTools(groups, slot) {
  if (groups.length < 2) { slot.replaceChildren(); return; }
  const out = h("div");
  const btn = h("button", { class: "btn ai sm", type: "button" }, h("span", { "aria-hidden": "true", text: "✦ " }), "Cross-examine the accounts");
  btn.addEventListener("click", () => crossExamine(groups, out, btn));
  slot.replaceChildren(h("div", { class: "row", style: { marginTop: "10px" } }, btn), out);
}
async function crossExamine(groups, out, btn) {
  if (!AI.key) { lockNote(out); return; }
  btn.disabled = true; out.replaceChildren(h("div", { class: "lamp" }, h("h4", { text: `Questioning ${Math.min(groups.length, 8)} separate accounts…` }), sh(4)));
  try {
    const gs = groups.slice(0, 8);
    await Promise.allSettled(gs.map(g => D.enrichCA(g.first)));
    const docs = gs.map(g => `[${g.n}] ${g.first.paper || g.first.title}, ${g.first.place || ""}, ${g.first.yearText || fmtYear(g.first.year)}; reprinted in ${g.list.length - 1} other pages.\n${pickText(g.first, 1100)}`).join("\n\n");
    const r = await call({ cacheKey: `cross|${A.q}|${gs.map(g => g.first.id).join(",")}`, maxTokens: 1500,
      system: "You are a careful historian comparing separate period accounts of what may be the same event, the way a lawyer questions witnesses. OCR text may be garbled. Reply with JSON only.",
      user: `Search: "${A.q}". Each numbered account below is a separately written report (copies are already folded together).
${docs}
Decide which accounts describe the same event. Compare them.
JSON: {"event":"one line: the event most of them describe, or say they are unrelated","agree":["facts that two or more independent accounts share, with [numbers]"],"conflicts":[{"point":"what differs","a":"[n] says ...","b":"[m] says ..."}],"unique":[{"source":"[n]","detail":"something only this account has"}],"first":{"source":"[n]","date":"","why":"why this looks like the original report"},"verdict":{"label":"one of: Well witnessed / Thin / Contradictory / Likely hoax / Unrelated stories","why":"one or two sentences"},"follow":["2 or 3 next searches, as exact phrases to put in the search box"]}` });
    const follow = (r.follow || []).filter(Boolean).slice(0, 3);
    out.replaceChildren(h("div", { class: "lamp" }, h("h4", { text: "The cross-examination" }),
      r.verdict && r.verdict.label ? h("div", null, h("span", { class: "verdict", text: r.verdict.label }), r.verdict.why ? h("p", { text: r.verdict.why }) : null) : null,
      r.event ? h("p", null, h("span", { class: "k", text: "The event: " }), r.event) : null,
      r.agree && r.agree.length ? h("div", null, h("div", { class: "k", text: "Where independent accounts agree" }), list(r.agree.slice(0, 5))) : null,
      r.conflicts && r.conflicts.length ? h("div", null, h("div", { class: "k", text: "Where they disagree" }), h("div", { class: "conf" }, r.conflicts.slice(0, 4).map(c => h("div", null, h("span", { class: "vs", text: c.point }), c.a, h("br"), c.b)))) : null,
      r.unique && r.unique.length ? h("div", null, h("div", { class: "k", text: "Only one witness mentions" }), list(r.unique.slice(0, 4), u => [h("b", { text: u.source + " " }), u.detail])) : null,
      r.first && r.first.source ? h("p", null, h("span", { class: "k", text: "Probably first: " }), `${r.first.source} ${r.first.date || ""}. ${r.first.why || ""}`) : null,
      follow.length ? h("div", null, h("div", { class: "k", text: "Dig next" }), h("div", { class: "row" }, follow.map(f => h("button", { class: "starter", type: "button", text: f, onclick: () => { $("#aq").value = f.replace(/^"|"$/g, ""); A.q = $("#aq").value; D.runAccounts(); window.scrollTo({ top: 0 }); } })))) : null,
      warn("Numbers match the account list above. The AI reads scanned text, which can be garbled.")));
  } catch (e) { errNote(out, e, () => crossExamine(groups, out, btn)); }
  finally { btn.disabled = false; }
}

/* ---- settings + meter ---- */
function paintMeter() {
  const b = $("#meterBtn"); if (!b) return;
  b.hidden = !AI.key;
  b.textContent = "✦ " + (AI.spent < 0.01 ? (AI.spent > 0 ? "<1¢" : "AI on") : "$" + AI.spent.toFixed(2));
  b.title = `AI spend on this phone: $${AI.spent.toFixed(4)}`;
}
async function settings(slot) {
  const key = h("input", { id: "orKey", type: "password", autocomplete: "off", spellcheck: "false", placeholder: "sk-or-…" }); key.value = AI.key;
  const sel = h("select", { id: "orModel" }, h("option", { value: "", text: "Automatic (a fast, cheap model)" }));
  if (AI.model) sel.append(h("option", { value: AI.model, text: AI.model }));
  sel.value = AI.model;
  const nCache = Object.keys(AI.cache).length;
  slot.replaceChildren(h("h3", { text: "AI (optional)" }),
    h("p", { text: "Their words, Look closer, Find its twins, Explain this page and Cross-examine run on your own OpenRouter key. You pay OpenRouter directly, usually well under a cent per use. Answers are kept on this phone, so asking again is free." }),
    h("div", { class: "field" }, h("label", { for: "orKey", text: "OpenRouter key" }), key, h("small", null, "Make one at ", h("a", { href: "https://openrouter.ai/keys", target: "_blank", rel: "noopener", text: "openrouter.ai/keys" }), ". It stays on this phone and goes only to OpenRouter.")),
    h("div", { class: "field" }, h("label", { for: "orModel", text: "Model" }), sel, h("small", { text: "Look closer needs a model that can see pictures. Automatic picks one." })),
    h("div", { class: "row", style: { display: "flex", gap: "8px", flexWrap: "wrap" } },
      h("button", { class: "btn ai", type: "button", text: "Save AI settings", onclick: () => {
        AI.key = key.value.trim(); AI.model = sel.value; store.set("orKey", AI.key); store.set("orModel", AI.model); paintMeter();
        toast(AI.key ? "AI is on" : "AI is off");
      } }),
      h("button", { class: "btn ghost sm", type: "button", text: `Clear ${nCache} saved answer${nCache === 1 ? "" : "s"}`, onclick: e => { AI.cache = {}; store.set("aiCache", {}); e.target.textContent = "Cleared"; } })),
    h("p", { class: "k", style: { marginTop: "8px" }, text: `Spent so far on this phone: $${AI.spent.toFixed(4)}.` }));
  const models = await loadModels();
  if (models.length) {
    const pref = PREF.map(id => models.find(m => m.id === id)).filter(Boolean);
    const rest = models.filter(m => !PREF.includes(m.id) && m.price < 0.00002).sort((a, b) => a.price - b.price).slice(0, 25);
    sel.replaceChildren(h("option", { value: "", text: "Automatic (a fast, cheap model)" }),
      ...pref.concat(rest).map(m => h("option", { value: m.id, text: `${m.name || m.id}${m.vision ? "" : " (no pictures)"}` })));
    if (AI.model && !models.some(m => m.id === AI.model)) sel.append(h("option", { value: AI.model, text: AI.model }));
    sel.value = AI.model;
  }
}

window.DSAI = { thenSpeak, detailTools, witnessTools, settings };
$("#meterBtn") && $("#meterBtn").addEventListener("click", () => D.openSettings());
paintMeter();
})();
