// ════════════════════════════════════════════════════════════════════════════
//  GRAND DICTIONNAIRE chinois → anglais (~115 000 mots), adapté de CC-CEDICT
//  (MDBG, licence CC BY-SA 4.0). Fichier fabriqué par scripts/build-dictionary.js.
//
//  Il COMPLÈTE la table `mots` sans la remplir : un mot n'y entre que lorsqu'un
//  joueur le capture. D'ici là il porte un numéro virtuel (BASE + ligne), que les
//  apps déjà installées traitent comme n'importe quel mot.
//
//  Tout tient dans quatre longues chaînes (~20 Mo) parcourues directement : pas
//  d'objet par mot, donc peu de mémoire.
// ════════════════════════════════════════════════════════════════════════════
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const BASE = 1000000000; // les vrais ids de `mots` en sont très loin ; tient dans un int4
const FILE = path.join(__dirname, '..', 'data', 'dictionary.txt.gz');
let d = null;

const deburr = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Une colonne = une seule chaîne « \nligne\nligne\n » + la position de chaque ligne.
// Le détour par un Buffer donne une chaîne compacte, qui ne retient pas le fichier entier.
function column(text, enc) {
  const s = Buffer.from('\n' + text + '\n', enc).toString(enc); const at = [];
  for (let p = 0; p >= 0; p = s.indexOf('\n', p + 1)) at.push(p + 1);
  return { text: s, at: Int32Array.from(at) };
}
function load() {
  if (d) return d;
  let part = ['', '', '', '', ''];
  try { part = zlib.gunzipSync(fs.readFileSync(FILE)).toString('utf8').split('\n===\n'); } catch (e) { console.error('dictionary load error:', e.message); }
  const [, heads, py, usage, senses] = part;
  const en = senses.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x00-\xff]/g, (c) => deburr(c).replace(/[^\x00-\xff]/g, ''));
  d = {
    size: heads ? heads.split('\n').length : 0, usage: Uint8Array.from(usage.split('\n'), Number), vocab: null,
    head: column(heads, 'utf16le'), py: column(py, 'latin1'), flat: column(py.replace(/[^A-Za-z\n]/g, '').toLowerCase(), 'latin1'),
    en: column(en, 'latin1'), low: column(deburr(en), 'latin1'),
  };
  return d;
}

const line = (col, i) => col.text.slice(col.at[i], col.at[i + 1] - 1);
function lineAt(col, pos) { let a = 0; let b = d.size - 1; while (a < b) { const m = (a + b + 1) >> 1; if (col.at[m] <= pos) a = m; else b = m - 1; } return a; }
function find(word) {
  load(); let a = 0; let b = d.size - 1;
  while (a <= b) { const m = (a + b) >> 1; const w = line(d.head, m); if (w === word) return m; if (w < word) a = m + 1; else b = m - 1; }
  return -1;
}

// ── Pinyin « nv3 xu5 » → « nǚxu » (mots d'au moins 4 syllabes : séparées) ─────
const MARKS = { a: 'āáǎà', e: 'ēéěè', i: 'īíǐì', o: 'ōóǒò', u: 'ūúǔù', v: 'ǖǘǚǜ' };
function accent(syl) {
  const m = /^([A-Za-z]+)([1-5])?$/.exec(syl); if (!m) return syl;
  const low = m[1].toLowerCase(); const tone = Number(m[2]) || 5; let k = -1;
  if (tone < 5) k = low.includes('a') ? low.indexOf('a') : low.includes('e') ? low.indexOf('e') : low.includes('ou') ? low.indexOf('o') : Math.max(...[...'iouv'].map((v) => low.lastIndexOf(v)));
  return [...m[1]].map((c, i) => { const r = i === k ? MARKS[low[i]][tone - 1] : low[i] === 'v' ? 'ü' : c; return c !== c.toLowerCase() ? r.toUpperCase() : r; }).join('');
}
function pinyin(py) {
  const all = py.split(' '); const s = all.map(accent);
  if (s.length > 3) return s.map((x, i) => (i ? x.toLowerCase() : x)).join(' ');
  return s.map((x, i) => (i ? (/^[aeo]/i.test(all[i]) ? '’' : '') + x.toLowerCase() : x)).join('');
}

const entry = (i) => ({ id: BASE + i, chinese: line(d.head, i), pinyin: pinyin(line(d.py, i)), senses: line(d.en, i).split('; '), usage: d.usage[i] });
const get = (id) => { load(); const i = id - BASE; return Number.isInteger(i) && i >= 0 && i < d.size ? entry(i) : null; };

// Mots qui peuvent répondre à la recherche, les plus prometteurs d'abord (classement fin : searchIndex).
function candidates({ hanzi = '', letters = '', stems = [] }, known, limit = 220) {
  load(); const hits = new Map();
  const put = (i, s) => { if (s > (hits.get(i) ?? -1)) hits.set(i, s); };
  const scan = (col, q, fn) => { for (let p = col.text.indexOf(q); p >= 0; p = col.text.indexOf(q, p + 1)) fn(p); };

  if (hanzi) {
    scan(d.head, hanzi, (p) => { const i = lineAt(d.head, p); const extra = d.head.at[i + 1] - 1 - d.head.at[i] - hanzi.length; put(i, (extra ? 40 : 100) - extra * 5 + d.usage[i]); });
    // Phrase : mots du dictionnaire dont aucun caractère n'est expliqué par un mot à nous.
    if (hanzi.length > 2) {
      const ours = new Array(hanzi.length).fill(false);
      const each = (fn) => { for (let n = Math.min(6, hanzi.length - 1); n > 1; n--) for (let a = 0; a + n <= hanzi.length; a++) fn(a, n, hanzi.slice(a, a + n)); };
      each((a, n, w) => { if (known(w)) ours.fill(true, a, a + n); });
      each((a, n, w) => { if (ours.slice(a, a + n).some(Boolean)) return; const i = find(w); if (i >= 0) { put(i, 60 + n); ours.fill(true, a, a + n); } });
    }
  }
  if (letters.length > 1) scan(d.flat, '\n' + letters, (p) => { const i = lineAt(d.flat, p + 1); const extra = d.flat.at[i + 1] - 1 - d.flat.at[i] - letters.length; put(i, (extra ? 40 : 90) - Math.min(20, extra * 2) + d.usage[i]); });
  if (stems.length) {
    const esc = (s) => s.replace(/[^a-z0-9]/g, '');
    const res = stems.map((s) => `\\b(?:${[].concat(s).map(esc).join('|')})`);
    // On balaie sur le mot le plus long (le plus rare), les autres sont vérifiés ensuite.
    const order = res.slice().sort((a, b) => b.length - a.length); const main = new RegExp(order[0], 'g'); const others = order.slice(1).map((r) => new RegExp(r));
    const whole = new RegExp(`(?:^|; )(?:to |a |an |the |to be )?${res.join('\\w*\\W+(?:\\w+\\W+)?')}\\w{0,3}(?:;|$)`);
    for (let m = main.exec(d.low.text); m; m = main.exec(d.low.text)) {
      const i = lineAt(d.low, m.index); main.lastIndex = d.low.at[i + 1] - 1; // une fois par ligne
      const s = line(d.low, i); if (!others.every((r) => r.test(s))) continue;
      put(i, (whole.test(s) ? 80 : 20) - Math.min(15, s.length / 10) + d.usage[i]);
    }
  }
  const out = [];
  for (const [i] of [...hits].sort((a, b) => b[1] - a[1])) { if (known(line(d.head, i))) continue; out.push(entry(i)); if (out.length >= limit) break; }
  return out;
}

// Mot anglais le plus proche d'une faute de frappe (vocabulaire préparé au premier besoin).
function nearest(word, distance) {
  if (word.length < 5) return null;
  load();
  if (!d.vocab) { d.vocab = new Map(); for (const w of d.low.text.match(/[a-z]{4,}/g) || []) d.vocab.set(w, (d.vocab.get(w) || 0) + 1); }
  if (d.vocab.has(word)) return null;
  let best = word.length >= 7 ? 2 : 1; let pick = null; let score = -1;
  for (const [w, n] of d.vocab) {
    const k = distance(word, w, best); if (k > best) continue;
    const s = (w[0] === word[0] ? 1000 : 0) + Math.min(n, 900);
    if (k < best || s > score) { best = k; score = s; pick = w; }
  }
  return pick;
}

// Traduction anglaise d'un mot chinois, ou '' si introuvable.
function translate(chinese) { const i = chinese ? find(chinese) : -1; return i < 0 ? '' : line(d.en, i); }

module.exports = { BASE, load, get, find, candidates, nearest, translate, _pinyin: pinyin };
