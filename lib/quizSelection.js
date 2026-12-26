// ════════════════════════════════════════════════════════════════════════════
//  SÉLECTION DES MOTS D'UN QUIZ — petit groupe de travail invisible.
//  Au lieu de tirer au hasard dans toute la collection (un mot revenait trop
//  rarement pour être retenu), on fait tourner un groupe d'environ 15 mots : ils
//  reviennent jusqu'à être maîtrisés, puis de nouveaux prennent leur place.
//  Aucun état stocké : le groupe se déduit de la progression (les mots commencés,
//  non maîtrisés, vus le plus récemment). Les filtres (HSK, pack, niveau) sont
//  appliqués AVANT : le groupe se forme donc à l'intérieur du filtre.
// ════════════════════════════════════════════════════════════════════════════
const GROUP_SIZE = 15;     // mots en cours d'apprentissage
const GROUP_SHARE = 0.75;  // part du quiz réservée au groupe (le reste = révision)
const MAX_NEW = 5;         // nouveaux mots par quiz, sauf s'il n'y a rien d'autre
const MASTERED = 85;       // même seuil que les statistiques
const MAX_STUBBORN = 5;    // mots souvent ratés dans le groupe, pour ne pas le bloquer

const seen = (w) => (w.last_seen ? new Date(w.last_seen).getTime() : 0);

function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Nouveaux mots : niveau le plus facile d'abord, un mot sans niveau tous les cinq.
// mots.hsk est du TEXTE : '1'…'7' en chinois, 'A1'…'B2' en anglais/français.
function orderNew(words) {
  const mixed = shuffle(words);
  const hsk = mixed.filter((w) => w.hsk != null).sort((a, b) => String(a.hsk).localeCompare(String(b.hsk)));
  const street = mixed.filter((w) => w.hsk == null);
  const out = [];
  while (hsk.length || street.length) {
    out.push(...hsk.splice(0, 4));
    out.push(...street.splice(0, 1));
  }
  return out;
}

const isStubborn = (w) => w.nb_quiz >= 8 && w.score < 50 && w.nb_correct / w.nb_quiz < 0.4;

// candidates : [{ id, score (du mode joué), nb_quiz, nb_correct, last_seen, hsk }]
function selectQuizWords(candidates, count) {
  // Un mot possédé sous deux sens a deux lignes : une seule par quiz.
  const words = [...new Map(shuffle(candidates).map((w) => [w.id, w])).values()];
  if (words.length <= count) return shuffle(words);

  const mastered = words.filter((w) => w.score >= MASTERED).sort((a, b) => seen(a) - seen(b));
  const fresh = orderNew(words.filter((w) => w.score < MASTERED && !w.score && !w.nb_quiz));
  // Vus le plus récemment d'abord ; à égalité (même quiz), le mieux su d'abord.
  const started = words.filter((w) => w.score < MASTERED && (w.score > 0 || w.nb_quiz > 0))
    .sort((a, b) => seen(b) - seen(a) || b.score - a.score);

  let stubborn = 0;
  const group = [];
  for (const w of started) {
    if (group.length >= GROUP_SIZE) break;
    if (isStubborn(w) && ++stubborn > MAX_STUBBORN) continue;
    group.push(w);
  }

  const picked = new Set();
  const take = (list, n) => {
    for (const w of list) {
      if (n <= 0 || picked.size >= count) return;
      if (!picked.has(w)) { picked.add(w); n--; }
    }
  };
  const groupSlots = Math.min(GROUP_SIZE, Math.ceil(count * GROUP_SHARE));
  // Quiz plus court que le groupe : on prend ceux vus il y a le plus longtemps → rotation.
  take([...group].sort((a, b) => seen(a) - seen(b)), groupSlots);
  take(fresh, Math.min(MAX_NEW, groupSlots - picked.size, GROUP_SIZE - group.length));
  // Révision, puis complément si la collection filtrée ne suffit pas.
  take(mastered, count);
  take(started, count);
  take(fresh, count);
  return shuffle([...picked]);
}

module.exports = { selectQuizWords, GROUP_SIZE, MASTERED };
