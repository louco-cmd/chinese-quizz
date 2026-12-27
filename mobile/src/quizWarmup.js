// Échauffement avant un quiz : on associe les mots FRAGILES du tirage à leur sens.
// Fonctions pures (aucun score, aucune pièce, rien d'envoyé au serveur).
export const WARM_MIN = 4;      // en dessous, on ne propose rien
const WARM_MAX = 10;
const PER_ROUND = 5;
const FRAGILE = 50;             // score du mode joué, sur 100

export const shuffle = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const senses = (s) => String(s || '').toLowerCase().split(/[;,/、；，]/).map((x) => x.replace(/^(to|a|an|the)\s+/, '').trim()).filter(Boolean);
const clash = (a, b) => a.chinese === b.chinese || senses(a.english).some((x) => senses(b.english).includes(x));

export function warmupWords(words) {
  return shuffle(words).filter((w) => w.chinese && w.english && !((Number(w.score) || 0) >= FRAGILE))
    .sort((a, b) => (Number(a.score) || 0) - (Number(b.score) || 0)).slice(0, WARM_MAX);
}

// Manches équilibrées (7 mots → 4 + 3). Deux mots de même sens ne tombent pas dans la
// même manche quand c'est évitable : sinon la bonne réponse serait ambiguë.
export function warmupRounds(picked) {
  const n = Math.ceil(picked.length / PER_ROUND);
  const size = (i) => Math.floor(picked.length / n) + (i < picked.length % n ? 1 : 0);
  let best = null;
  for (let t = 0; t < 30; t++) {
    const pool = shuffle(picked); const rounds = []; let at = 0; let bad = 0;
    for (let i = 0; i < n; i++) { rounds.push(pool.slice(at, at + size(i))); at += size(i); }
    rounds.forEach((r) => r.forEach((a, i) => r.slice(i + 1).forEach((b) => { if (clash(a, b)) bad++; })));
    if (!best || bad < best.bad) best = { rounds, bad };
    if (!bad) break;
  }
  return best.rounds;
}

// Ordre du quiz après l'échauffement : les mots de la dernière manche n'ouvrent pas le
// quiz (quand il y en a d'autres), pour ne pas répondre de mémoire immédiate.
export function orderAfterWarmup(words, rounds) {
  const fresh = new Set(rounds[rounds.length - 1] || []);
  const early = shuffle(words.filter((w) => !fresh.has(w)));
  const half = Math.ceil(early.length / 2);
  return [...early.slice(0, half), ...shuffle([...early.slice(half), ...fresh])];
}
