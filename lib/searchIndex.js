// ════════════════════════════════════════════════════════════════════════════
//  MOTEUR DE RECHERCHE — trouve et CLASSE les mots du dictionnaire, en mémoire.
//
//  La base ne sert qu'à charger l'index (au démarrage, puis de temps en temps et
//  seulement si quelqu'un cherche : aucune minuterie, la base Neon peut dormir) et
//  à relire les quelques cartes retenues. Le texte affiché est donc toujours frais.
//
//  Score d'une carte = pertinence du texte (exact > début > contient > approché)
//  + usage courant (niveau HSK, nombre de joueurs qui ont le mot, note de qualité).
// ════════════════════════════════════════════════════════════════════════════
const simptrad = require('./simptrad');
const dictionary = require('./dictionary');

const CJK = /[㐀-鿿豈-﫿]/;
const RELOAD_MS = 6 * 3600 * 1000;

// ── Texte occidental ─────────────────────────────────────────────────────────
const deburr = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const words = (s) => deburr(s.toLowerCase()).replace(/œ/g, 'oe').replace(/['’]s\b/g, '').replace(/['’]/g, ' ').match(/[a-z0-9]+/g) || [];
// Petits mots ignorés en tête de traduction : « to eat » = « eat », « le chat » = « chat ».
const LEAD = { en: new Set(['to', 'a', 'an', 'the', 'be']), fr: new Set(['le', 'la', 'les', 'l', 'un', 'une', 'des', 'du', 'se', 's', 'etre']) };
const STOP = {
  en: new Set('to a an the be is are am was were of in on at for and or it i you he she we they my your me do does did'.split(' ')),
  fr: new Set('le la les l un une des du de d et ou a au aux en je j tu il elle on nous vous ils elles me m te t se s ce c est es suis sont mon ma ton ta'.split(' ')),
};
const IRREGULAR = Object.fromEntries(`went gone:go ate eaten:eat ran:run saw seen:see bought:buy brought:bring thought:think took taken:take gave given:give
came:come knew known:know spoke spoken:speak wrote written:write drank drunk:drink slept:sleep left:leave made:make said:say told:tell got gotten:get felt:feel
found:find lost:lose met:meet paid:pay sat:sit stood:stand taught:teach understood:understand won:win wore worn:wear drove driven:drive flew flown:fly forgot forgotten:forget
began begun:begin broke broken:break chose chosen:choose fell fallen:fall heard:hear held:hold kept:keep sold:sell sent:send sang sung:sing swam:swim threw thrown:throw
children:child men:man women:woman people:person feet:foot teeth:tooth mice:mouse wives:wife knives:knife lives:life leaves:leaf
had has:have did does done:do was were is are am been:be yeux:oeil`.split(/\s+/).join(' ').match(/[a-z ]+:[a-z]+/g).flatMap((g) => {
  const [from, to] = g.trim().split(':'); return from.trim().split(' ').map((w) => [w, to]);
}));
// Racine grossière, appliquée AUX DEUX côtés : seule compte l'égalité des racines.
const rootCache = new Map();
function root(w, lang) {
  const key = lang + w; let r = rootCache.get(key);
  if (r !== undefined) return r;
  r = w;
  if (lang === 'en') {
    r = IRREGULAR[w] || w;
    if (r === w && w.length > 3) {
      if (/ies$/.test(w)) r = w.slice(0, -3) + 'y';
      else if (/(ss|us|is)$/.test(w)) r = w;
      else if (/(x|ch|sh|ss|z)es$/.test(w)) r = w.slice(0, -2);
      else if (/s$/.test(w)) r = w.slice(0, -1);
      else if (/ing$/.test(w) && /[aeiouy]/.test(w.slice(0, -3)) && w.length > 5) r = w.slice(0, -3);
      else if (/ied$/.test(w)) r = w.slice(0, -3) + 'y';
      else if (/ed$/.test(w) && /[aeiouy]/.test(w.slice(0, -2)) && w.length > 4) r = w.slice(0, -2);
      if (r !== w && /([bdgmnprt])\1$/.test(r)) r = r.slice(0, -1);
    }
    if (r.length > 3) r = r.replace(/e$/, '');
  } else if (w.length > 3) {
    r = IRREGULAR[w] || (/eaux$/.test(w) ? w.slice(0, -1) : /aux$/.test(w) ? w.slice(0, -3) + 'al' : w.length > 4 ? w.replace(/(er|ez|ons|ent|ees?|es?|s|x)$/, '') : w.replace(/[sx]$/, ''));
  }
  if (rootCache.size > 60000) rootCache.clear();
  rootCache.set(key, r);
  return r;
}
// Façons différentes de dire la même chose, quand la base n'en connaît qu'une.
const SAME = [
  ['thanks', 'thank you'], ['hi', 'hello'], ['bye', 'goodbye'], ['toilet', 'bathroom', 'restroom', 'toilets'], ['mobile phone', 'cell phone', 'cellphone', 'smartphone', 'mobile'], ['phone', 'telephone', 'cell phone'],
  ['mum', 'mom', 'mother', 'mommy'], ['dad', 'father', 'daddy'], ['movie', 'film'], ['subway', 'metro', 'underground'], ['taxi', 'cab'], ['tasty', 'delicious', 'yummy'],
  ['begin', 'start'], ['kid', 'child'], ['fridge', 'refrigerator'], ['plane', 'airplane'], ['bike', 'bicycle'], ['tv', 'television'], ['ok', 'okay'],
  ['salut', 'bonjour'], ['portable', 'telephone portable'], ['voiture', 'auto'], ['velo', 'bicyclette'], ['toilettes', 'wc'], ['cinema', 'film'],
];

// Distance de frappe (lettres inversées = 1 faute), abandonnée au-delà de `max`.
function typos(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let pp = null; let p = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const c = [i]; let best = i;
    for (let j = 1; j <= b.length; j++) {
      let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (pp && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, pp[j - 2] + 1);
      c.push(v); if (v < best) best = v;
    }
    if (best > max) return max + 1;
    pp = p; p = c;
  }
  return p[b.length];
}

// ── Pinyin ───────────────────────────────────────────────────────────────────
const SYL = new Set((() => {
  const F = {
    '': 'a o e ai ei ao ou an en ang eng er', b: 'a o ai ei ao an en ang eng i ie iao ian in ing u', p: 'a o ai ei ao ou an en ang eng i ie iao ian in ing u', m: 'a o e ai ei ao ou an en ang eng i ie iao iu ian in ing u',
    f: 'a o ei ou an en ang eng u', d: 'a e ai ei ao ou an en ang eng ong i ie iao iu ian ing u uo ui uan un', t: 'a e ai ei ao ou an ang eng ong i ie iao ian ing u uo ui uan un',
    n: 'a e ai ei ao ou an en ang eng ong i ie iao iu ian in iang ing u uo uan v ve', l: 'a o e ai ei ao ou an ang eng ong i ia ie iao iu ian in iang ing u uo uan un v ve',
    g: 'a e ai ei ao ou an en ang eng ong u ua uo uai ui uan un uang', k: 'a e ai ei ao ou an en ang eng ong u ua uo uai ui uan un uang', h: 'a e ai ei ao ou an en ang eng ong u ua uo uai ui uan un uang',
    j: 'i ia ie iao iu ian in iang ing iong u ue uan un', q: 'i ia ie iao iu ian in iang ing iong u ue uan un', x: 'i ia ie iao iu ian in iang ing iong u ue uan un',
    zh: 'a e i ai ei ao ou an en ang eng ong u ua uo uai ui uan un uang', ch: 'a e i ai ao ou an en ang eng ong u ua uo uai ui uan un uang', sh: 'a e i ai ei ao ou an en ang eng u ua uo uai ui uan un uang',
    r: 'e i ao ou an en ang eng ong u ua uo ui uan un', z: 'a e i ai ei ao ou an en ang eng ong u uo ui uan un', c: 'a e i ai ao ou an en ang eng ong u uo ui uan un', s: 'a e i ai ao ou an en ang eng ong u uo ui uan un',
    y: 'a o e ao ou an ang ong i in ing u ue uan un', w: 'a o ai ei an en ang eng u',
  };
  return Object.entries(F).flatMap(([i, f]) => f.split(' ').map((x) => i + x));
})());
const TONE = { '\u0304': 1, '\u0301': 2, '\u030c': 3, '\u0300': 4 };
// « nǐ hǎo », « ni3hao3 », « nihao » → lettres sans ton + ton porté par chaque lettre + coupures.
function letters(s) {
  let out = ''; const tones = []; const cuts = new Set();
  for (const ch of s.toLowerCase().replace(/u:/g, 'v').normalize('NFD')) {
    if (/[a-z]/.test(ch)) { out += ch; tones.push(0); }
    else if (TONE[ch]) { if (out) tones[out.length - 1] = TONE[ch]; }
    else if (ch === '\u0308') { if (out.endsWith('u')) out = out.slice(0, -1) + 'v'; }
    else if (/[1-5]/.test(ch) && out) { if (ch !== '5') tones[out.length - 1] = Number(ch); cuts.add(out.length); }
    else if (out) cuts.add(out.length);
  }
  return { out, tones, cuts };
}
// Découpe en syllabes ; `count` = nombre attendu (caractères du mot), `open` = la
// dernière syllabe peut être en cours de frappe.
function syllables(s, { count = null, open = false } = {}) {
  const { out, tones, cuts } = letters(s);
  if (!out || out.length > 40) return null;
  let best = null; let steps = 0;
  const walk = (at, acc) => {
    if (steps++ > 3000) return;
    if (at === out.length) {
      const cost = (count ? Math.abs(acc.length - count) * 10 : acc.length) + acc.filter((x) => x.length === 1 && !/[aeo]/.test(x)).length * 5;
      if (!best || cost < best.cost) best = { cost, acc: acc.slice() };
      return;
    }
    for (let n = Math.min(6, out.length - at); n >= 1; n--) {
      const piece = out.slice(at, at + n);
      let crosses = false; for (let k = at + 1; k < at + n; k++) if (cuts.has(k)) crosses = true;
      if (crosses || !(SYL.has(piece) || (count && (piece === 'r' || piece === 'n' || piece === 'm' || piece === 'ng')))) continue;
      acc.push(piece); walk(at + n, acc); acc.pop();
    }
  };
  walk(0, []);
  let partial = '';
  if (!best && open) {
    for (let end = out.length - 1; end > 0 && !best; end--) {
      const tail = out.slice(end);
      if (tail.length < 5 && [...SYL].some((y) => y.startsWith(tail))) {
        const head = syllables(out.slice(0, end));
        if (head) { best = { acc: head.syl }; partial = tail; }
      }
    }
  }
  if (!best) return null;
  let at = 0;
  const tone = best.acc.map((y) => { let t = 0; for (let k = at; k < at + y.length; k++) t = tones[k] || t; at += y.length; return t; });
  return { syl: best.acc, tone, partial, flat: out };
}

// ── Index ────────────────────────────────────────────────────────────────────
let pool = null;
const blank = () => ({ mots: new Map(), byMeaning: new Map(), byLang: {}, vocab: {}, zhText: new Map(), maxId: 0, at: Date.now() });
let ix = null;            // { mots, byMeaning, byLang, vocab, maxId, at }
let loading = null;
let dirty = false;

const LOAD = `
  SELECT m.id, m.lang, m.chinese AS t, m.pinyin AS p, m.hsk AS h,
         ARRAY(SELECT ls.meaning_id FROM lexeme_senses ls WHERE ls.mot_id = m.id ORDER BY 1) AS s,
         COALESCE(u.n, 0)::int AS n
  FROM mots m LEFT JOIN (SELECT mot_id, COUNT(*) AS n FROM user_mots GROUP BY mot_id) u ON u.mot_id = m.id
  WHERE m.id > $1 AND m.chinese IS NOT NULL`;

function add(x, r) {
  const hsk = Number(r.h) || 0;
  const m = { id: r.id, lang: r.lang, t: r.t, s: r.s, hsk };
  // Usage courant, 0 → ~54 : niveau HSK + nombre de joueurs qui ont le mot.
  m.common = (hsk ? 34 - (Math.min(hsk, 7) - 1) * 4.5 : 0) + Math.min(20, Math.log2(1 + r.n) * 2.4);
  if (r.common != null) m.common = r.common; // grand dictionnaire : note d'usage fournie
  if (r.lang === 'zh') {
    const same = x.zhText.get(r.t); if (same) same.push(m); else x.zhText.set(r.t, [m]);
    m.len = [...r.t].filter((c) => CJK.test(c)).length;
    // Caractère isolé hors HSK = import de masse (clés, formes rares).
    if (m.len === 1 && !hsk && r.common == null) m.common -= 14;
    m.py = r.p ? syllables(r.p.split('/')[0], { count: m.len }) : null;
  } else {
    // « big / large » ou « ma (particule) » : chaque sens à part, sans les parenthèses.
    m.g = r.t.split(/\s*[/;,]\s*/).map((part) => {
      const w = words(part.replace(/\([^)]*\)/g, ' ')); const all = w.length ? w : words(part);
      let k = 0; while (k < all.length - 1 && LEAD[r.lang]?.has(all[k])) k++;
      // « hello (used when answering the phone) » : sens restreint, moins évident.
      return { w: all.slice(k), narrow: /\([^)]{6,}\)/.test(part) };
    }).filter((g) => g.w.length);
    const voc = x.vocab[r.lang] || (x.vocab[r.lang] = new Map());
    for (const y of new Set(m.g.flatMap((g) => g.w))) { const l = voc.get(y); if (l) l.push(m); else voc.set(y, [m]); }
  }
  x.mots.set(r.id, m);
  (x.byLang[r.lang] || (x.byLang[r.lang] = [])).push(m);
  for (const s of r.s) { const l = x.byMeaning.get(s); if (l) l.push(m); else x.byMeaning.set(s, [m]); }
  if (r.id > x.maxId) x.maxId = r.id;
}

async function reload() {
  if (loading) return loading;
  dirty = false;
  loading = (async () => {
    const { rows } = await pool.query(LOAD, [0]);
    const x = blank();
    // Par paquets : la préparation ne doit pas figer le serveur.
    for (let i = 0; i < rows.length; i += 1500) {
      for (const r of rows.slice(i, i + 1500)) add(x, r);
      await new Promise((ok) => setImmediate(ok));
    }
    ix = x;
  })().finally(() => { loading = null; });
  return loading;
}

// À chaque recherche : l'index est servi tel quel, et rafraîchi derrière si besoin.
async function ready() {
  if (!ix) await reload();
  else if (dirty || Date.now() - ix.at > RELOAD_MS) reload().catch((e) => { dirty = true; console.error('search index:', e.message); });
  return ix;
}
// Mots créés depuis le chargement (par n'importe qui) : ajoutés sans tout relire.
async function catchUp(maxId) {
  if (!ix || !(maxId > ix.maxId)) return false;
  const x = ix; const { rows } = await pool.query(LOAD, [x.maxId]);
  let n = 0; for (const r of rows) if (!x.mots.has(r.id)) { add(x, r); n++; }
  return n > 0;
}

// Mot du dictionnaire tout juste créé : seuls les mots de son sens rejoignent l'index.
async function learn(meaningId) {
  if (!ix) return;
  const x = ix;
  const { rows } = await pool.query(LOAD.replace('m.id > $1', 'm.id IN (SELECT mot_id FROM lexeme_senses WHERE meaning_id = $1)'), [meaningId]);
  const max = x.maxId; // d'autres mots ont pu être créés entre-temps : catchUp les verra
  for (const r of rows) {
    const m = x.mots.get(r.id);
    if (!m) add(x, r);
    else if (!m.s.includes(meaningId)) { m.s.push(meaningId); const l = x.byMeaning.get(meaningId); if (l) l.push(m); else x.byMeaning.set(meaningId, [m]); }
  }
  x.maxId = max;
}

// ── Recherche ────────────────────────────────────────────────────────────────
// Texte occidental : { mot → score } sur la langue `lang`.
function matchWestern(x, raw, lang, { loose: guess = false, synonyms = true } = {}) {
  const hits = new Map();
  const voc = x.vocab[lang]; if (!voc) return hits;
  let q = words(raw); if (!q.length) return hits;
  const whole = q;
  let k = 0; while (k < q.length - 1 && LEAD[lang]?.has(q[k])) k++;
  q = q.slice(k);
  const qr = q.map((w) => root(w, lang));
  const put = (m, s) => { if (s > (hits.get(m) || 0)) hits.set(m, s); };

  // Pour chaque mot tapé : quels mots du vocabulaire lui correspondent, et à quel point.
  const cand = q.map((w, i) => {
    const out = new Map(); const last = i === q.length - 1;
    for (const y of voc.keys()) {
      if (y === w) out.set(y, 1);
      else if (root(y, lang) === qr[i]) out.set(y, 0.94);
      else if (last && w.length >= 2 && y.startsWith(w)) out.set(y, 0.6);
    }
    return out;
  });
  const short = q.length === 1 && q[0].length <= 2; // « ma » : début de mot trop vague
  const score = (g, sure) => {
    // position de chaque mot tapé dans la traduction
    let sum = 0; let found = 0; let first = -1; let inOrder = true; let prev = -1;
    for (let i = 0; i < q.length; i++) {
      let bs = 0; let bp = -1;
      g.w.forEach((y, p) => { const s = sure[i].get(y) || 0; if (s > bs) { bs = s; bp = p; } });
      if (bs) { found++; sum += bs; if (first < 0) first = bp; if (bp < prev) inOrder = false; prev = bp; }
    }
    if (!found) return 0;
    const cover = found / q.length; const quality = sum / found; const extra = g.w.length - found;
    if (cover === 1 && !extra && inOrder) return (quality >= 0.9 ? 100 * quality : short ? 42 : 62) - (g.narrow ? 45 : 0); // toute la traduction
    // « aller à », « look at » : seuls des petits mots dépassent.
    if (cover === 1 && first === 0 && inOrder && quality >= 0.9 && g.w.slice(q.length).every((y) => STOP[lang]?.has(y))) return 90 * quality;
    if (cover === 1) return (first === 0 && inOrder ? 56 : 46) * quality - Math.min(18, extra * 5);
    // Il manque des mots : utile seulement si l'essentiel y est.
    const heavy = q.filter((w) => !STOP[lang]?.has(w)); const got = heavy.filter((w) => { const i = q.indexOf(w); return g.w.some((y) => (sure[i].get(y) || 0) > 0.9); }).length;
    return got && got / heavy.length >= 0.5 ? 30 * (got / heavy.length) - Math.min(14, extra * 4) : 0;
  };
  const collect = (sure) => {
    const seen = new Set();
    for (const c of sure) for (const y of c.keys()) for (const m of voc.get(y)) {
      if (seen.has(m)) continue; seen.add(m);
      let best = 0; for (const g of m.g) { const s = score(g, sure); if (s > best) best = s; }
      if (best > 0) put(m, best);
    }
  };
  collect(cand);

  // Synonymes d'usage : « thanks » doit trouver « thank you ».
  if (synonyms) {
    const said = whole.join(' ');
    for (const group of SAME) if (group.includes(said)) for (const other of group) if (other !== said) {
      for (const [m, s] of matchWestern(x, other, lang, { synonyms: false })) if (s >= 94) put(m, s - 6);
    }
  }
  // Faute de frappe : seulement pour les mots que rien de sérieux n'explique.
  if (guess) {
    if (!cand.every((c) => [...c.values()].some((s) => s > 0.5))) {
      let fixed = false;
      const loose = cand.map((c, i) => {
        if (c.size || q[i].length < 4) return c;
        const max = q[i].length >= 7 ? 2 : 1; const out = new Map(); let best = max;
        for (const y of voc.keys()) { const d = typos(q[i], y, best); if (d <= best) { if (d < best) { out.clear(); best = d; } out.set(y, y[0] === q[i][0] ? 0.92 : 0.86); } }
        if (out.size) fixed = true;
        return out;
      });
      if (fixed) collect(loose);
    }
  }
  return hits;
}

function matchChinese(x, raw, usable) {
  const hits = new Map(); const all = x.byLang.zh || [];
  const q = [...raw].filter((c) => CJK.test(c)).join(''); if (!q) return hits;
  const len = [...q].length;
  for (const m of all) {
    if (!m.t.includes(q) || !usable(m)) continue;
    if (m.t === q) hits.set(m, 110);
    else if (m.t.startsWith(q)) hits.set(m, 60 - Math.min(20, (m.len - len) * 5));
    else hits.set(m, 48 - Math.min(20, (m.len - len) * 5));
  }
  // Phrase ou mot absent du dictionnaire : on montre les mots qui la composent.
  if (len > 1 && ![...hits.values()].some((s) => s >= 100)) {
    const byText = new Map(); for (const m of all) if (m.len && m.len <= 6 && q.includes(m.t) && usable(m)) { const l = byText.get(m.t); if (l) l.push(m); else byText.set(m.t, [m]); }
    let i = 0; let rank = 0; // cartes dans l'ordre de la phrase
    while (i < q.length) {
      let n = Math.min(6, q.length - i); while (n > 0 && !byText.has(q.slice(i, i + n))) n--;
      if (n) { for (const m of byText.get(q.slice(i, i + n))) hits.set(m, 90 - rank * 6 - m.common); rank += 1; }
      i += n || 1;
    }
  }
  return hits;
}

function matchPinyin(x, raw) {
  const hits = new Map();
  if (CJK.test(raw) || !/[a-zü\u00c0-\u01dc]/i.test(raw)) return hits;
  const { out: flat } = letters(raw); if (!flat) return hits;
  const q = syllables(raw, { open: true });
  const initials = !q && /^[a-z]{2,6}$/.test(flat) ? flat : null;
  const toned = q && q.tone.some(Boolean);
  const same = (a, b) => a === b || (a === 'nv' && b === 'nu') || (a === 'lv' && b === 'lu');
  for (const m of x.byLang.zh || []) {
    if (!m.py) continue;
    const w = m.py.syl; let s = 0;
    if (initials) {
      if (w.length === flat.length && w.every((y, i) => y[0] === flat[i])) s = 40;
    }
    if (q) {
      const n = q.syl.length;
      for (let at = 0; at + n <= w.length; at++) {
        let ok = true; for (let i = 0; i < n && ok; i++) ok = same(w[at + i], q.syl[i]);
        if (!ok) continue;
        const rest = w.length - at - n;
        if (q.partial && !(rest && w[at + n].startsWith(q.partial))) continue;
        let v = !at && !rest ? 97 : !at ? (q.partial && rest === 1 ? 64 : 52) : 34;
        if (!(!at && !rest)) v -= Math.min(16, (w.length - n - 1) * 4);
        if (toned) for (let i = 0; i < n; i++) if (q.tone[i] && q.tone[i] !== m.py.tone[at + i]) v -= 45;
        if (v > s) s = v;
      }
    }
    // Frappe en cours : « xih » → xǐhuan, « zhon » → zhōng.
    if (!s && flat.length >= 2 && m.py.flat.startsWith(flat)) s = 44 - Math.min(16, (w.length - 1) * 4);
    if (s > 0) hits.set(m, s);
  }
  return hits;
}

// Renvoie les meilleures cartes [{ id, meaning_id }], la plus pertinente d'abord.
function rank(x, raw, { learning, native, limit = 40 }) {
  const text = raw.trim(); const cjk = CJK.test(text);
  const cards = new Map(); // "mot:sens" → carte
  const put = (m, meaning, s, rel) => {
    const key = `${m.id}:${meaning}`; const old = cards.get(key);
    // Trouvé en tolérant une faute : jamais « évident ».
    if (!old || s > old.s) cards.set(key, { id: m.id, meaning_id: meaning, s, rel: guessing && !old ? rel * 0.8 : Math.max(rel, old?.rel || 0) });
  };
  let best = 0; let guessing = false;
  // Un mot appris anglais/français n'a pas de niveau : on prend celui de son jumeau chinois.
  const common = (m, mates) => (m.lang === 'zh' ? m.common : Math.max(0, ...mates.filter((o) => o.lang === 'zh').map((o) => o.common)));
  // Mot aux multiples traductions : aucune ne le résume vraiment.
  const spread = (mates) => Math.min(10, Math.max(0, mates.filter((o) => o.lang === native).length - 1) * 2);
  const other = (lang) => (lang === learning ? native : learning);
  const usable = (lang) => (m) => m.s.some((id) => (x.byMeaning.get(id) || []).some((o) => o.lang === other(lang) && o !== m));
  // Tons tapés (mǎ, ma3, nü) : c'est du pinyin, pas de l'anglais.
  const pinyinOnly = (learning === 'zh' || native === 'zh') && (/[a-z][1-5]/i.test(text) || /[\u0304\u030c]|u\u0308/i.test(text.normalize('NFD')));
  const search = (guess) => {
    guessing = guess;
    for (const lang of new Set([learning, native])) {
      const found = new Map();
      const take = (h) => { for (const [m, s] of h) if (s > (found.get(m) || 0)) found.set(m, s); };
      if (lang === 'zh') { if (cjk) take(matchChinese(x, simplify(text), usable('zh'))); else take(matchPinyin(x, text)); }
      else if (!cjk && !pinyinOnly) take(matchWestern(x, text, lang, { loose: guess }));
      for (const [m, s] of found) {
        if (s > best) best = s;
        for (const meaning of m.s) {
          const mates = x.byMeaning.get(meaning) || [];
          if (lang === learning) {
            if (mates.some((o) => o.lang === native && o !== m)) put(m, meaning, s + common(m, mates) - spread(mates), s);
          } else for (const o of mates) {
            if (o.lang === learning && o !== m) put(o, meaning, s + common(o, mates) - spread(mates), s);
          }
        }
      }
    }
  };
  search(false);
  if (best < 80) search(true); // rien d'évident : on tolère une faute de frappe
  const list = [...cards.values()].sort((a, b) => b.s - a.s || a.id - b.id);
  // Pas plus de 2 cartes pour un même mot, et rien d'anecdotique derrière de bons résultats.
  const seen = new Map(); const floor = list.length > 3 && list[0].s > 90 ? 38 : 0;
  return list.filter((c) => { const n = seen.get(c.id) || 0; seen.set(c.id, n + 1); return n < 2 && c.s >= floor; }).slice(0, limit);
}

// ── Grand dictionnaire (chinois ↔ anglais) ───────────────────────────────────
// Complète nos cartes avec des mots que la base n'a pas encore. Ses candidats passent
// par un petit index jetable, donc par exactement le même classement que les nôtres.
function known(x, text) { // déjà chez nous AVEC une traduction anglaise
  return (x.zhText.get(text) || []).some((m) => m.s.some((s) => (x.byMeaning.get(s) || []).some((o) => o.lang === 'en')));
}
function rankDictionary(x, raw, mine) {
  const text = raw.trim(); const cjk = CJK.test(text); const q = cjk ? simplify(text) : text;
  const sure = mine.filter((c) => c.rel >= (cjk ? 100 : 85)).length;
  const western = !cjk && !/[a-z][1-5]/i.test(text) && !/[\u0304\u030c]|u\u0308/i.test(text.normalize('NFD'));
  const all = western ? words(text) : []; const heavy = all.filter((w) => !STOP.en.has(w));
  const look = (list) => dictionary.candidates({
    hanzi: cjk ? [...q].filter((c) => CJK.test(c)).join('') : '',
    letters: cjk ? '' : letters(text).out,
    stems: list.map((w) => { const r = root(w, 'en'); return w.startsWith(r) ? r : [r, w]; }),
  }, (w) => known(x, w));
  const build = (found) => {
    const mini = blank();
    for (const e of found) {
      add(mini, { id: e.id, lang: 'zh', t: e.chinese, p: e.pinyin, s: [e.id], n: 0, common: e.usage });
      e.senses.forEach((g, i) => add(mini, { id: -(e.id * 4 + i), lang: 'en', t: g, s: [e.id], n: 0, common: 0 }));
    }
    return mini;
  };
  let out = rank(build(look(heavy)), q, { learning: 'zh', native: 'en', limit: 24 });
  // Rien d'évident nulle part : faute de frappe probable, on corrige sur le vocabulaire du dictionnaire.
  if (!out.length && !sure && heavy.length && !mine.some((c) => c.rel >= 60)) {
    const fixed = heavy.map((w) => dictionary.nearest(w, typos) || w);
    if (fixed.some((w, i) => w !== heavy[i])) out = rank(build(look(fixed)), fixed.join(' '), { learning: 'zh', native: 'en', limit: 24 }).map((c) => ({ ...c, s: c.s - 20, rel: c.rel * 0.86 }));
  }
  return out;
}
// Mot cru cherché exprès : on ne le cache pas derrière les mots courants.
const CRUDE = /\b(vulgar|derog|offensive|taboo|fuck\w*|cunt|shit|penis|dick|cock|pussy|vagina|whore|slut|bitch|masturbat\w*|orgasm|semen|ejaculat\w*|porn\w*|nigger|chink|fellatio|cunnilingus|blowjob|anal sex|oral sex|sexual intercourse|have sex|prostitut\w*|genital\w*|erection|brothel)\b/i;
// Nos mots évidents, puis ceux du dictionnaire qui répondent exactement, puis le reste.
function merge(mine, extra, raw) {
  const cjk = CJK.test(raw); const strong = (c) => c.rel >= (cjk ? 100 : 85);
  const a = mine.filter(strong); const enough = a.length >= 3 && !CRUDE.test(raw); // déjà bien servi : seulement des mots assez courants
  const exact = extra.filter((c) => strong(c) && (!enough || c.usage >= 10)).slice(0, enough ? 3 : 8);
  const rest = extra.filter((c) => !strong(c) && (c.usage >= 5 || CRUDE.test(raw)));
  const list = [...a, ...exact, ...mine.filter((c) => !strong(c))].slice(0, exact.length ? 12 : 8);
  return [...list, ...rest.slice(0, Math.max(cjk && !exact.length ? 4 : 0, 8 - list.length))];
}

// Traditionnel → simplifié (la base est en simplifié).
let simp = null;
function simplify(s) {
  if (!simp && ix) {
    simp = new Map(); const known = new Set();
    for (const m of ix.byLang.zh || []) for (const c of m.t) known.add(c);
    for (const c of known) { const t = simptrad.toTrad(c); if (t && t !== c && !known.has(t)) simp.set(t, c); }
  }
  return [...s].map((c) => simp?.get(c) || c).join('');
}

module.exports = {
  init(p) { pool = p; },
  reload, ready, catchUp, learn, rank, rankDictionary, merge,
  invalidate() { dirty = true; },
  _test: { syllables, typos, root, words },
};
