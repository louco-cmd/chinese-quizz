// Fabrique data/dictionary.txt.gz à partir de data/cedict.txt.gz (CC-CEDICT).
//   node scripts/build-dictionary.js
// Cinq blocs séparés par une ligne « === » : licence, mots simplifiés (triés), pinyin numéroté,
// note d'usage (0 → 25), sens anglais « ; ». La ligne n de chaque bloc décrit le même mot.
// Le résultat est une ADAPTATION de CC-CEDICT : il reste sous licence CC BY-SA 4.0.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const DATA = path.join(__dirname, '..', 'data');
const HAN = '[\\u3400-\\u9fff\\uf900-\\ufaff]';
const HEAD = new RegExp(`^${HAN}{1,8}$`);
// Gardés, mais notés au plus bas : ils ne passent jamais devant un mot courant.
const VULGAR = /\b(vulgar|derog|offensive|taboo|fuck\w*|cunt|shit|penis|dick|cock|pussy|vagina|whore|slut|bitch|masturbat\w*|orgasm|semen|ejaculat\w*|porn\w*|nigger|chink|fellatio|cunnilingus|blowjob|anal sex|oral sex|sexual intercourse|have sex|prostitut\w*|genital\w*|erection|brothel)\b/i;
const RARE = /\((literary|old|archaic|dialect|bird species of China|Cantonese|HK|historical|arch\.|classical|neologism|Tw)\b|\bold variant|\bdialect\b|\bdynasty\b|\bBuddhis|\bTaiwan\b|\(TCM\)|\((chemistry|geology|botany|zoology|linguistics|astronomy|math\.|physics|biology|electronics)\)/i;
const DROP = /\bsurname\b|\(as in |^CL:|Kangxi radical|radical in Chinese|\b(Taiwan|also|old|Cantonese|Japanese|coll\.|Beijing) pr\.|^also written|^also called|^also transliterated|variant of|^used in |^classifier|^abbr\. (for|of)|^abbreviation|^equivalent (to|of)|^same as|^cf\.? /i;

const lines = zlib.gunzipSync(fs.readFileSync(path.join(DATA, 'cedict.txt.gz'))).toString('utf8').split(/\r?\n/);
const raw = new Map(); // mot → [{ py, senses }]
for (const l of lines) {
  const m = /^(\S+) (\S+) \[([^\]]*)\] \/(.+)\/\s*$/.exec(l);
  if (!m || !HEAD.test(m[2])) continue;
  const e = { py: m[3], senses: m[4].split('/').map((s) => s.trim()).filter(Boolean) };
  if (raw.has(m[2])) raw.get(m[2]).push(e); else raw.set(m[2], [e]);
}

// Un sens brut → traductions courtes, sans parenthèse, virgule ni renvoi chinois.
function clean(sense, proper) {
  if (DROP.test(sense)) return [];
  return sense.replace(/\([^()]*\([^()]*\)[^()]*\)/g, ' ').replace(/\([^()]*\)/g, ' ').split(/\s*;\s*/).map((part) => {
    if (DROP.test(part)) return '';
    let s = part.replace(new RegExp(`${HAN}+(\\|${HAN}+)?(\\s*\\[[^\\]]*\\])?`, 'g'), '\u0001').replace(/\[[^\]]*\]/g, '');
    s = s.replace(/^\s*(lit|fig)\.( and fig\.)?\s*/i, '').split(/\s*[,:]\s/)[0];
    if (s.includes('\u0001')) return '';
    s = s.replace(/\bsb\b/g, 'somebody').replace(/\bsth\b/g, 'something').replace(/\bsw\b/g, 'somewhere')
      .replace(/\s+/g, ' ').replace(/\s+([.!?])/g, '$1').replace(/^[\s.,–-]+|[\s.,–-]+$/g, '');
    if (proper) s = s.replace(/^(\S+(?: \S+)?) (?:municipality|city)$/i, '$1');
    if (!/^(a|an|the) (few|lot|bit|little)\b/i.test(s)) s = s.replace(/^(a|an) (?=\w{2})/i, '');
    return s;
  }).filter((s) => /[a-z]{2}/i.test(s) && s.length <= 60 && !/^(see|e\.g|i\.e|etc|esp)\b/i.test(s) && !/[()[\]\t]/.test(s) && !/\b(these|such) /i.test(s) && (s.split('"').length % 2 === 1));
}

const isProper = (py) => /^[A-Z]/.test(py);
function entry(word, depth = 0) {
  let best = null;
  for (const r of raw.get(word) || []) {
    const out = []; const seen = new Set(); let where = 99;
    r.senses.forEach((s, i) => clean(s, isProper(r.py)).forEach((g) => { const k = g.toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(g); where = Math.min(where, i); } }));
    // « see 西安市 », « erhua variant of… », « abbr. for… » : on suit le renvoi.
    if (!out.length && depth < 2) {
      for (const s of r.senses) {
        const m = new RegExp(`^(?:see(?: also)?|erhua variant of|abbr\\. for|also written) (?:${HAN}+\\|)?(${HAN}+)`).exec(s);
        const to = m && m[1] !== word && entry(m[1], depth + 1);
        if (to) { out.push(...to.senses); break; }
      }
    }
    if (!out.length) continue;
    // Plusieurs lectures : la plus fournie, nom commun de préférence.
    const v = Math.min(out.length, 6) + (isProper(r.py) ? 0 : 3) - (r.senses.some((s) => RARE.test(s)) ? 2 : 0);
    if (!best || v > best.v) best = { v, py: r.py, senses: out.slice(0, 3), all: r.senses, count: out.length };
  }
  return best;
}

// Usage : un mot (ou un caractère) courant sert à en former beaucoup d'autres.
const inWords = new Map(); const chars = new Map();
for (const w of raw.keys()) {
  const cs = [...w]; for (const c of new Set(cs)) chars.set(c, (chars.get(c) || 0) + 1);
  for (let i = 0; i < cs.length; i++) for (let n = 2; n <= 4 && i + n <= cs.length; n++) if (n < cs.length) { const p = cs.slice(i, i + n).join(''); if (raw.has(p)) inWords.set(p, (inWords.get(p) || 0) + 1); }
}
function usage(w, e) {
  const n = w.length; const all = e.all.join('/');
  let s = n === 1 ? 2 : n === 2 ? 9 : n === 3 ? 8 : n === 4 ? 5 : 2;
  if (n > 1) s += Math.min(7, Math.log2(1 + (inWords.get(w) || 0)) * 1.8);
  s += Math.min(4, (Math.min(...[...w].map((c) => Math.log2(chars.get(c) || 1))) - 4) * 0.8);
  if (/CL:/.test(all)) s += 3;
  s += Math.min(2, e.count * 0.5);
  if (isProper(e.py)) s -= 5;
  if (RARE.test(all)) s -= 7;
  if (/\bvariant of\b/.test(all)) s -= 3;
  return Math.max(0, Math.min(25, Math.round(s)));
}

const out = []; let vulgar = 0;
for (const w of raw.keys()) {
  const e = entry(w); if (!e) continue;
  const crude = e.all.some((s) => VULGAR.test(s)); if (crude) vulgar++;
  const py = e.py.replace(/u:/g, 'v').replace(/[^A-Za-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
  out.push([w, py, crude ? Math.min(2, usage(w, e)) : usage(w, e), e.senses.join('; ')]);
}
out.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
const head = `# Adapted from CC-CEDICT (MDBG, https://cc-cedict.org), ${(/date=(\S+)/.exec(lines.slice(0, 40).join(' ')) || [])[1] || ''}. Licence: CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0/. Changes: simplified headwords only, shortened English senses, usage score added.`;
fs.writeFileSync(path.join(DATA, 'dictionary.txt.gz'), zlib.gzipSync([head, ...[0, 1, 2, 3].map((k) => out.map((r) => r[k]).join('\n'))].join('\n===\n'), { level: 9 }));
console.log(`${out.length} mots (${vulgar} vulgaires, classés en dernier), ${Math.round(fs.statSync(path.join(DATA, 'dictionary.txt.gz')).size / 1024)} Ko`);
