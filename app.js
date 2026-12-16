/* Deep Stacks 2 — one search across the old world's archives.
   Everything in this file works with no AI key. The optional AI layer is in ai.js. */
(() => {
"use strict";

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const store = {
  get(k, d) { try { const v = localStorage.getItem("ds2." + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem("ds2." + k, JSON.stringify(v)); } catch (e) { toast("This phone's storage is full"); } },
  del(k) { try { localStorage.removeItem("ds2." + k); } catch (e) {} }
};
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "text") el.textContent = v;
    else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : String(kid));
  return el;
}
const svg = (d, cls) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); if (cls) s.setAttribute("class", cls); s.innerHTML = d; return s; };
const parser = new DOMParser();
function plain(html) {
  if (html == null) return "";
  const s = String(html);
  if (!/[<&]/.test(s)) return s.replace(/\s+/g, " ").trim();
  return (parser.parseFromString(s, "text/html").body.textContent || "").replace(/\s+/g, " ").trim();
}
const first = v => Array.isArray(v) ? v.find(x => x != null && x !== "") : v;
function yearOf(v) {
  if (v == null) return null;
  if (typeof v === "number") return v >= -12000 && v <= 2100 ? Math.round(v) : null;
  const m = String(v).match(/(?:^|\D)(1\d{3})(?!\d)/);
  return m ? +m[1] : null;
}
const fmtYear = y => y == null ? "" : y < 0 ? `${(-y).toLocaleString()} BC` : y < 1000 ? `AD ${y}` : String(y);
const cut = (s, n) => { s = s || ""; return s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s; };
const fmt = n => Number(n).toLocaleString();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const caps = s => s && s === s.toLowerCase() ? s.replace(/\b([a-z])/g, c => c.toUpperCase()) : (s || "");
function toast(msg, ms = 2600) {
  const t = $("#toast"); t.textContent = msg; t.classList.add("on");
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), ms);
}
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch (e) {
    const ta = h("textarea", { style: "position:fixed;opacity:0;top:0" }); ta.value = text; document.body.append(ta);
    ta.select(); let ok = false; try { ok = document.execCommand("copy"); } catch (x) {} ta.remove(); return ok;
  }
}
async function getJSON(url, { ms = 25000, signal, headers } = {}) {
  const ctl = new AbortController(); let why = "";
  const timer = setTimeout(() => { why = "timeout"; ctl.abort(); }, ms);
  const onAbort = () => { why = "cancel"; ctl.abort(); };
  if (signal) { if (signal.aborted) onAbort(); else signal.addEventListener("abort", onAbort, { once: true }); }
  try {
    const r = await fetch(url, { signal: ctl.signal, headers });
    if (!r.ok) { const e = new Error("HTTP " + r.status); e.status = r.status; throw e; }
    return await r.json();
  } catch (e) {
    if (why) { const e2 = new Error(why); e2.status = why; throw e2; }
    throw e;
  } finally { clearTimeout(timer); if (signal) signal.removeEventListener("abort", onAbort); }
}
function errText(e) {
  const s = e && e.status;
  if (s === 401 || s === 403) return "turned the key down";
  if (s === 429) return "busy, try again in a minute";
  if (s === "timeout") return "didn't answer in time";
  if (s && s >= 500) return "having trouble (" + s + ")";
  if (s) return "error " + s;
  return navigator.onLine === false ? "you're offline" : "couldn't be reached";
}
const quoteT = t => /\s/.test(t) && !/^".*"$/.test(t) ? `"${t.replace(/"/g, "")}"` : t;
const orq = terms => terms.length > 1 ? "(" + terms.map(quoteT).join(" OR ") + ")" : quoteT(terms[0]);
const pad4 = y => String(Math.max(1, y)).padStart(4, "0");
function download(name, text, type) {
  const a = h("a", { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

/* ---------- period words (works offline, no AI) ---------- */
const PERIOD = {
  "ufo": ["airship", "strange light", "fiery object", "aerial visitor"], "flying saucer": ["airship", "strange light", "fiery disk"],
  "alien": ["man from mars", "visitor from another world", "inhabitant of another planet"], "bigfoot": ["wild man", "hairy man", "wild man of the woods"],
  "ghost": ["apparition", "spectre", "phantom"], "psychic": ["clairvoyant", "second sight", "spirit medium"], "hypnosis": ["mesmerism", "animal magnetism"],
  "dinosaur": ["saurian", "antediluvian monster", "fossil reptile"], "meteorite": ["aerolite", "meteoric stone", "thunderstone"], "comet": ["blazing star"],
  "aurora": ["northern lights", "aurora borealis"], "tornado": ["cyclone", "whirlwind"], "hurricane": ["great gale", "tempest"], "flood": ["deluge", "freshet", "inundation"],
  "volcano": ["burning mountain"], "pandemic": ["epidemic", "pestilence"], "plague": ["pestilence"], "tuberculosis": ["consumption", "phthisis"],
  "electricity": ["galvanism", "electrical fluid"], "scientist": ["natural philosopher", "savant"], "archaeology": ["antiquities", "antiquarian"], "archaeologist": ["antiquary", "antiquarian"],
  "robot": ["automaton"], "computer": ["calculating machine", "difference engine"], "airplane": ["flying machine", "aerial ship"], "car": ["horseless carriage", "motor carriage"],
  "bicycle": ["velocipede"], "submarine": ["submarine boat", "diving boat"], "hot air balloon": ["aerostat", "balloon ascension"], "railroad": ["railway"],
  "photograph": ["daguerreotype", "sun picture"], "world's fair": ["exposition", "great exhibition"], "skyscraper": ["tall building", "lofty building"],
  "lighthouse": ["light-house", "pharos"], "cave": ["cavern", "grotto"], "mound": ["tumulus", "barrow", "earthwork"], "burial mound": ["tumulus", "barrow"],
  "star fort": ["bastion fort", "fortification", "citadel"], "castle": ["fortress", "citadel", "keep"], "cathedral": ["minster", "duomo"], "romanesque": ["norman architecture", "saxon architecture"],
  "gothic": ["pointed architecture", "gothic revival"], "giant": ["giant skeleton", "race of giants"], "mummy": ["embalmed body"], "hospital": ["infirmary", "lazaretto"],
  "doctor": ["physician", "surgeon"], "pharmacy": ["apothecary", "chemist"], "police": ["constable", "watchman"],
  "istanbul": ["constantinople", "stamboul"], "beijing": ["peking", "pekin"], "tokyo": ["yedo", "edo"], "mumbai": ["bombay"], "chennai": ["madras"], "kolkata": ["calcutta"],
  "sri lanka": ["ceylon"], "iran": ["persia"], "thailand": ["siam"], "myanmar": ["burma"], "taiwan": ["formosa"], "ghana": ["gold coast"], "zimbabwe": ["rhodesia"],
  "jakarta": ["batavia"], "oslo": ["christiania"], "gdansk": ["danzig"], "izmir": ["smyrna"], "iraq": ["mesopotamia"], "ethiopia": ["abyssinia"], "vietnam": ["annam", "cochin china", "tonkin"],
  "israel": ["palestine", "holy land"], "egypt": ["egypt", "land of the pharaohs"], "new york city": ["new amsterdam", "manhattan"]
};
function periodTerms(q) {
  const ql = " " + q.toLowerCase() + " ", out = [];
  for (const [k, alts] of Object.entries(PERIOD)) {
    const re = new RegExp("[^a-z]" + k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "[^a-z]");
    if (!re.test(ql)) continue;
    for (const a of alts) { const t = ql.replace(re, m => m[0] + a + m[m.length - 1]).trim(); if (t.toLowerCase() !== q.toLowerCase() && !out.includes(t)) out.push(t); }
  }
  return out.slice(0, 5);
}

/* ---------- state ---------- */
const PER = 24;
const ERAS = [["ancient", "Ancient", -10000, 499], ["middle", "Middle Ages", 500, 1399], ["early", "1400 to 1899", 1400, 1899], ["all", "All of history", -10000, 1899]];
const P = Object.assign({ from: -10000, to: 1899, kind: "pictures", style: "any", sort: "best", period: true }, store.get("prefs", {}));
const S = {
  q: "", terms: [], termVia: {}, aiTerms: null, page: 1, seq: 0, ctl: null,
  lists: {}, done: {}, status: {}, totals: {},
  on: Object.assign({ ia: true, loc: true, eu: true, aic: true, cma: true, bl: true, wm: true, fl: false, si: false }, store.get("on", {})),
  keys: Object.assign({ eu: "", fl: "", si: "" }, store.get("keys", {})),
  saved: store.get("saved", []), compare: store.get("compare", []),
  hashes: new Map(), dupeOf: {}, els: new Map()
};
const savePrefs = () => store.set("prefs", P);

/* ---------- archive adapters ----------
   Each returns { items, total, done } (or { skip }) in one shared item shape. */
function item(o) {
  return Object.assign({ id: "", src: "", title: "Untitled", year: null, yearText: "", creator: "", holder: "", place: "", medium: "", desc: "",
    thumb: "", large: "", link: "", kind: "picture", seen: null }, o);
}
function locItem(r) {
  const imgs = (r.image_url || []).map(u => ({ url: u.split("#")[0], w: +((u.match(/[#&]w=(\d+)/) || [])[1] || 0) }));
  if (!imgs.length) return null;
  const iiif = imgs.find(i => /\/full\/[^/]+\/0\/default\.jpg$/.test(i.url));
  let thumb, large;
  if (iiif) { thumb = iiif.url.replace(/\/full\/[^/]+\/0\/default\.jpg$/, "/full/!400,400/0/default.jpg"); large = iiif.url.replace(/\/full\/[^/]+\/0\/default\.jpg$/, "/full/!1400,1400/0/default.jpg"); }
  else { const byW = imgs.slice().sort((a, b) => a.w - b.w); thumb = (byW.find(i => i.w >= 140 && i.w <= 450) || byW[byW.length - 1]).url; large = (byW.filter(i => i.w <= 1400).pop() || byW[byW.length - 1]).url; }
  const fmtd = [].concat(r.original_format || []).join(", ");
  return item({ id: "loc:" + (r.id || r.url), src: "loc", title: cut(plain(r.title) || "Untitled", 200), year: yearOf(r.date) || yearOf(first(r.dates)),
    creator: caps(plain(first(r.contributor))), holder: "Library of Congress", place: caps(plain(first(r.location))), medium: fmtd,
    thumb, large, link: r.url || r.id, desc: cut(plain(first(r.description)), 500), kind: /manuscript|book|text/i.test(fmtd) ? "writing" : "picture" });
}
function interleave(lists) {
  const out = [], max = Math.max(0, ...lists.map(l => l.length));
  for (let i = 0; i < max; i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
}
const WMAPI = "https://commons.wikimedia.org/w/api.php?";
async function commons({ search, from, to, page, signal, allowUndated, src, holder }) {
  const p = new URLSearchParams({
    action: "query", format: "json", origin: "*", generator: "search", gsrnamespace: "6",
    gsrsearch: search, gsrlimit: "50", gsroffset: String((page - 1) * 50),
    prop: "imageinfo", iiprop: "url|extmetadata", iiurlwidth: "500",
    iiextmetadatafilter: "DateTimeOriginal|ObjectName|Artist|Credit|ImageDescription"
  });
  const d = await getJSON(WMAPI + p, { signal });
  const pages = Object.values((d.query && d.query.pages) || {}).sort((a, b) => a.index - b.index);
  const items = [];
  for (const pg of pages) {
    const ii = pg.imageinfo && pg.imageinfo[0]; if (!ii || !ii.thumburl) continue;
    const md = ii.extmetadata || {};
    const dateTxt = plain(md.DateTimeOriginal && md.DateTimeOriginal.value);
    const year = yearOf(dateTxt);
    if (year ? (year < from || year > to) : !allowUndated) continue;
    const name = plain(md.ObjectName && md.ObjectName.value) || pg.title.replace(/^File:/, "").replace(/\.[a-z0-9]+$/i, "").replace(/_/g, " ");
    items.push(item({ id: src + ":" + pg.pageid, src, title: cut(name, 200), year, yearText: year ? "" : cut(dateTxt, 30),
      creator: cut(plain(md.Artist && md.Artist.value), 120), holder: holder || cut(plain(md.Credit && md.Credit.value), 80) || "Wikimedia Commons",
      desc: cut(plain(md.ImageDescription && md.ImageDescription.value), 500),
      thumb: ii.thumburl, large: ii.thumburl.replace(/\/500px-/, "/1280px-"), link: ii.descriptionurl }));
  }
  return { items, total: d.query && d.query.searchinfo ? d.query.searchinfo.totalhits : null, done: !d.continue };
}

const SOURCES = {
  ia: { name: "Internet Archive", short: "Internet Archive", c: "#f2b84b", hgt: 142,
    async search({ terms, from, to, kind, sort, page, signal }) {
      if (to < 1) return { skip: "nothing dated BC" };
      const pics = '(mediatype:image AND format:(JPEG OR PNG OR "JPEG 2000"))';
      const mt = kind === "pictures" ? pics : kind === "writings" ? "mediatype:texts" : `(${pics} OR mediatype:texts)`;
      const p = new URLSearchParams({ q: `${orq(terms)} AND year:[${Math.max(1, from)} TO ${to}] AND ${mt}`, rows: PER, page, output: "json" });
      ["identifier", "title", "year", "date", "mediatype", "downloads", "creator", "subject", "format"].forEach(f => p.append("fl[]", f));
      if (sort === "least") p.append("sort[]", "downloads asc");
      const d = await getJSON("https://archive.org/advancedsearch.php?" + p, { signal });
      const total = d.response.numFound;
      const items = d.response.docs.map(x => item({
        id: "ia:" + x.identifier, src: "ia", iaId: x.identifier, title: cut(plain(first(x.title)) || "Untitled", 200),
        year: yearOf(x.year) || yearOf(x.date), creator: plain(first(x.creator)), holder: "Internet Archive",
        medium: [].concat(x.subject || []).slice(0, 5).join(", "),
        thumb: `https://archive.org/services/img/${encodeURIComponent(x.identifier)}`,
        link: `https://archive.org/details/${encodeURIComponent(x.identifier)}`,
        kind: x.mediatype === "texts" ? "writing" : "picture", seen: typeof x.downloads === "number" ? x.downloads : null
      }));
      return { items, total, done: page * PER >= total };
    } },
  loc: { name: "Library of Congress", short: "Library of Congress", c: "#5bc8f5", hgt: 154,
    async search({ q, from, to, kind, page, signal }) {
      if (to < 1) return { skip: "nothing dated BC" };
      const plan = kind === "pictures" ? [["photos", PER]] : kind === "writings" ? [["manuscripts", 12], ["books", 12]] : [["photos", 16], ["manuscripts", 8]];
      // Only ask for the fields we use: the full answer is ~2 MB, trimmed it's ~50 KB.
      const res = await Promise.allSettled(plan.map(([ep, c]) => getJSON(`https://www.loc.gov/${ep}/?` + new URLSearchParams({ q, dates: `${pad4(from)}/${pad4(to)}`, fo: "json", c, sp: page, at: "results,pagination" }), { ms: 50000, signal })));
      const ok = res.filter(r => r.status === "fulfilled").map(r => r.value);
      if (!ok.length) throw res[0].reason;
      let total = 0, done = true; const lists = [];
      for (const d of ok) {
        total += (d.pagination && (d.pagination.of != null ? d.pagination.of : d.pagination.total)) || 0;
        if (d.pagination && d.pagination.next) done = false;
        lists.push((d.results || []).map(locItem).filter(x => x && x.thumb));
      }
      return { items: interleave(lists), total, done };
    } },
  eu: { name: "Europeana", short: "Europeana", c: "#a493ff", hgt: 130,
    async search({ terms, from, to, kind, page, keys, signal }) {
      const p = new URLSearchParams({ wskey: keys.eu || "api2demo", query: orq(terms), rows: PER, start: (page - 1) * PER + 1, reusability: "open", profile: "standard" });
      p.append("qf", `YEAR:[${from >= 1 ? from : "*"} TO ${to}]`); // undated modern objects (radios, chainsaws) stay out
      p.append("qf", kind === "pictures" ? "TYPE:IMAGE" : kind === "writings" ? "TYPE:TEXT" : "TYPE:(IMAGE OR TEXT)");
      const d = await getJSON("https://api.europeana.eu/record/v2/search.json?" + p, { signal });
      if (d.success === false) { const e = new Error(d.error || "rejected"); e.status = 401; throw e; }
      const items = (d.items || []).map(x => {
        const prev = first(x.edmPreview) || "", by = first(x.edmIsShownBy) || "";
        return item({ id: "eu:" + x.id, src: "eu", title: cut(plain(first(x.title)) || "Untitled", 200), year: yearOf(first(x.year)),
          creator: plain(first(x.dcCreator)), holder: plain(first(x.dataProvider)) || "Europeana", place: plain(first(x.country)),
          desc: cut(plain(first(x.dcDescription)), 500), thumb: prev,
          large: /^https:.*\.(jpe?g|png|gif|webp)(\?|$)/i.test(by) ? by : (prev ? prev.replace(/size=w\d+/, "size=w400") : ""),
          link: String(x.guid || "").split("?")[0] || `https://www.europeana.eu/item${x.id}`, kind: x.type === "TEXT" ? "writing" : "picture" });
      }).filter(x => x.thumb && !(x.year && x.year > to));
      const total = d.totalResults || 0;
      return { items, total, done: page * PER >= total };
    } },
  aic: { name: "Art Institute of Chicago", short: "Art Institute", c: "#ff6f91", hgt: 122,
    async search({ q, from, to, kind, page, signal }) {
      if (kind === "writings") return { skip: "pictures only" };
      if (page * 50 > 1000) return { items: [], total: 0, done: true };
      // A plain query string: the Art Institute's firewall turns away the nested JSON form on some networks.
      const p = new URLSearchParams({ q, limit: "50", page: String(page), fields: "id,title,date_display,date_start,date_end,artist_display,image_id,place_of_origin,medium_display,classification_title,thumbnail,is_public_domain" });
      const d = await getJSON("https://api.artic.edu/api/v1/artworks/search?" + p, { signal, ms: 25000 });
      const base = (d.config && d.config.iiif_url) || "https://www.artic.edu/iiif/2";
      const items = (d.data || []).filter(x => x.image_id && x.is_public_domain && !(x.date_start != null && x.date_start > to) && !(x.date_end != null && x.date_end < from)).map(x => item({
        id: "aic:" + x.id, src: "aic", title: cut(plain(x.title) || "Untitled", 200), year: x.date_start, yearText: x.date_display || "",
        creator: cut(plain(x.artist_display), 120), holder: "Art Institute of Chicago", place: plain(x.place_of_origin),
        medium: [x.classification_title, x.medium_display].filter(Boolean).join(", "), desc: plain(x.thumbnail && x.thumbnail.alt_text),
        thumb: `${base}/${x.image_id}/full/400,/0/default.jpg`, large: `${base}/${x.image_id}/full/843,/0/default.jpg`, link: `https://www.artic.edu/artworks/${x.id}`
      }));
      const total = (d.pagination && d.pagination.total) || 0;
      return { items, total, done: page * 50 >= Math.min(total, 1000) };
    } },
  cma: { name: "Cleveland Museum of Art", short: "Cleveland Museum", c: "#6ee7a8", hgt: 134,
    async search({ q, from, to, kind, page, signal }) {
      if (kind === "writings") return { skip: "pictures only" };
      const p = new URLSearchParams({ q, has_image: "1", cc0: "1", created_after: String(from), created_before: String(to), limit: String(PER), skip: String((page - 1) * PER) });
      const d = await getJSON("https://openaccess-api.clevelandart.org/api/artworks/?" + p, { signal });
      const items = (d.data || []).filter(x => x.images && x.images.web).map(x => item({
        id: "cma:" + x.id, src: "cma", title: cut(plain(x.title) || "Untitled", 200), year: yearOf(x.creation_date_earliest), yearText: x.creation_date || "",
        creator: cut((x.creators || []).map(c => plain(c.description)).join("; "), 120), holder: "Cleveland Museum of Art", place: [].concat(x.culture || []).join(", "),
        medium: [x.type, x.technique].filter(Boolean).join(", "), desc: cut(plain(x.description || x.wall_description), 500),
        thumb: x.images.web.url, large: (x.images.print && x.images.print.url) || x.images.web.url, link: x.url
      }));
      const total = (d.info && d.info.total) || 0;
      return { items, total, done: page * PER >= total };
    } },
  bl: { name: "British Library illustrations", short: "British Library", c: "#ff9a5c", hgt: 126,
    async search({ terms, from, to, kind, page, signal }) {
      if (kind === "writings") return { skip: "pictures only" };
      if (to < 1600) return { skip: "these are from books printed 1600 to 1899" };
      return commons({ search: `${orq(terms.slice(0, 3))} incategory:"Images_from_the_British_Library_Mechanical_Curator_collection"`, from, to, page, signal, allowUndated: true, src: "bl", holder: "British Library" });
    } },
  wm: { name: "Wikimedia Commons", short: "Wikimedia", c: "#4fd1c5", hgt: 138,
    async search({ terms, from, to, kind, page, signal }) {
      if (kind === "writings") return { skip: "pictures only" };
      return commons({ search: `${orq(terms.slice(0, 3))} filetype:bitmap`, from, to, page, signal, src: "wm" });
    } },
  fl: { name: "Flickr Commons", short: "Flickr Commons", c: "#ff8fd8", hgt: 118, needsKey: "fl",
    async search({ q, from, to, kind, page, keys, signal }) {
      if (kind === "writings") return { skip: "pictures only" };
      const p = new URLSearchParams({ method: "flickr.photos.search", api_key: keys.fl, text: q, is_commons: "true", per_page: PER, page,
        extras: "date_taken,owner_name,url_q,url_z,url_l,views,description", format: "json", nojsoncallback: "1" });
      const d = await getJSON("https://api.flickr.com/services/rest/?" + p, { signal });
      if (d.stat !== "ok") { const e = new Error(d.message || "rejected"); e.status = d.code === 100 ? 401 : 500; throw e; }
      const items = [];
      for (const x of d.photos.photo) {
        const desc = plain(x.description && x.description._content);
        const pub = desc.match(/Date of Publication:\s*([^\n]*?\d{4})/i);
        let year = yearOf(pub && pub[1]) || yearOf(x.title);
        const taken = yearOf(x.datetaken);
        if (!year && taken && taken < 1900) year = taken;
        if (year && (year < from || year > to)) continue;
        const thumb = x.url_q || x.url_z; if (!thumb) continue;
        items.push(item({ id: "fl:" + x.id, src: "fl", title: cut(plain(x.title) || "Untitled", 200), year, holder: plain(x.ownername) || "Flickr Commons",
          desc: cut(desc, 500), thumb: x.url_z || thumb, large: x.url_l || x.url_z || thumb, link: `https://www.flickr.com/photos/${x.owner}/${x.id}`, seen: x.views != null ? +x.views : null }));
      }
      return { items, total: +d.photos.total || 0, done: page >= d.photos.pages };
    } },
  si: { name: "Smithsonian", short: "Smithsonian", c: "#c3ec6b", hgt: 146, needsKey: "si",
    async search({ terms, from, to, kind, page, keys, signal }) {
      if (kind === "writings") return { skip: "pictures only" };
      const p = new URLSearchParams({ q: `${orq(terms.slice(0, 3))} AND online_media_type:"Images"`, start: String((page - 1) * PER), rows: String(PER), api_key: keys.si });
      const d = await getJSON("https://api.si.edu/openaccess/api/v1.0/search?" + p, { signal });
      const rows = (d.response && d.response.rows) || [];
      const items = [];
      for (const r of rows) {
        const c = r.content || {}, dn = c.descriptiveNonRepeating || {}, is = c.indexedStructured || {}, ft = c.freetext || {};
        const media = ((dn.online_media || {}).media || [])[0]; if (!media || !media.thumbnail) continue;
        const dtxt = plain(first((ft.date || []).map(x => x.content))) || plain(first(is.date));
        const year = yearOf(dtxt) || (/(\d{3,4})s/.test(first(is.date) || "") ? +RegExp.$1 : null);
        if (year && (year < from || year > to)) continue;
        items.push(item({ id: "si:" + (r.id || dn.record_ID), src: "si", title: cut(plain((dn.title || {}).content || r.title) || "Untitled", 200), year, yearText: year ? "" : cut(dtxt, 30),
          creator: cut(plain(first((ft.name || []).map(x => x.content))), 120), holder: plain(dn.data_source) || "Smithsonian",
          medium: plain(first((ft.physicalDescription || []).map(x => x.content))), thumb: media.thumbnail, large: media.content || media.thumbnail,
          link: dn.record_link || `https://collections.si.edu/search/detail/${encodeURIComponent(r.id || "")}` }));
      }
      const total = (d.response && d.response.rowCount) || 0;
      return { items, total, done: page * PER >= total };
    } }
};
const ORDER = Object.keys(SOURCES);

/* ---------- style filter ---------- */
const DRAWN = /draw|sketch|engrav|etch|lithograph|woodcut|wood-cut|illustrat|water ?colou?r|print|plate|manuscript|illuminat|\bink\b|pencil|gouache|aquatint|mezzotint|caricature|cartoon|painting|chart|map/i;
const PHOTO = /photo|daguerreotype|ambrotype|tintype|albumen|stereograph|glass negative|lantern slide|cabinet card|carte de visite|negative|gelatin silver|salted paper|cyanotype/i;
function styleOk(x) {
  if (P.style === "any") return true;
  const t = `${x.title} ${x.medium} ${x.desc}`;
  if (P.style === "drawn") return x.src === "bl" || (DRAWN.test(t) && !PHOTO.test(x.medium));
  return x.src !== "bl" && x.src !== "aic" && x.src !== "cma" ? PHOTO.test(t) : PHOTO.test(x.medium);
}

/* ---------- picture fingerprints: the same image held by several archives ---------- */
const hashQ = []; let hashing = 0;
function queueHash(x) { if (!x.thumb || S.hashes.has(x.id) || x._hq) return; x._hq = true; hashQ.push(x); pumpHash(); }
function pumpHash() {
  while (hashing < 4 && hashQ.length) {
    const x = hashQ.shift(); hashing++;
    dhash(x.thumb).then(hs => { if (hs) { S.hashes.set(x.id, hs); checkDupe(x, hs); } }).catch(() => {}).finally(() => { hashing--; pumpHash(); });
  }
}
function dhash(url) {
  return new Promise(res => {
    const img = new Image(); img.crossOrigin = "anonymous"; img.referrerPolicy = "no-referrer";
    const t = setTimeout(() => res(null), 12000);
    img.onload = () => {
      clearTimeout(t);
      try {
        const c = document.createElement("canvas"); c.width = 9; c.height = 8; const g = c.getContext("2d", { willReadFrequently: true });
        g.drawImage(img, 0, 0, 9, 8); const d = g.getImageData(0, 0, 9, 8).data;
        const L = i => d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114; let a = 0, b = 0, var_ = 0, prev = null;
        for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
          const i = (y * 9 + x) * 4, v = L(i) > L(i + 4) ? 1 : 0, n = y * 8 + x;
          if (n < 32) a |= v << n; else b |= v << (n - 32);
          if (prev != null) var_ += Math.abs(L(i) - prev); prev = L(i);
        }
        res(var_ < 40 ? null : [a >>> 0, b >>> 0]); // blank or flat images say nothing
      } catch (e) { res(null); } // archive doesn't allow reading its pixels
    };
    img.onerror = () => { clearTimeout(t); res(null); };
    img.src = url;
  });
}
const pop = n => { n = n - ((n >>> 1) & 0x55555555); n = (n & 0x33333333) + ((n >>> 2) & 0x33333333); return (((n + (n >>> 4)) & 0xF0F0F0F) * 0x1010101) >>> 24; };
function checkDupe(x, hs) {
  for (const [id, o] of S.hashes) {
    if (id === x.id || S.dupeOf[id]) continue;
    if (pop(hs[0] ^ o[0]) + pop(hs[1] ^ o[1]) <= 5) {
      const keep = S.byId.get(id); if (!keep || keep.src === x.src && keep.id === x.id) continue;
      S.dupeOf[x.id] = id; scheduleRender(); return;
    }
  }
}

/* ---------- search ---------- */
S.byId = new Map();
function curTerms() {
  const t = [S.q];
  if (S.aiTerms && S.aiTerms.q === S.q) for (const e of S.aiTerms.eras || []) if (e.to >= P.from && e.from <= P.to) for (const w of e.terms || []) if (!t.some(x => x.toLowerCase() === w.toLowerCase())) { t.push(w); S.termVia[w.toLowerCase()] = "ai"; }
  if (P.period) for (const w of periodTerms(S.q)) if (!t.some(x => x.toLowerCase() === w.toLowerCase())) { t.push(w); S.termVia[w.toLowerCase()] = S.termVia[w.toLowerCase()] || "book"; }
  return t.slice(0, 9);
}
function paintTerms() {
  const el = $("#termsLine"), extra = S.terms.slice(1);
  if (!S.q || !extra.length) { el.hidden = true; return; }
  el.hidden = false;
  el.replaceChildren(h("span", { text: "Also calling for " }), ...extra.map(w => h("span", { class: "t" + (S.termVia[w.toLowerCase()] === "ai" ? " ai" : ""), text: w })));
}
function runSearch(fresh = true) {
  if (!S.q) return;
  document.body.classList.add("searched");
  if (fresh) {
    if (S.ctl) S.ctl.abort();
    S.ctl = new AbortController(); S.seq++; S.page = 1; S.lists = {}; S.done = {}; S.status = {}; S.totals = {}; S.dupeOf = {};
    S.terms = curTerms(); paintTerms();
    $("#grid").replaceChildren(); S.els.clear(); window.scrollTo({ top: 0 });
    location.hash = "search";
  } else S.page++;
  const seq = S.seq, page = S.page, signal = S.ctl.signal;
  const ctx = { q: S.q, terms: S.terms, from: P.from, to: P.to, kind: P.kind, sort: P.sort, page, keys: S.keys, signal };
  const jobs = [];
  for (const k of ORDER) {
    const src = SOURCES[k];
    if (!S.on[k]) continue;
    if (src.needsKey && !S.keys[src.needsKey]) { S.status[k] = { key: true }; continue; }
    if (S.done[k]) continue;
    S.status[k] = { wait: true };
    jobs.push(src.search(ctx).then(r => {
      if (seq !== S.seq) return;
      if (r.skip) { S.status[k] = { skip: r.skip }; S.done[k] = true; }
      else {
        S.lists[k] = (S.lists[k] || []).concat(r.items); S.done[k] = r.done; S.totals[k] = r.total;
        S.status[k] = { n: S.lists[k].length };
      }
    }).catch(e => { if (seq !== S.seq || (e && e.status === "cancel")) return; S.status[k] = { err: errText(e) }; S.done[k] = true; })
      .finally(() => { if (seq === S.seq) { paintStacks(); scheduleRender(); } }));
  }
  paintStacks(); scheduleRender();
  $("#moreBtn").hidden = true;
  Promise.allSettled(jobs).then(() => { if (seq === S.seq) { $("#moreBtn").hidden = !ORDER.some(k => S.on[k] && S.lists[k] && !S.done[k]); scheduleRender(); } });
}
let renderPending = false;
function scheduleRender() { if (renderPending) return; renderPending = true; requestAnimationFrame(() => { renderPending = false; renderGrid(); }); }
function mergedItems() {
  const lists = ORDER.filter(k => S.lists[k]).map(k => S.lists[k]);
  let all = interleave(lists);
  const seenKey = new Map(); const out = [];
  let hiddenDupes = 0;
  for (const x of all) {
    S.byId.set(x.id, x);
    if (x.year != null && (x.year < P.from || x.year > P.to)) continue;
    if (P.kind === "pictures" && x.kind === "writing") continue;
    if (!styleOk(x)) continue;
    // same thing listed twice: same title + year, or the same picture by fingerprint
    const key = (x.title || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 70) + "|" + (x.year || "");
    const prev = seenKey.get(key) || (S.dupeOf[x.id] && S.byId.get(S.dupeOf[x.id]));
    if (prev && prev !== x && key.length > 8) { if (prev.src !== x.src) (prev.also = prev.also || new Set()).add(x.src); prev.alsoItems = (prev.alsoItems || []).filter(y => y.id !== x.id).concat([x]); hiddenDupes++; continue; }
    if (S.dupeOf[x.id]) { const p2 = S.byId.get(S.dupeOf[x.id]); if (p2) { if (p2.src !== x.src) (p2.also = p2.also || new Set()).add(x.src); p2.alsoItems = (p2.alsoItems || []).filter(y => y.id !== x.id).concat([x]); hiddenDupes++; continue; } }
    seenKey.set(key, x); out.push(x);
  }
  if (P.sort === "least") out.sort((a, b) => (a.seen == null) - (b.seen == null) || (a.seen || 0) - (b.seen || 0));
  return { out, hiddenDupes };
}
function renderGrid() {
  if (!S.q) return;
  const { out, hiddenDupes } = mergedItems();
  const grid = $("#grid");
  const want = out.map(x => { let el = S.els.get(x.id); if (!el) { el = card(x); S.els.set(x.id, el); } else refreshCard(el, x); return el; });
  // reorder without rebuilding, so images already loading keep loading
  want.forEach((el, i) => { if (grid.children[i] !== el) grid.insertBefore(el, grid.children[i] || null); });
  while (grid.children.length > want.length) grid.lastChild.remove();
  out.forEach(queueHash);
  const waiting = ORDER.filter(k => S.status[k] && S.status[k].wait);
  $("#resbar").hidden = !out.length;
  $("#resCount").textContent = `${fmt(out.length)} finds` + (waiting.length ? ", more arriving" : "");
  const dn = $("#dupeNote"); dn.hidden = !hiddenDupes; dn.textContent = `${hiddenDupes} repeat${hiddenDupes === 1 ? "" : "s"} folded in`;
  const empty = $("#noResults");
  if (!out.length && !waiting.length) {
    empty.hidden = false;
    empty.replaceChildren(h("h3", { text: "Nothing on these shelves" }),
      h("p", { text: P.style !== "any" ? "The style filter may be hiding things. Try Anything, widen the years, or use older words for the same thing." : "Widen the years, switch to Both, or try the words people used back then. Their words, next to the search box, can suggest them." }),
      h("button", { class: "btn ghost sm", type: "button", text: "Show all of history", onclick: () => { setYears(-10000, 1899); runSearch(); } }));
  } else empty.hidden = true;
}
function card(x, opts = {}) {
  const src = SOURCES[x.src] || { name: x.holder, c: "#999" };
  const img = h("img", { src: x.thumb, alt: "", loading: "lazy", decoding: "async", referrerpolicy: "no-referrer", onerror: e => e.target.parentElement.classList.add("noimg") });
  const plate = h("div", { class: "plate" + (x.src === "ia" && x.kind === "writing" ? " contain" : ""), style: `--c:${src.c}` }, img);
  if (!x.thumb) plate.classList.add("noimg");
  const el = h("button", { class: "card", type: "button", style: `--c:${src.c}`, onclick: () => (opts.onOpen || openDetail)(x) },
    plate, h("div", { class: "cap" }, h("div", { class: "t", text: x.title }),
      h("div", { class: "m" }, h("span", { class: "src", text: src.short || src.name }), h("span", { class: "yr", text: x.year != null ? fmtYear(x.year) : cut(x.yearText, 14) }))));
  refreshCard(el, x);
  return el;
}
function refreshCard(el, x) {
  const plate = $(".plate", el); if (!plate) return;
  $$(".seen,.dots,.mine", plate).forEach(n => n.remove());
  if (x.seen != null) plate.append(h("span", { class: "seen" + (x.seen < 50 ? " low" : ""), text: x.seen < 50 ? `seen ${x.seen}×` : `${fmt(x.seen)} views` }));
  if (x.also && x.also.size) plate.append(h("span", { class: "dots", title: "Also held by " + [...x.also].map(k => SOURCES[k] ? SOURCES[k].name : k).join(", ") }, [...x.also].map(k => h("i", { style: `--c:${(SOURCES[k] || {}).c || "#999"}` }))));
  if (isSaved(x.id)) plate.append(h("span", { class: "mine", "aria-label": "Saved" }, svg('<path d="M5 12l5 5 9-10"/>')));
  const via = $(".via", el); if (via) via.remove();
  const v = viaTerm(x); if (v) $(".cap", el).append(h("div", { class: "via", text: "via " + v }));
}
function viaTerm(x) {
  if (!S.terms || S.terms.length < 2) return "";
  const t = (x.title + " " + x.desc).toLowerCase();
  if (t.includes(S.q.toLowerCase())) return "";
  return S.terms.slice(1).find(w => t.includes(w.toLowerCase().replace(/"/g, ""))) || "";
}

/* ---------- the stacks (archive spines) ---------- */
function paintStacks() {
  const wrap = $("#stacks");
  if (!wrap.children.length) for (const k of ORDER) {
    const s = SOURCES[k];
    wrap.append(h("button", { class: "spine", type: "button", "data-k": k, style: `--c:${s.c};--h:${s.hgt}px`, "aria-label": s.name, title: s.name,
      onclick: () => toggleSource(k) }, h("span", { class: "nm", text: s.short }), h("span", { class: "n" })));
  }
  let note = [];
  for (const k of ORDER) {
    const el = $(`.spine[data-k="${k}"]`, wrap), s = SOURCES[k], st = S.status[k] || {};
    const on = !!S.on[k] && !(s.needsKey && !S.keys[s.needsKey]);
    el.setAttribute("aria-pressed", String(on));
    el.classList.toggle("wait", !!st.wait); el.classList.toggle("err", !!st.err); el.classList.toggle("key", !!(s.needsKey && !S.keys[s.needsKey]));
    const n = st.n != null ? st.n : 0, fill = st.n != null ? Math.min(100, 12 + n / (PER * Math.max(1, S.page)) * 88) : 0;
    el.style.setProperty("--fill", (on && S.q && !st.wait ? fill : 0) + "%");
    el.classList.toggle("full", on && S.q && fill >= 55 && !st.wait);
    $(".n", el).textContent = s.needsKey && !S.keys[s.needsKey] ? "key" : st.err ? "!" : st.wait ? "" : st.n != null ? (st.n > 99 ? "99+" : String(st.n)) : st.skip ? "–" : "";
    el.title = `${s.name}${st.err ? ": " + st.err : st.skip ? ": " + st.skip : st.wait ? ": searching" : st.n != null ? `: ${st.n} found` + (S.totals[k] ? ` of ${fmt(S.totals[k])}` : "") : ""}`;
    if (st.err) note.push(`${s.short} ${st.err}`);
  }
  const waiting = ORDER.filter(k => S.status[k] && S.status[k].wait).map(k => SOURCES[k].short);
  const el = $("#stacksNote");
  if (!S.q) el.textContent = "Each spine is an archive. Tap one to leave it out.";
  else if (waiting.length) el.replaceChildren(h("b", { text: waiting.join(", ") }), ` still answering. Finds appear as each shelf replies.` + (note.length ? " " + note.join(". ") + "." : ""));
  else el.textContent = note.length ? note.join(". ") + "." : "Every shelf has answered.";
}
function toggleSource(k) {
  const s = SOURCES[k];
  if (s.needsKey && !S.keys[s.needsKey]) { openSettings(s.needsKey); return; }
  S.on[k] = !S.on[k]; store.set("on", S.on);
  if (!S.on[k]) { delete S.lists[k]; S.status[k] = {}; scheduleRender(); paintStacks(); }
  else if (S.q) { S.done[k] = false; runOne(k); }
  else paintStacks();
}
function runOne(k) {
  const seq = S.seq, signal = S.ctl ? S.ctl.signal : undefined;
  S.status[k] = { wait: true }; paintStacks();
  SOURCES[k].search({ q: S.q, terms: S.terms, from: P.from, to: P.to, kind: P.kind, sort: P.sort, page: 1, keys: S.keys, signal })
    .then(r => { if (seq !== S.seq) return; if (r.skip) S.status[k] = { skip: r.skip }; else { S.lists[k] = r.items; S.done[k] = r.done; S.status[k] = { n: r.items.length }; S.totals[k] = r.total; } })
    .catch(e => { if (seq === S.seq) S.status[k] = { err: errText(e) }; })
    .finally(() => { paintStacks(); scheduleRender(); });
}

/* ---------- filters ---------- */
function bindYears(scope, get, set) {
  const box = $(`[data-years="${scope}"]`);
  const fi = $('[data-y="from"]', box), ti = $('[data-y="to"]', box), fb = $('[data-e="from"]', box), tb = $('[data-e="to"]', box);
  const paint = () => { const { from, to } = get(); fi.value = Math.abs(from); ti.value = Math.abs(to); fb.textContent = from < 0 ? "BC" : "AD"; tb.textContent = to < 0 ? "BC" : "AD"; paintEras(scope, get()); };
  const read = () => {
    let f = Math.abs(parseInt(fi.value, 10) || 0) * (fb.textContent === "BC" ? -1 : 1), t = Math.abs(parseInt(ti.value, 10) || 0) * (tb.textContent === "BC" ? -1 : 1);
    if (t > 1950) t = 1950; if (f < -12000) f = -12000; if (f > t) [f, t] = [t, f];
    set(f, t); paint();
  };
  fi.addEventListener("change", read); ti.addEventListener("change", read);
  fb.addEventListener("click", () => { fb.textContent = fb.textContent === "BC" ? "AD" : "BC"; read(); });
  tb.addEventListener("click", () => { tb.textContent = tb.textContent === "BC" ? "AD" : "BC"; read(); });
  const eras = $(`[data-eras="${scope}"]`);
  if (eras) for (const [k, name, f, t] of ERAS) eras.append(h("button", { class: "chip", type: "button", "data-era": k, text: name, onclick: () => { set(f, t); paint(); } }));
  paint();
  return paint;
}
function paintEras(scope, { from, to }) {
  const eras = $(`[data-eras="${scope}"]`); if (!eras) return;
  for (const b of $$(".chip", eras)) { const e = ERAS.find(x => x[0] === b.dataset.era); b.setAttribute("aria-pressed", String(e[2] === from && e[3] === to)); }
}
let paintSearchYears;
function setYears(f, t) { P.from = f; P.to = t; savePrefs(); if (paintSearchYears) paintSearchYears(); }
function bindSeg(id, get, set) {
  const seg = $(id);
  const paint = () => $$("button", seg).forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === get())));
  seg.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; set(b.dataset.v); paint(); });
  paint(); return paint;
}

/* ---------- saved & compare ---------- */
const isSaved = id => S.saved.some(x => x.id === id);
const slim = x => { const o = {}; for (const k of ["id", "src", "title", "year", "yearText", "creator", "holder", "place", "medium", "desc", "thumb", "large", "link", "kind", "seen", "date", "paper", "excerpt", "note", "savedAt", "clip"]) if (x[k] != null && x[k] !== "") o[k] = x[k]; return o; };
function toggleSave(x, note) {
  const i = S.saved.findIndex(y => y.id === x.id);
  if (i >= 0) S.saved.splice(i, 1); else S.saved.unshift(Object.assign(slim(x), { note: note || "", savedAt: Date.now() }));
  store.set("saved", S.saved); paintCounts(); const el = S.els.get(x.id); if (el) refreshCard(el, x);
  return i < 0;
}
function setNote(id, note) { const s = S.saved.find(y => y.id === id); if (s) { s.note = note; store.set("saved", S.saved); } }
function toggleCompare(x) {
  const i = S.compare.findIndex(y => y.id === x.id);
  if (i >= 0) { S.compare.splice(i, 1); store.set("compare", S.compare); return false; }
  if (S.compare.length >= 4) { toast("Compare holds four. Remove one first."); return null; }
  S.compare.push(slim(x)); store.set("compare", S.compare); return true;
}
function paintCounts() { $("#savedCount").textContent = S.saved.length ? `(${S.saved.length})` : ""; }
function citation(x) {
  const when = x.year != null ? fmtYear(x.year) : x.yearText || x.date || "n.d.";
  return [x.creator, x.title, when, x.holder || (SOURCES[x.src] || {}).name, x.link, "Accessed " + new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })].filter(Boolean).join(". ") + ".";
}
function renderSaved() {
  const g = $("#savedGrid"); g.replaceChildren();
  $("#savedEmpty").hidden = !!S.saved.length;
  $("#savedSub").textContent = S.saved.length ? `${S.saved.length} find${S.saved.length === 1 ? "" : "s"} kept on this phone, with your notes.` : "";
  for (const x of S.saved) {
    const el = card(x); if (x.note) $(".cap", el).append(h("div", { class: "via", style: "color:var(--dim);font-style:italic", text: cut(x.note, 90) }));
    g.append(el);
  }
  const c = $("#cmpGrid"); c.replaceChildren(); $("#cmpEmpty").hidden = !!S.compare.length;
  for (const x of S.compare) {
    const s = SOURCES[x.src] || { c: "#999", name: x.holder };
    c.append(h("div", null, h("div", { class: "plate contain", style: `--c:${s.c}`, onclick: () => openDetail(x) }, h("img", { src: x.large || x.thumb || x.clip || "", alt: "", referrerpolicy: "no-referrer" })),
      h("div", { class: "yr", text: x.year != null ? fmtYear(x.year) : x.yearText || "n.d." }), h("div", { class: "t", text: x.title }),
      h("div", { class: "w", text: [x.place, x.holder || s.name].filter(Boolean).join(", ") }),
      h("button", { class: "btn ghost sm", type: "button", style: { marginTop: "8px" }, text: "Remove", onclick: () => { toggleCompare(x); renderSaved(); } })));
  }
}
function csvOf(list) {
  const cols = ["title", "year", "creator", "holder", "place", "link", "note"];
  const esc = v => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
  return [cols.join(",")].concat(list.map(x => cols.map(c => esc(c === "year" ? (x.year != null ? fmtYear(x.year) : x.yearText || x.date || "") : x[c])).join(","))).join("\n");
}

/* ---------- detail sheet ---------- */
function openSheet(dlg) { if (!dlg.open) { dlg.showModal(); } dlg.querySelector(".sheet-body").scrollTop = 0; }
function closeSheets() { $$("dialog.sheet").forEach(d => d.open && d.close()); }
function sheetTop(label, color) {
  return h("div", { class: "sheet-top" }, h("span", { class: "who", style: color ? `--c:${color}` : null, text: label || "" }),
    h("button", { class: "iconbtn", type: "button", "aria-label": "Close", onclick: e => e.target.closest("dialog").close() }, svg('<path d="M6 6l12 12M18 6 6 18"/>')));
}
function openDetail(x) {
  const s = SOURCES[x.src] || { name: x.holder || "Archive", c: "#999" };
  const body = $("#detailBody");
  const facts = h("dl", { class: "facts" });
  const fact = (k, v) => { if (v) facts.append(h("dt", { text: k }), h("dd", { text: v })); };
  fact("Date", x.year != null ? fmtYear(x.year) + (x.yearText && x.yearText !== String(x.year) ? ` (${x.yearText})` : "") : x.yearText || x.date);
  fact("By", x.creator); fact("Held by", x.holder || s.name); fact("Place", x.place); fact("Medium", cut(x.medium, 160));
  if (x.seen != null) fact("Seen", x.seen < 50 ? `only ${x.seen} times` : `${fmt(x.seen)} views`);
  if (x.alsoItems && x.alsoItems.length) fact("Also at", x.alsoItems.map(y => (SOURCES[y.src] || {}).name || y.holder).join(", "));
  const note = h("textarea", { id: "dNote", placeholder: "What do you notice? Where else have you seen this?" });
  note.value = (S.saved.find(y => y.id === x.id) || {}).note || "";
  note.addEventListener("input", () => { if (isSaved(x.id)) setNote(x.id, note.value); });
  const saveBtn = h("button", { class: "btn primary", type: "button", text: isSaved(x.id) ? "Saved" : "Save", onclick: () => { const on = toggleSave(x, note.value); saveBtn.textContent = on ? "Saved" : "Save"; toast(on ? "Saved on this phone" : "Removed from Saved"); } });
  const inCmp = () => S.compare.some(y => y.id === x.id);
  const cmpBtn = h("button", { class: "btn ghost", type: "button", text: inCmp() ? "In compare" : "Compare", onclick: () => { const r = toggleCompare(x); if (r != null) { cmpBtn.textContent = inCmp() ? "In compare" : "Compare"; toast(r ? `Added. ${S.compare.length} of 4 in Compare` : "Taken out of Compare"); } } });
  const big = x.clipLarge || x.large || x.thumb || x.clip;
  const kids = [sheetTop(s.name, s.c)];
  if (big) kids.push(h("a", { class: "bigplate", href: x.link, target: "_blank", rel: "noopener" }, h("img", { src: big, alt: x.title, referrerpolicy: "no-referrer", onerror: e => { if (x.thumb && e.target.src !== x.thumb) e.target.src = x.thumb; } })));
  kids.push(h("h2", { class: "d-title", id: "dTitle", text: x.title }));
  if (x.excerpt) { const ex = h("div", { class: "excerpt" }); markText(ex, x.excerpt); kids.push(ex); }
  if (x.desc) kids.push(h("p", { style: "color:var(--dim);margin:0 0 12px", text: cut(x.desc, 600) }));
  kids.push(facts);
  if (x.alsoItems && x.alsoItems.length) {
    const strip = h("div", { class: "strip" }, x.alsoItems.map(y => card(y)));
    kids.push(h("div", { class: "k", style: "font-size:13.5px;color:var(--dim)", text: "The same thing at other archives" }), strip);
  }
  const aiSlot = h("div", { id: "aiSlot" });
  kids.push(h("div", { class: "notes" }, h("label", { for: "dNote", text: "Your notes" }), note),
    h("div", { class: "d-actions" }, saveBtn, cmpBtn,
      h("a", { class: "btn ghost", href: x.link, target: "_blank", rel: "noopener", text: "Open at source" }),
      h("button", { class: "btn ghost", type: "button", text: "Copy citation", onclick: async () => toast(await copyText(citation(x)) ? "Citation copied" : "Couldn't copy") }),
      x.paper ? h("button", { class: "btn ghost", type: "button", text: "Other papers that ran it", onclick: () => { closeSheets(); traceReprints(x); } }) : null),
    aiSlot);
  body.replaceChildren(...kids);
  if (window.DSAI && DSAI.detailTools) DSAI.detailTools(x, aiSlot);
  openSheet($("#detail"));
}
function markText(el, s) {
  el.replaceChildren();
  const parts = String(s || "").replace(/\[\[tag\]\]/g, "<mark>").replace(/\[\[\/tag\]\]/g, "</mark>").split(/(<(?:em|b|strong|mark)>.*?<\/(?:em|b|strong|mark)>)/i);
  for (const p of parts) {
    const m = /^<(em|b|strong|mark)>(.*?)<\/\1>$/i.exec(p);
    if (m) el.append(h("mark", { text: plain(m[2]) })); else if (p) el.append((/^\s/.test(p) ? " " : "") + plain(p) + (/\s$/.test(p) ? " " : ""));
  }
}

/* ---------- strange accounts ---------- */
const STATES = ["Alabama","Alaska","Arizona","Arkansas","California","Colorado","Connecticut","Delaware","District of Columbia","Florida","Georgia","Hawaii","Idaho","Illinois","Indiana","Iowa","Kansas","Kentucky","Louisiana","Maine","Maryland","Massachusetts","Michigan","Minnesota","Mississippi","Missouri","Montana","Nebraska","Nevada","New Hampshire","New Jersey","New Mexico","New York","North Carolina","North Dakota","Ohio","Oklahoma","Oregon","Pennsylvania","Rhode Island","South Carolina","South Dakota","Tennessee","Texas","Utah","Vermont","Virginia","Washington","West Virginia","Wisconsin","Wyoming"];
const ACC_TOPICS = ["mysterious airship", "giant skeleton", "sea serpent", "strange light", "ball of fire", "wild man", "petrified man", "ancient fortifications", "mound builders", "buried city", "prehistoric race", "strange animal", "shower of flesh", "dark day", "subterranean noise", "inscribed stone", "strange object", "remarkable phenomenon", "ancient copper", "haunted house"];
const A = Object.assign({ q: "", look: "all", from: 1700, to: 1899, state: "", page: 1, seq: 0, items: [], trace: null, filterGroup: null }, store.get("acc", {}), { items: [], trace: null, filterGroup: null, page: 1 });
const LOC_CA = "https://www.loc.gov/collections/chronicling-america/?";
async function caSearch({ q, state, from, to, c = 20, page = 1, signal }) {
  const f = Math.max(1770, from), t = Math.min(1963, to);
  if (f > t) return { items: [], total: 0, skip: "these newspapers run 1770 to 1963" };
  const p = new URLSearchParams({ q, dates: `${f}/${t}`, fo: "json", c: String(c), sp: String(page), at: "pagination,results" });
  if (state) p.set("fa", "location_state:" + state.toLowerCase());
  let d;
  try { d = await getJSON(LOC_CA + p, { ms: 45000, signal }); }
  catch (e) {
    // The Library of Congress often stalls under load. Ask once more for a smaller page before giving up.
    if (e.status === "cancel" || (signal && signal.aborted)) throw e;
    p.set("c", String(Math.min(c, 10)));
    d = await getJSON(LOC_CA + p, { ms: 40000, signal });
  }
  const items = (d.results || []).map(r => {
    const img = (r.image_url || []).find(u => /\/full\//.test(u)) || "";
    const paper = String(r.title || "").replace(/^Image \d+ of /i, "").replace(/,\s*[A-Z][a-z]+\.? \d{1,2}, \d{4}\s*$/, "");
    const pg = parseInt(first(r.number_page) || "0", 10);
    return item({ id: "ca:" + (r.id || r.url), src: "loc", kind: "account", title: paper || "Newspaper page", paper: paper || "Newspaper", holder: "Library of Congress",
      year: yearOf(r.date), date: String(r.date || ""), yearText: longDate(r.date) + (pg ? `, page ${pg}` : ""),
      place: [caps(first(r.location_city) || ""), caps(first(r.location_state) || "")].filter(Boolean).join(", "),
      base: img.split("/full/")[0], thumb: img ? img.split("#")[0].replace(/\/full\/[^/]+\//, "/full/!400,400/") : "",
      large: img ? img.split("#")[0].replace(/\/full\/[^/]+\//, "/full/!1600,1600/") : "", link: r.url || r.id, wc: r.word_coordinates_url, q });
  });
  return { items, total: (d.pagination && d.pagination.of) || 0, next: !!(d.pagination && d.pagination.next) };
}
function longDate(s) {
  const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s || ""); if (!m) return s || "";
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });
}
function clipRegion(v) {
  const W = +v.width, H = +v.height;
  const boxes = Object.values(v.searchTerms || {}).flat().filter(b => b && b.length === 4);
  if (!W || !H || !boxes.length) return null;
  boxes.sort((a, b) => a[1] - b[1]);
  const anchor = boxes[0];
  const near = boxes.filter(b => Math.abs(b[1] - anchor[1]) < 0.08 * H && Math.abs(b[0] - anchor[0]) < 0.2 * W);
  let x0 = Math.min(...near.map(b => b[0])), y0 = Math.min(...near.map(b => b[1]));
  let x1 = Math.max(...near.map(b => b[0] + b[2])), y1 = Math.max(...near.map(b => b[1] + b[3]));
  const cx = (x0 + x1) / 2, w = Math.max(x1 - x0 + 0.12 * W, 0.24 * W);
  x0 = Math.max(0, cx - w / 2); x1 = Math.min(W, cx + w / 2);
  y0 = Math.max(0, y0 - 0.035 * H); y1 = Math.min(H, Math.max(y1 + 0.1 * H, y0 + 0.16 * H));
  const pc = (a, t) => Math.max(0, Math.min(100, a / t * 100)).toFixed(2);
  return `pct:${pc(x0, W)},${pc(y0, H)},${pc(x1 - x0, W)},${pc(y1 - y0, H)}`;
}
let enrichActive = 0; const enrichWait = [];
function enrichCA(x) {
  if (!x.wc) return Promise.resolve(x);
  if (x._p) return x._p;
  x._p = (async () => {
    if (enrichActive >= 4) await new Promise(r => enrichWait.push(r));
    enrichActive++;
    try {
      const d = await getJSON(x.wc, { ms: 30000 });
      const v = Object.values(d || {})[0] || {};
      x.excerpt = String(v.relevant_snippet || "").replace(/^[\s.…]+|[\s.…]+$/g, "");
      x.fulltext = String(v.full_text || v.text || "") || "";
      const region = x.base ? clipRegion(v) : null;
      if (region) { x.clip = `${x.base}/${region}/!900,900/0/default.jpg`; x.clipLarge = `${x.base}/${region}/!1600,1600/0/default.jpg`; }
    } catch (e) { x.excerpt = x.excerpt || ""; }
    finally { x.enriched = true; enrichActive--; const n = enrichWait.shift(); if (n) n(); }
    return x;
  })();
  return x._p;
}
async function iaFullText({ q, from, to, diaries, page = 1, signal }) {
  if (to < 1) return { items: [], total: 0, skip: "nothing dated BC" };
  let uq = `${q} AND year:[${Math.max(1, from)} TO ${to}]`;
  if (diaries) uq += " AND (title:diary OR title:journal OR subject:diaries OR subject:diary)";
  const p = new URLSearchParams({ service_backend: "fts", user_query: uq, hits_per_page: "20", page: String(page) });
  const d = await getJSON("https://archive.org/services/search/beta/page_production/?" + p, { signal, ms: 35000 });
  const b = d.response && d.response.body; if (!b || !b.hits) return { items: [], total: 0 };
  const items = b.hits.hits.map(hh => {
    const f = hh.fields || {}, hl = (hh.highlight && hh.highlight.text) || [];
    const id = f.identifier;
    return item({ id: `fts:${id}:${f.page_num || 0}`, src: "ia", kind: "account", title: cut(plain(f.title) || id, 200), year: yearOf(f.year) || yearOf(f.date), date: String(f.date || f.year || ""),
      creator: plain(first(f.creator)), holder: "Internet Archive", yearText: f.page_num ? `page ${f.page_num}` : "", book: true,
      thumb: `https://archive.org/services/img/${encodeURIComponent(id)}`, link: "https://archive.org" + (f.__href__ || `/details/${encodeURIComponent(id)}`),
      excerpt: hl.slice(0, 3).join(" … ").replace(/\{\{\{/g, "[[tag]]").replace(/\}\}\}/g, "[[/tag]]"), enriched: true });
  });
  return { items, total: b.hits.total || 0 };
}
function phraseOf(q) { q = q.trim(); return /^".*"$/.test(q) || !/\s/.test(q) ? q : `"${q.replace(/"/g, "")}"`; }
async function runAccounts(fresh = true) {
  if (!A.q) return;
  store.set("acc", { q: A.q, look: A.look, from: A.from, to: A.to, state: A.state });
  document.body.classList.add("asearched");
  if (fresh) { if (A.ctl) A.ctl.abort(); A.ctl = new AbortController(); A.seq++; A.page = 1; A.items = []; A.trace = null; A.filterGroup = null; $("#alist").replaceChildren(); $("#witness").hidden = true; }
  else A.page++;
  const seq = A.seq, signal = A.ctl.signal, phrase = phraseOf(A.q);
  const jobs = [], errs = [];
  const status = $("#accStatus");
  const parts = [];
  if (A.look === "all" || A.look === "papers") parts.push(["Newspapers", caSearch({ q: phrase, state: A.state, from: A.from, to: A.to, c: 20, page: A.page, signal })]);
  if (A.look === "all" || A.look === "books") parts.push(["Books", iaFullText({ q: phrase, from: A.from, to: A.to, page: A.page, signal })]);
  if (A.look === "diaries") parts.push(["Diaries", iaFullText({ q: phrase, from: A.from, to: A.to, diaries: true, page: A.page, signal })]);
  status.textContent = `Reading inside ${parts.map(p => p[0].toLowerCase()).join(" and ")}… the Library of Congress can take half a minute.`;
  let more = false;
  for (const [name, pr] of parts) jobs.push(pr.then(r => {
    if (seq !== A.seq) return;
    if (r.skip) { errs.push(`${name}: ${r.skip}`); return; }
    if (r.next || (r.total && A.page * 20 < r.total)) more = true;
    A.items = A.items.concat(r.items); renderAccounts(); scheduleWitness();
    r.items.filter(x => x.wc).forEach(x => enrichCA(x).then(() => { if (seq === A.seq) { renderAccounts(); scheduleWitness(); } }));
  }).catch(e => { if (seq === A.seq && !(e && e.status === "cancel")) errs.push(name === "Newspapers" && (e.status === "timeout" || e.status >= 500) ? "The Library of Congress newspapers are slow or down right now. Try again later" : `${name} ${errText(e)}`); }));
  await Promise.allSettled(jobs);
  if (seq !== A.seq) return;
  $("#accMore").hidden = !more;
  status.textContent = A.items.length ? `${A.items.length} pages found.` + (errs.length ? " " + errs.join(". ") + "." : "") : (errs.length ? errs.join(". ") + "." : "Nothing printed those exact words in these years. Try older wording, fewer words, or wider years.");
  scheduleWitness();
}
function accRow(x, g) {
  if (g && g.list.length < 2) g = null; // a story printed once needs no tag
  const src = x.book ? SOURCES.ia : SOURCES.loc;
  const ex = h("div", { class: "x" }); if (x.excerpt) markText(ex, x.excerpt); else ex.textContent = x.enriched ? "" : "Reading the page…";
  const tag = g ? h("span", { class: "tag" + (g.first === x ? " first" : ""), style: `--c:${g.c}` }, h("i", { style: `display:inline-block;width:8px;height:8px;border-radius:2px;background:${g.c};margin-right:6px` }), g.first === x ? `First seen · account ${g.n}` : `Copy of account ${g.n}`) : null;
  return h("button", { class: "acc", type: "button", style: `--c:${g ? g.c : src.c}`, onclick: () => openDetail(x) },
    h("img", { src: x.clip || x.thumb, alt: "", loading: "lazy", referrerpolicy: "no-referrer", onerror: e => { e.target.style.visibility = "hidden"; } }),
    h("div", null, h("div", { class: "t", text: x.paper || x.title }), h("div", { class: "m", text: [x.yearText || (x.year && fmtYear(x.year)), x.place, x.book ? x.creator : ""].filter(Boolean).join(" · ") }), ex, tag));
}
function renderAccounts() {
  const list = $("#alist");
  const groupOf = W.groupOf || new Map();
  let items = A.items;
  if (A.filterGroup != null) items = items.filter(x => (groupOf.get(x.id) || {}).n === A.filterGroup);
  list.replaceChildren(...items.map(x => accRow(x, groupOf.get(x.id))));
}
/* witness count: group copies of the same story so you see how many separate reports there were */
const W = { groups: [], groupOf: new Map() };
const GC = ["#ffc94d", "#5bc8f5", "#ff6f91", "#6ee7a8", "#a493ff", "#ff9a5c", "#4fd1c5", "#ff8fd8", "#c3ec6b", "#f2b84b"];
let wTimer;
function scheduleWitness() { clearTimeout(wTimer); wTimer = setTimeout(computeWitness, 400); }
function grams(text, n = 4) {
  const w = String(text).toLowerCase().replace(/\[\[\/?tag\]\]|<\/?[^>]+>/g, " ").replace(/[^a-z\s]/g, " ").split(/\s+/).filter(x => x.length > 1);
  const s = new Set(); for (let i = 0; i + n <= w.length; i++) s.add(w.slice(i, i + n).join(" ")); return s;
}
function computeWitness() {
  const withText = A.items.filter(x => (x.excerpt || "").length > 50);
  const box = $("#witness");
  if (withText.length < 2) { box.hidden = true; W.groups = []; W.groupOf = new Map(); return; }
  const G = withText.map(x => grams(x.excerpt));
  const parent = withText.map((_, i) => i); const find = i => parent[i] === i ? i : (parent[i] = find(parent[i]));
  for (let i = 0; i < withText.length; i++) for (let j = i + 1; j < withText.length; j++) {
    const a = G[i], b = G[j]; if (!a.size || !b.size) continue;
    let common = 0; for (const g of a) if (b.has(g)) common++;
    if (common >= 3 && common / Math.min(a.size, b.size) >= 0.3) parent[find(i)] = find(j);
  }
  const by = new Map();
  withText.forEach((x, i) => { const r = find(i); if (!by.has(r)) by.set(r, []); by.get(r).push(x); });
  const dkey = x => x.date || String(x.year || 9999);
  const groups = [...by.values()].map(list => { list.sort((a, b) => dkey(a) < dkey(b) ? -1 : 1); return { list, first: list[0] }; })
    .sort((a, b) => b.list.length - a.list.length || (dkey(a.first) < dkey(b.first) ? -1 : 1));
  groups.forEach((g, i) => { g.n = i + 1; g.c = GC[i % GC.length]; });
  W.groups = groups; W.groupOf = new Map(); for (const g of groups) for (const x of g.list) W.groupOf.set(x.id, g);
  const copies = withText.length - groups.length;
  box.hidden = false;
  if (!copies) {
    box.replaceChildren(h("div", { class: "w-head" }, h("span", { class: "w-big", text: String(groups.length) }),
      h("span", { class: "w-sub", text: `separate accounts in ${withText.length} pages. None of these pages copies another, so each is its own witness.` })), h("div", { id: "witnessAI" }));
    if (window.DSAI && DSAI.witnessTools) DSAI.witnessTools(groups, $("#witnessAI"));
    renderAccounts(); return;
  }
  const bars = h("div", { class: "w-bars", "aria-hidden": "true" }, groups.slice(0, 40).map(g => h("i", { style: `--c:${g.c};height:${Math.max(10, g.list.length / groups[0].list.length * 100)}%` })));
  const glist = h("div", { class: "w-groups" }, groups.filter(g => g.list.length > 1).slice(0, 8).map(g => h("button", { class: "w-g", type: "button", onclick: () => { A.filterGroup = A.filterGroup === g.n ? null : g.n; renderAccounts(); toast(A.filterGroup ? `Showing account ${g.n} only` : "Showing all pages"); } },
    h("span", { class: "sw", style: `--c:${g.c}` }), h("span", { class: "gt", text: `${g.n}. ${firstWords(g.first.excerpt, 12)}` }),
    h("span", { class: "gn", text: `${g.list.length} page${g.list.length === 1 ? "" : "s"}, from ${(g.first.date && longDate(g.first.date)) || fmtYear(g.first.year) || "an unknown date"}` }))));
  const aiSlot = h("div", { id: "witnessAI" });
  box.replaceChildren(
    h("div", { class: "w-head" }, h("span", { class: "w-big", text: String(groups.length) }),
      h("span", { class: "w-sub", text: `separate account${groups.length === 1 ? "" : "s"} in ${withText.length} pages read.` + (copies ? ` The other ${copies} are copies, the way papers reprinted each other.` : " No copies found.") })),
    bars, glist,
    h("div", { class: "w-actions" }, groups.length && groups[0].list.length > 1 ? h("button", { class: "btn ghost sm", type: "button", text: "Find more copies of the biggest one", onclick: () => traceReprints(groups[0].first) }) : null),
    aiSlot);
  if (window.DSAI && DSAI.witnessTools) DSAI.witnessTools(groups, aiSlot);
  renderAccounts();
}
const firstWords = (s, n) => { const w = plain(String(s || "").replace(/\[\[\/?tag\]\]/g, "")).split(/\s+/); return w.slice(0, n).join(" ") + (w.length > n ? "…" : ""); };
function reprintPhrase(text, q) {
  const words = plain(String(text || "").replace(/\[\[\/?tag\]\]/g, "")).split(/\s+/).map(w => w.replace(/[^A-Za-z'-]/g, ""));
  const ql = (q || "").toLowerCase().replace(/"/g, "");
  for (let len = 7; len >= 5; len--) for (let i = 1; i + len < words.length; i++) {
    const win = words.slice(i, i + len);
    if (win.every(w => /^[A-Za-z'-]{2,}$/.test(w)) && !ql.split(" ").some(qw => qw && win.join(" ").toLowerCase().includes(qw))) return win.join(" ");
  }
  return "";
}
async function traceReprints(x) {
  await enrichCA(x);
  const ph = reprintPhrase(x.excerpt, A.q || x.q);
  if (!ph) { toast("Not enough clean text on this page to match"); return; }
  go("accounts");
  if (A.ctl) A.ctl.abort(); A.ctl = new AbortController(); A.seq++; const seq = A.seq;
  A.trace = ph; A.filterGroup = null;
  $("#accStatus").textContent = `Searching every paper for “${ph}”…`;
  try {
    const y = x.year || A.from;
    const r = await caSearch({ q: `"${ph}"`, from: y, to: y + 2, c: 50, signal: A.ctl.signal });
    if (seq !== A.seq) return;
    const have = new Set(A.items.map(i => i.id));
    const add = r.items.filter(i => !have.has(i.id));
    A.items = A.items.concat(add); renderAccounts();
    add.forEach(i => enrichCA(i).then(() => { if (seq === A.seq) { renderAccounts(); scheduleWitness(); } }));
    $("#accStatus").textContent = `“${ph}” ran in ${r.items.length} page${r.items.length === 1 ? "" : "s"} within two years. ${add.length} new to this list.`;
  } catch (e) { if (seq === A.seq) $("#accStatus").textContent = "Tracing failed: the Library of Congress " + errText(e) + "."; }
}

/* ---------- sections ---------- */
const SECTIONS = [
  { name: "Ancient art and drawings", sub: "Before AD 500", c: "#ff6f91", q: "relief OR vase OR fresco OR papyrus", from: -10000, to: 499, kind: "pictures", style: "any", icon: '<path d="M6 21h12M8 21V9M16 21V9M5 9h14M7 9l5-5 5 5"/>' },
  { name: "Illuminated manuscripts", sub: "Medieval books, painted by hand", c: "#ffc94d", q: "illuminated manuscript", from: 500, to: 1550, kind: "both", style: "any", icon: '<path d="M5 4h10l4 4v12H5z"/><path d="M9 10a3 3 0 1 0 6 0 3 3 0 1 0-6 0"/>' },
  { name: "Bible drawings", sub: "Engraved scenes from old Bibles", c: "#a493ff", q: "bible illustration", from: 1450, to: 1899, kind: "pictures", style: "drawn", icon: '<path d="M4 5h7v15H4zM13 5h7v15h-7z"/><path d="M7.5 9v5M6 10.5h3"/>' },
  { name: "Illustrated newspapers", sub: "Harper's, Leslie's, the London News", c: "#5bc8f5", q: "illustrated newspaper engraving", from: 1840, to: 1899, kind: "pictures", style: "drawn", icon: '<path d="M4 5h13v14H6a2 2 0 0 1-2-2z"/><path d="M17 9h3v8a2 2 0 0 1-2 2M7 9h7M7 12h7M7 15h4"/>' },
  { name: "Sketchbooks and diaries", sub: "Pages people kept for themselves", c: "#6ee7a8", q: "sketchbook OR diary", from: 1500, to: 1899, kind: "both", style: "any", icon: '<path d="M6 3h12v18H6z"/><path d="M9 3v18M12 8h4M12 11h4"/>' },
  { name: "Cities drawn by hand", sub: "Bird's-eye views and street scenes", c: "#ff9a5c", q: "bird's eye view", from: 1450, to: 1899, kind: "pictures", style: "drawn", icon: '<path d="M3 21h18M5 21V11l4-3v13M9 21V6l5-3v18M14 21V9l5 2v10"/>' },
  { name: "People drawn from life", sub: "Portraits sketched in the moment", c: "#4fd1c5", q: "portrait drawing", from: 1400, to: 1899, kind: "pictures", style: "drawn", icon: '<circle cx="12" cy="9" r="4"/><path d="M5 21a7 7 0 0 1 14 0"/>' },
  { name: "Events as artists saw them", sub: "Fires, floods, battles, eclipses", c: "#ff8fd8", q: "fire OR flood OR battle OR eclipse OR earthquake", from: 1500, to: 1899, kind: "pictures", style: "drawn", icon: '<path d="M12 3c2 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-5 3-7 1 2 2 3 3 3 0-3-1-5 0-7z"/>' },
  { name: "Wonders and curiosities", sub: "Monsters, marvels, strange skies", c: "#c3ec6b", q: "monster OR marvel OR curiosity OR prodigy OR comet", from: 1450, to: 1899, kind: "pictures", style: "any", icon: '<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M5 19l3-3M16 8l3-3"/>' }
];
function renderSections() {
  $("#shelves").replaceChildren(...SECTIONS.map(s => h("button", { class: "shelf", type: "button", style: `--c:${s.c}`, onclick: () => openSection(s) },
    svg(s.icon), h("b", { text: s.name }), h("span", { text: s.sub }))));
}
function openSection(s) {
  P.kind = s.kind; P.style = s.style; setYears(s.from, s.to); savePrefs(); paintSegs();
  $("#q").value = s.q; S.q = s.q; go("search"); runSearch();
}

/* ---------- settings ---------- */
function openSettings(focusKey) {
  const body = $("#panelBody");
  const field = (k, label, ph, help) => {
    const inp = h("input", { id: "key-" + k, autocomplete: "off", spellcheck: "false", placeholder: ph }); inp.value = S.keys[k] || "";
    return h("div", { class: "field" }, h("label", { for: "key-" + k, text: label }), inp, h("small", null, help));
  };
  const aiSlot = h("div");
  body.replaceChildren(h("div", { class: "settings" }, sheetTop("Settings"),
    h("h2", { text: "Settings" }),
    h("p", { text: "Internet Archive, Library of Congress, the two museums, the British Library pictures and Wikimedia need no key. Three archives give free keys. Keys stay on this phone." }),
    field("eu", "Europeana key", "Using the shared demo key", ["The demo key works but runs out under load. Get your own at ", h("a", { href: "https://www.europeana.eu/en/apis", target: "_blank", rel: "noopener", text: "europeana.eu/en/apis" }), "."]),
    field("fl", "Flickr key", "Adds Flickr Commons", ["Create one at ", h("a", { href: "https://www.flickr.com/services/apps/create/", target: "_blank", rel: "noopener", text: "flickr.com/services/apps/create" }), ". Pick the non-commercial key."]),
    field("si", "Smithsonian key", "Adds Smithsonian Open Access", ["Sign up at ", h("a", { href: "https://api.data.gov/signup/", target: "_blank", rel: "noopener", text: "api.data.gov/signup" }), ". The key arrives by email."]),
    h("button", { class: "btn primary", type: "button", text: "Save keys", onclick: () => {
      for (const k of ["eu", "fl", "si"]) S.keys[k] = $("#key-" + k).value.trim();
      store.set("keys", S.keys); for (const k of ["fl", "si"]) if (S.keys[k]) S.on[k] = true; store.set("on", S.on);
      paintStacks(); toast("Keys saved"); if (S.q) runSearch();
    } }),
    aiSlot,
    h("h3", { text: "Where view counts come from" }),
    h("p", { text: "Least seen uses the view counts the Internet Archive and Flickr publish. The others don't publish counts, so their finds follow after the counted ones." }),
    h("h3", { text: "Reuse" }),
    h("p", { text: "Most things made before 1900 are public domain in the US, but each archive sets terms for its scans. Check the source page before you sell or publish anything." }),
    h("h3", { text: "The old Deep Stacks" }),
    h("p", null, "The version before this upgrade is still at ", h("a", { href: "https://deep-stacks.netlify.app", target: "_blank", rel: "noopener", text: "deep-stacks.netlify.app" }), ". To bring your saved finds over, use Download JSON there, then Import JSON in Saved here.")));
  if (window.DSAI && DSAI.settings) DSAI.settings(aiSlot);
  openSheet($("#panel"));
  if (focusKey) setTimeout(() => { const el = $("#key-" + focusKey); if (el) el.focus(); }, 250);
}

/* ---------- navigation ---------- */
function go(tab) {
  for (const v of ["search", "accounts", "sections", "saved"]) $("#view-" + v).hidden = v !== tab;
  $$(".tabs button").forEach(b => b.toggleAttribute("aria-current", b.dataset.tab === tab) || b.dataset.tab === tab && b.setAttribute("aria-current", "page"));
  if (tab === "saved") renderSaved();
  if (location.hash !== "#" + tab) history.replaceState(null, "", "#" + tab);
}
let paintSegs = () => {};
function init() {
  paintStacks(); renderSections(); paintCounts();
  paintSearchYears = bindYears("s", () => P, (f, t) => { P.from = f; P.to = t; savePrefs(); });
  const segK = bindSeg("#kindSeg", () => P.kind, v => { P.kind = v; savePrefs(); if (S.q) runSearch(); });
  const segS = bindSeg("#styleSeg", () => P.style, v => { P.style = v; savePrefs(); scheduleRender(); });
  const segO = bindSeg("#sortSeg", () => P.sort, v => { P.sort = v; savePrefs(); if (S.q) runSearch(); });
  paintSegs = () => { segK(); segS(); segO(); };
  const pt = $("#periodTog"); pt.setAttribute("aria-pressed", String(P.period));
  pt.addEventListener("click", () => { P.period = !P.period; pt.setAttribute("aria-pressed", String(P.period)); savePrefs(); if (S.q) runSearch(); });
  $("#filtersBtn").addEventListener("click", e => { const f = $("#filters"); f.hidden = !f.hidden; e.currentTarget.setAttribute("aria-expanded", String(!f.hidden)); });
  $("#searchForm").addEventListener("submit", e => { e.preventDefault(); const q = $("#q").value.trim(); if (!q) { $("#q").focus(); return; } S.q = q; $("#q").blur(); runSearch(); });
  $("#moreBtn").addEventListener("click", () => runSearch(false));
  const st = $("#starters"); st.append(h("span", { class: "lbl", text: "Try one" }));
  for (const w of ["star fort", "aqueduct", "abbey ruins", "comet", "exhibition building", "basilica", "rotunda", "city gate", "automaton"]) st.append(h("button", { class: "starter", type: "button", text: w, onclick: () => { $("#q").value = w; S.q = w; runSearch(); } }));
  $("#thenSpeakBtn").addEventListener("click", () => { if (window.DSAI && DSAI.thenSpeak) DSAI.thenSpeak(); });
  // accounts
  bindYears("a", () => A, (f, t) => { A.from = f; A.to = t; });
  bindSeg("#lookSeg", () => A.look, v => { A.look = v; if (A.q) runAccounts(); });
  const ss = $("#stateSel"); ss.append(h("option", { value: "", text: "All states" }), ...STATES.map(s => h("option", { value: s, text: s }))); ss.value = A.state || "";
  ss.addEventListener("change", () => { A.state = ss.value; if (A.q) runAccounts(); });
  $("#aq").value = A.q || "";
  $("#accForm").addEventListener("submit", e => { e.preventDefault(); const q = $("#aq").value.trim(); if (!q) return; A.q = q; $("#aq").blur(); runAccounts(); });
  $("#accMore").addEventListener("click", () => runAccounts(false));
  const as = $("#accStarters"); as.append(h("span", { class: "lbl", text: "Start with something people wrote about back then" }));
  for (const w of ACC_TOPICS) as.append(h("button", { class: "starter", type: "button", text: w, onclick: () => { $("#aq").value = w; A.q = w; runAccounts(); } }));
  // saved
  $("#dlCsv").addEventListener("click", () => download("deep-stacks-saved.csv", csvOf(S.saved), "text/csv"));
  $("#dlJson").addEventListener("click", () => download("deep-stacks-saved.json", JSON.stringify(S.saved, null, 1), "application/json"));
  $("#importBtn").addEventListener("click", () => $("#importFile").click());
  $("#importFile").addEventListener("change", async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const arr = JSON.parse(await f.text()); const list = Array.isArray(arr) ? arr : arr.saved || [];
      let n = 0; for (const x of list) if (x && x.id && x.title && !isSaved(x.id)) { S.saved.push(slim(x)); n++; }
      store.set("saved", S.saved); paintCounts(); renderSaved(); toast(`${n} find${n === 1 ? "" : "s"} imported`);
    } catch (err) { toast("That file isn't a Deep Stacks JSON download"); }
    e.target.value = "";
  });
  $("#copyCmp").addEventListener("click", async () => toast(await copyText(S.compare.map(citation).join("\n")) ? "Compare list copied" : "Couldn't copy"));
  $("#clearCmp").addEventListener("click", () => { S.compare = []; store.set("compare", []); renderSaved(); });
  // chrome
  $("#openSettings").addEventListener("click", () => openSettings());
  $$(".tabs button").forEach(b => b.addEventListener("click", () => go(b.dataset.tab)));
  $$("dialog.sheet").forEach(d => d.addEventListener("click", e => { if (e.target === d) d.close(); }));
  window.addEventListener("hashchange", () => { const t = location.hash.slice(1); if (["search", "accounts", "sections", "saved"].includes(t)) go(t); });
  const t0 = location.hash.slice(1); go(["search", "accounts", "sections", "saved"].includes(t0) ? t0 : "search");
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
}

window.DS = { $, $$, h, svg, store, toast, getJSON, plain, cut, fmtYear, first, yearOf, copyText, markText, SOURCES, ORDER, P, S, A, W, ERAS,
  runSearch, runAccounts, openDetail, openSettings, periodTerms, closeSheets, card, sheetTop, curTerms, paintTerms, go, item, commons, orq, enrichCA, firstWords, sleep };
init();
})();
