// Vérification des réponses, commune aux quiz et aux duels.
// `kind` = nature de la réponse attendue :
//   'pinyin' → on saisit le pinyin (cours de chinois)
//   'base'   → on saisit la traduction (cours non chinois, mode lecture)
//   'term'   → on saisit le mot appris (hanzi ou mot latin)

const noParens = (s) => (s || '').replace(/（[^）]*）/g, '').replace(/\([^)]*\)/g, '');

// Lettres et chiffres seuls, sans accents ni tons : ni apostrophe (nǚ'ér), ni espace, ni
// ponctuation ne doivent faire rater une réponse juste.
export const plain = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
// Même idée pour les hanzi : toutes écritures conservées, ponctuation et espaces retirés.
const plainHanzi = (s) => (s || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

// Sens valides (séparés par / ; aussi , 、 … hors pinyin). Un seul suffit.
export function answerSenses(w, kind) {
  const src = kind === 'pinyin' ? w?.pinyin : kind === 'base' ? w?.english : w?.chinese;
  return [...new Set(noParens(src).split(kind === 'pinyin' ? '/' : /[/,，、。;；]/).map((s) => s.trim().toLowerCase()).filter(Boolean))];
}

// Un jeton par syllabe / mot → une case par jeton.
export const senseTokens = (sense) => (sense || '').split(/\s+/).filter((t) => plain(t).length > 0);

// Le sens trouvé, ou null.
export function matchSense(w, kind, hanzi, typed) {
  const norm = hanzi ? plainHanzi : plain;
  const got = norm(typed);
  return got ? answerSenses(w, kind).find((s) => norm(s) === got) || null : null;
}

// Lettres pinyin par syllabe, « nǐ hǎo » → [2, 3] : indice du mode caractères.
export const pinyinLetterCounts = (pinyin) => senseTokens(noParens(pinyin).split('/')[0]).map((t) => plain(t).length);
