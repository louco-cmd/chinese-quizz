// ════════════════════════════════════════════════════════════════════════════
//  COLLECTION / DICTIONNAIRE — mots de l'utilisateur, recherche, pinyin/traduction,
//  capture & création de mots, import (preview/commit, parsers Pleco/CEDICT),
//  édition/suppression de mots, fiche caractère et évolution historique.
//  Le cœur dictionnaire. Extrait de routes/mobile.js.
//  Monté via registerCollectionRoutes(router, deps).
// ════════════════════════════════════════════════════════════════════════════
const { addStarterWords } = require('../../lib/starterWords');
const fs = require('fs');
const path = require('path');
const { pool } = require('../../config/database');
const dictionary = require('../../lib/dictionary');
const simptrad = require('../../lib/simptrad');
const searchIndex = require('../../lib/searchIndex');

// ── Shim DEV « time machine » (évolution) ────────────────────────────────────
// En local on peut servir les images d'évolution depuis un DOSSIER (cache du
// pipeline d'extraction) au lieu de la base. INERTE en prod (EVOLUTION_LOCAL_DIR
// non défini sur Render) → on sert depuis hanzi_evolution.
const EVO_DIR = process.env.EVOLUTION_LOCAL_DIR || null;
function localEvoEras(ch) {
  const eras = [];
  try {
    for (let e = 0; e <= 5; e++) {
      if (fs.existsSync(path.join(EVO_DIR, `${ch}_${e}.webp`))) eras.push(e);
    }
  } catch { /* ignore */ }
  return eras;
}

module.exports = function registerCollectionRoutes(router, deps) {
  const { requireToken, getUserLangs, syncConceptSiblings, logEdit, isUserPremium, editQuotaReached, verifyRequired, isVerified, DAILY_EDIT_LIMIT } = deps;

// ── GET /api/m/collection : les mots de l'utilisateur (tranche verticale) ─────
router.get('/api/m/collection', requireToken, async (req, res) => {
  try {
    const langs = await getUserLangs(req.tokenUser.id);
    const { rows } = await pool.query(
      // `english` = la traduction dans la langue CONNUE (native_lang), dérivée du
      // concept (meaning_id) via mot_tr() : agrège les lexèmes frères natifs en
      // « a / b / c » (l'alias reste `english` pour le contrat frontend).
      `SELECT mots.id, mots.chinese, mots.pinyin,
              mot_tr_sense(mots.id, user_mots.meaning_id, $3) AS english,
              user_mots.meaning_id,
              mots.hsk, user_mots.description,
              user_mots.score,
              -- Appartenance à un pack par CONCEPT (meaning), pas par mot exact :
              -- un apprenant occidental possède le lexème en/fr alors que le pack
              -- contient le lexème zh du même concept → il faut matcher le sens.
              ARRAY(
                SELECT DISTINCT wpi.pack_id FROM word_pack_items wpi
                JOIN lexeme_senses lp ON lp.mot_id = wpi.mot_id
                JOIN word_packs wp ON wp.id = wpi.pack_id
                WHERE lp.meaning_id = user_mots.meaning_id
                  AND (wp.creator_id = $1
                       OR EXISTS(SELECT 1 FROM pack_purchases pp WHERE pp.pack_id = wpi.pack_id AND pp.buyer_id = $1))
              ) AS pack_ids
       FROM mots
       JOIN user_mots ON mots.id = user_mots.mot_id
       WHERE user_mots.user_id = $1 AND mots.lang = $2
       ORDER BY user_mots.score ASC, mots.id ASC`,
      [req.tokenUser.id, langs.learning, langs.native]
    );
    res.json({ words: rows });
  } catch (e) {
    console.error('collection error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

searchIndex.init(pool);
// Une écriture sur le dictionnaire (création, édition, import) périme l'index.
router.use('/api/m', (req, res, next) => {
  if (req.method !== 'GET' && /^\/(words(\/\d+)?|import\/commit)\/?$/.test(req.path)) {
    res.on('finish', () => { if (res.statusCode < 400) searchIndex.invalidate(); });
  }
  next();
});

// Cartes retenues par le moteur, relues en base : texte frais, sens traduit, possession.
async function smartSearch(uid, raw, langs) {
  const ix = await searchIndex.ready();
  for (let pass = 0; ; pass++) {
    const top = searchIndex.rank(ix, raw, { ...langs, limit: 24 });
    const { rows } = await pool.query(
      `SELECT mx.max_id, m.id, m.chinese, m.pinyin, m.hsk, ls.meaning_id,
              mot_tr_sense(m.id, ls.meaning_id, $4) AS english,
              EXISTS (SELECT 1 FROM user_mots um WHERE um.user_id = $1 AND um.mot_id = m.id AND um.meaning_id = ls.meaning_id) AS owned,
              c.ord
       FROM (SELECT MAX(id) AS max_id FROM mots) mx
       LEFT JOIN (unnest($2::int[], $3::int[]) WITH ORDINALITY AS c(mot_id, meaning_id, ord)
         JOIN mots m ON m.id = c.mot_id AND m.lang = $5
         JOIN lexeme_senses ls ON ls.mot_id = m.id AND ls.meaning_id = c.meaning_id) ON TRUE`,
      [uid, top.map((c) => c.id), top.map((c) => c.meaning_id), langs.native, langs.learning]
    );
    // Mots créés depuis le dernier chargement : on les ajoute et on recommence une fois.
    if (!pass && await searchIndex.catchUp(rows[0]?.max_id)) continue;
    const seen = new Set();
    const mine = rows
      .filter((r) => r.id && r.english)
      // Déjà dans la collection : petit avantage, sans passer devant un mot plus pertinent.
      .map((r) => ({ ...r, s: top[r.ord - 1].s + (r.owned ? 5 : 0), rel: top[r.ord - 1].rel }))
      .sort((a, b) => b.s - a.s || a.ord - b.ord)
      .filter((r) => { const k = `${r.chinese}|${r.english}`.toLowerCase(); return !seen.has(k) && seen.add(k); })
      .slice(0, 8);
    // Complément : grand dictionnaire (chinois appris depuis l'anglais uniquement).
    let list = mine;
    if (langs.learning === 'zh' && langs.native === 'en') {
      try {
        const extra = searchIndex.rankDictionary(ix, raw, mine).map((c) => {
          const e = dictionary.get(c.id);
          return { ...c, usage: e.usage, chinese: e.chinese, pinyin: e.pinyin, hsk: null, english: e.senses.join(' / '), owned: false, dictionary: true };
        });
        list = searchIndex.merge(mine, extra, raw);
      } catch (e) { console.error('dictionary search:', e.message); }
    }
    return list.map(({ id, chinese, pinyin, hsk, meaning_id, english, owned, dictionary: d }) => ({ id, chinese, pinyin, hsk, meaning_id, english, owned, ...(d ? { dictionary: true } : {}) }));
  }
}

// ── GET /api/m/search?q= : recherche permissive (chinois/anglais/pinyin) ──────
router.get('/api/m/search', requireToken, async (req, res) => {
  try {
    const raw = (req.query.q || '').trim();
    if (!raw) return res.json({ results: [] });

    try {
      return res.json({ results: await smartSearch(req.tokenUser.id, raw.slice(0, 80), await getUserLangs(req.tokenUser.id)) });
    } catch (e) { console.error('smart search → SQL:', e.message); }

    // ── Secours : ancienne recherche, tout en SQL ──
    const escaped = raw.replace(/[\\%_]/g, (c) => '\\' + c);
    const like = `%${escaped}%`;
    const pinyinNorm = raw.normalize('NFD').replace(/[̀-ͯ]/g, '')
      .toLowerCase().replace(/[^a-z]/g, '');

    // Recherche par DÉBUT DE MOT pour les langues à mots séparés : « cat » remonte
    // « cat » / « category » / « green cat », mais PAS « vaCATion » / « loCATed »
    // (cat au milieu d'un mot). On matche sur une frontière de mot au début du
    // terme (regex `\ycat`, insensible à la casse via `~*`). Pour le chinois/kana/
    // hangul (pas de séparation de mots), on garde la sous-chaîne ILIKE.
    const hasCJK = /[㐀-鿿豈-﫿぀-ヿ가-힯]/.test(raw);
    const useWordBoundary = !hasCJK && /[a-z]/i.test(raw);
    // Terme échappé pour la regex, borné par une frontière de mot AU DÉBUT
    // seulement (`\ycat`) → « hol » remonte « holiday » (saisie progressive).
    //
    // TOLÉRANCE SINGULIER/PLURIEL (occidental) : en plus du terme saisi, on cherche
    // aussi sa forme « dé-pluralisée » (retrait d'un -s / -es final). Taper « cat »
    // trouve déjà « cat »/« category » (préfixe), mais taper « poubelles » (plus long
    // que le mot stocké « poubelle ») échouait. En ajoutant le radical « poubelle » à
    // l'alternance `\y(poubelles|poubelle)`, le mot stocké « poubelle » matche. Le
    // radical le plus court préfixe-matche aussi le pluriel → les deux sens couverts,
    // sans bruit notable.
    const escapeRe = (s) => s.replace(/[^a-zA-Z0-9]/g, '\\$&');
    const wbVariants = (() => {
      const set = new Set([raw]);
      if (/[a-z]$/i.test(raw)) {
        if (raw.length >= 4 && /s$/i.test(raw)) set.add(raw.slice(0, -1));   // chats→chat, poubelles→poubelle
        if (raw.length >= 5 && /es$/i.test(raw)) set.add(raw.slice(0, -2));  // boxes→box
      }
      return [...set];
    })();
    const wbTerm = '\\y(' + wbVariants.map(escapeRe).join('|') + ')';
    const matchCol = (col) => (useWordBoundary ? `${col} ~* $1` : `${col} ILIKE $1 ESCAPE '\\'`);

    // $1=terme (regex mot-entier OU like)  $2=uid  $3=raw  $4=native  $5=learning
    const langs = await getUserLangs(req.tokenUser.id);
    const params = [useWordBoundary ? wbTerm : like, req.tokenUser.id, raw, langs.native, langs.learning];
    const pinyinColNorm =
      `regexp_replace(translate(lower(m.pinyin),'üāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ','uaaaaeeeeiiiioooouuuuuuuu'),'[^a-z]','','g')`;
    // Match : terme appris (m.chinese), OU sa traduction native (lexème frère du
    // concept), OU le pinyin (chinois). La traduction se matche via EXISTS sur un
    // frère (rapide) plutôt que mot_tr sur toutes les lignes.
    const clauses = [
      matchCol('m.chinese'),
      `EXISTS (SELECT 1 FROM lexeme_senses a JOIN lexeme_senses b ON b.meaning_id = a.meaning_id
               JOIN mots s ON s.id = b.mot_id
               WHERE a.mot_id = m.id AND s.lang = $4 AND ${matchCol('s.chinese')})`,
    ];
    if (pinyinNorm) {
      params.push(`%${pinyinNorm}%`);
      clauses.push(`${pinyinColNorm} LIKE $${params.length}`);
    }

    // Une carte PAR SENS (lexème × meaning). On ne garde QUE les sens ayant une
    // traduction native (`english IS NOT NULL`) : un mot sans traduction dans la
    // langue de base n'est jamais remonté, quelle que soit la direction (en↔fr).
    // L'unification/complétion des termes manquants se fait en back-office.
    // Dédup par CONTENU affiché (chinese + english).
    const { rows } = await pool.query(
      `WITH matched AS (
         SELECT DISTINCT m.id, m.chinese, m.pinyin, m.hsk
         FROM mots m
         WHERE m.lang = $5 AND (${clauses.join(' OR ')})
       ),
       pairs AS (
         SELECT mm.id, mm.chinese, mm.pinyin, mm.hsk, ls.meaning_id,
                mot_tr_sense(mm.id, ls.meaning_id, $4) AS english,
                EXISTS (SELECT 1 FROM user_mots um WHERE um.user_id = $2 AND um.mot_id = mm.id AND um.meaning_id = ls.meaning_id) AS owned
         FROM matched mm JOIN lexeme_senses ls ON ls.mot_id = mm.id
       ),
       deduped AS (
         SELECT DISTINCT ON (lower(chinese), lower(coalesce(english,'')))
                id, chinese, pinyin, hsk, meaning_id, english, owned
         FROM pairs
         WHERE english IS NOT NULL
         ORDER BY lower(chinese), lower(coalesce(english,'')), owned DESC, meaning_id ASC
       ),
       -- Score qualité P2P calculé UNE fois par ligne : le crawler externe note des
       -- PAIRES dirigées dans lexeme_pair_scores (src_mot_id, tgt_mot_id, meaning_id
       -- + confidence/possession/trust). On prend le MEILLEUR score reliant le mot
       -- appris (d.id) à un mot de la langue native ($4) pour ce sens, dans les DEUX
       -- directions. Absent → NEUTRE (0.325).
       scored AS (
         SELECT d.*,
                (d.chinese = $3 OR lower(d.english) = lower($3)) AS exactm,
                COALESCE((
                  SELECT MAX(lexeme_rank(ps.confidence, ps.possession_count, ps.trust))
                  FROM lexeme_pair_scores ps
                  WHERE ps.meaning_id = d.meaning_id
                    AND ((ps.src_mot_id = d.id AND ps.tgt_lang = $4)
                      OR (ps.tgt_mot_id = d.id AND ps.src_lang = $4))
                ), 0.325) AS rk,
                (char_length(d.chinese) = 1 AND d.hsk IS NULL) AS niche
         FROM deduped d
       ),
       -- Numérote les mots POSSÉDÉS par désirabilité → on n'en remonte qu'un nombre
       -- limité en tête (cap), le reste du vocab capturé se trie comme la découverte.
       ranked AS (
         SELECT s.*,
                CASE WHEN s.owned THEN ROW_NUMBER() OVER (
                  PARTITION BY s.owned
                  ORDER BY s.exactm DESC, (s.hsk IS NOT NULL) DESC, s.rk DESC, s.niche ASC, s.id ASC
                ) END AS own_pos
         FROM scored s
       )
       -- Tri à paliers « safe/populaire d'abord » :
       --  1) match EXACT ;
       --  2) jusqu'à 3 mots DÉJÀ POSSÉDÉS en tête (app centrée collection) ; au-delà,
       --     les possédés se trient normalement (pas de monopole du haut de liste) ;
       --  3) vocabulaire HSK d'abord (meilleur signal « populaire » curé) ;
       --  4) qualité/popularité P2P (lexeme_rank) ;
       --  5) DÉMOTION des mono-caractères hors HSK (imports de masse niches) ;
       --  6) id (ordre stable).
       SELECT id, chinese, pinyin, hsk, meaning_id, english, owned
       FROM ranked
       ORDER BY exactm DESC,
                (owned AND own_pos <= 3) DESC,
                (hsk IS NOT NULL) DESC,
                rk DESC,
                niche ASC,
                id ASC
       LIMIT 8`,
      params
    );
    res.json({ results: rows });
  } catch (e) {
    console.error('m/search error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

// ── GET /api/m/pinyin?cn= : génère le pinyin d'un mot chinois (pinyin-pro) ────
router.get('/api/m/pinyin', requireToken, async (req, res) => {
  try {
    const cn = (req.query.cn || '').trim();
    if (!cn || !/[㐀-鿿]/.test(cn)) return res.json({ pinyin: '' });
    let toPinyin = null;
    try { toPinyin = require('pinyin-pro').pinyin; } catch { /* lib absente */ }
    res.json({ pinyin: toPinyin ? toPinyin(cn, { toneType: 'symbol' }) : '' });
  } catch (e) {
    console.error('m/pinyin error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

// ── GET /api/m/translate?cn= : suggestion anglaise pour un mot chinois ────────
// Aide la saisie dans « New word » (même principe que /api/m/pinyin). Base `mots`
// curée d'abord, sinon fallback CC-CEDICT (~120k entrées). Chinois → anglais.
router.get('/api/m/translate', requireToken, async (req, res) => {
  try {
    const cn = (req.query.cn || '').trim();
    if (!cn || !/[㐀-鿿]/.test(cn)) return res.json({ english: '' });
    const nat = (await getUserLangs(req.tokenUser.id)).native;
    const { rows } = await pool.query(
      "SELECT mot_tr(id, $2) AS english FROM mots WHERE chinese = $1 AND lang = 'zh' ORDER BY id LIMIT 1",
      [cn, nat]
    );
    const english = rows[0]?.english || dictionary.translate(cn) || '';
    res.json({ english });
  } catch (e) {
    console.error('m/translate error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

// Mot du grand dictionnaire capturé pour la première fois : on le crée dans `mots`,
// avec son PROPRE sens (freshBox) → jamais mélangé au concept d'un mot existant.
// Renvoie l'id réel, ou null si le numéro est inconnu.
async function adoptDictionaryWord(client, virtualId) {
  const e = dictionary.get(virtualId);
  if (!e) return null;
  // Deux joueurs en même temps : le second attend et retrouve le mot du premier.
  await client.query("SELECT pg_advisory_xact_lock(hashtext('dictionary'), $1)", [virtualId - dictionary.BASE]);
  const { rows } = await client.query(
    `SELECT m.id, (SELECT min(a.meaning_id) FROM lexeme_senses a JOIN lexeme_senses b ON b.meaning_id = a.meaning_id
                   JOIN mots s ON s.id = b.mot_id AND s.lang = 'en' WHERE a.mot_id = m.id) AS meaning_id
     FROM mots m WHERE m.lang = 'zh' AND lower(m.chinese) = lower($1) ORDER BY 2 NULLS LAST, 1 LIMIT 1`, [e.chinese]);
  if (rows[0]?.meaning_id) return rows[0];
  const id = rows[0]?.id
    || (await client.query("INSERT INTO mots (chinese, pinyin, lang) VALUES ($1, $2, 'zh') RETURNING id", [e.chinese, e.pinyin])).rows[0].id;
  return { id, meaning_id: await syncConceptSiblings(client, id, e.senses.join(' / '), 'en', { freshBox: true }) };
}

// ── POST /api/m/words/:motId/capture : ajoute un mot existant à sa collection ──
// Capturer un mot du dico dans sa collection COÛTE 3 coins (même tarif que la
// création d'un mot). Transaction : solde verrouillé, débit + ledger + insert.
// Idempotent : si déjà possédé, aucun débit.
router.post('/api/m/words/:motId/capture', requireToken, async (req, res) => {
  let motId = parseInt(req.params.motId, 10);
  if (!motId) return res.status(400).json({ error: 'Invalid word' });
  const userId = req.tokenUser.id;
  const COST = 3;
  const fromDictionary = motId >= dictionary.BASE;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    let meaningId = parseInt(req.body?.meaning_id, 10) || null;
    if (fromDictionary) {
      // Traductions anglaises seulement : réservé à ceux qui apprennent le chinois depuis l'anglais.
      const langs = await getUserLangs(userId);
      const made = langs.learning === 'zh' && langs.native === 'en' ? await adoptDictionaryWord(client, motId) : null;
      if (!made) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Word not found' }); }
      motId = made.id; meaningId = made.meaning_id;
    }

    // Le mot doit exister dans le dictionnaire.
    const { rows: motRows } = await client.query('SELECT id, chinese FROM mots WHERE id = $1', [motId]);
    if (!motRows.length) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Word not found' }); }

    // Sens capturé : celui demandé (s'il appartient bien au mot), sinon le primaire.
    const { rows: senseRows } = await client.query(
      `SELECT meaning_id FROM lexeme_senses WHERE mot_id = $1
       ORDER BY (meaning_id = $2) DESC, meaning_id ASC LIMIT 1`, [motId, meaningId]);
    meaningId = senseRows[0]?.meaning_id || null;
    if (!meaningId) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'Word has no sense' }); }

    // Déjà possédé (ce SENS) → no-op idempotent, aucun débit.
    const { rows: owned } = await client.query(
      'SELECT 1 FROM user_mots WHERE user_id = $1 AND mot_id = $2 AND meaning_id = $3', [userId, motId, meaningId]
    );
    if (owned.length) {
      await client.query('ROLLBACK');
      const { rows: b } = await pool.query('SELECT balance FROM users WHERE id = $1', [userId]);
      return res.json({ success: true, alreadyOwned: true, newBalance: b[0]?.balance ?? null });
    }

    // Solde verrouillé + vérification du coût.
    const { rows: userRows } = await client.query('SELECT balance FROM users WHERE id = $1 FOR UPDATE', [userId]);
    if (!userRows.length) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'User not found' }); }
    const balance = userRows[0].balance;
    if (balance < COST) {
      await client.query('ROLLBACK');
      return res.status(402).json({ error: 'Insufficient balance (3 coins required)', insufficient: true, cost: COST, balance });
    }

    // Plafond du plan free (600 mots), comme à la création.
    const premium = await isUserPremium(userId);
    const maxWords = premium ? 100000 : 600;
    const { rows: wc } = await client.query('SELECT COUNT(*)::int AS n FROM user_mots WHERE user_id = $1', [userId]);
    if (wc[0].n >= maxWords) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: `Free limit reached (${maxWords} words). Go Premium for unlimited.`, limitReached: true, upgradeRequired: true, feature: 'words', max: maxWords });
    }

    await client.query('UPDATE users SET balance = balance - $1 WHERE id = $2', [COST, userId]);
    await client.query(
      `INSERT INTO transactions (user_id, amount, type, description) VALUES ($1, $2, $3, $4)`,
      [userId, -COST, 'capture_word', `Captured word ${motRows[0].chinese}`]
    );
    await client.query('INSERT INTO user_mots (user_id, mot_id, meaning_id, score) VALUES ($1, $2, $3, 0)', [userId, motId, meaningId]);

    await client.query('COMMIT');
    // Le nouveau mot rejoint l'index tout de suite, avec ses liens.
    if (fromDictionary) await searchIndex.learn(meaningId).catch(() => searchIndex.invalidate());
    res.json({ success: true, newBalance: balance - COST });
  } catch (e) {
    await client.query('ROLLBACK');
    console.error('m/capture error:', e);
    res.status(500).json({ error: 'Server error' });
  } finally {
    client.release();
  }
});

// ── POST /api/m/onboarding/starter-words : seed de ~10 mots simples (GRATUIT) ──
// Utilisé par l'histoire d'onboarding (étape « on t'ajoute 10 mots de base »).
// Idempotent, sans débit. Choisit une liste curée de mots HSK1 pour un cours de
// chinois ; pour une autre langue apprise, retombe sur les mots les plus simples
// (hsk croissant) ayant une traduction dans la langue native. Respecte le plafond
// du plan free. Renvoie les mots ajoutés (id + libellés) pour lancer un 1er quiz.
router.post('/api/m/onboarding/starter-words', requireToken, async (req, res) => {
  const userId = req.tokenUser.id;
  try {
    const langs = await getUserLangs(userId);
    const native = langs.native || 'en';
    const added = await addStarterWords(userId, langs, (await isUserPremium(userId)) ? 100000 : 600);

    // Libellés natifs pour un affichage éventuel côté client.
    const ids = added.map((r) => r.mot_id);
    let labels = {};
    if (ids.length) {
      const { rows: tr } = await pool.query(
        `SELECT m.id, mot_tr(m.id, $2) AS english FROM mots m WHERE m.id = ANY($1)`,
        [ids, native]
      );
      labels = Object.fromEntries(tr.map((x) => [x.id, x.english]));
    }
    res.json({
      success: true,
      ids,
      words: added.map((r) => ({ id: r.mot_id, meaning_id: r.meaning_id, chinese: r.chinese, pinyin: r.pinyin, english: labels[r.mot_id] || '' })),
    });
  } catch (e) {
    console.error('m/onboarding starter-words error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

// ── POST /api/m/words : créer un nouveau mot + le capturer ───────────────────
// Miroir de /ajouter : coûte 3 coins, upsert du mot par `chinese`, association
// à la collection, débit + transaction. Utilisé par la popup "New word".
router.post('/api/m/words', requireToken, async (req, res) => {
  const { chinese, pinyin, english, description } = req.body || {};
  if (!chinese || !english) {
    return res.status(400).json({ error: 'Chinese and English are required' });
  }
  const userId = req.tokenUser.id;
  const langs = await getUserLangs(userId);
  const COST = 3;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const { rows: userRows } = await client.query(
      'SELECT balance FROM users WHERE id = $1 FOR UPDATE', [userId]
    );
    if (!userRows.length) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'User not found' });
    }
    const balance = userRows[0].balance;
    if (balance < COST) {
      await client.query('ROLLBACK');
      return res.status(402).json({ error: 'Insufficient balance (3 coins required)', insufficient: true, cost: COST, balance });
    }

    // Réutilise un lexème existant du MÊME terme (insensible à la casse) dans la
    // langue apprise → jamais de doublon (« frame »/« Frame », spoon×2…). L'ancien
    // `forceNew` ne duplique plus : « éditer avant de capturer » enrichit le concept.
    let motId;
    const { rows: ex } = await client.query(
      'SELECT id, meaning_id FROM mots WHERE lower(chinese) = lower($1) AND lang = $2 ORDER BY id LIMIT 1',
      [chinese, langs.learning]);
    if (ex.length) motId = ex[0].id;
    if (!motId) {
      // Filet de sécurité : génère le pinyin si absent.
      let py = (pinyin || '').trim();
      if (!py && /[㐀-鿿]/.test(chinese)) {
        try { py = require('pinyin-pro').pinyin(chinese, { toneType: 'symbol' }); } catch { /* lib absente */ }
      }
      const ins = await client.query(
        `INSERT INTO mots (chinese, pinyin, lang)
         VALUES ($1, $2, $3) RETURNING id`,
        [chinese, py || null, langs.learning]
      );
      motId = ins.rows[0].id;
    }
    // Modèle concept : rattache/merge la glose saisie → renvoie le SENS utilisé,
    // qu'on capturera (possession par-sens). Si le lexème appris EXISTAIT déjà avec
    // un concept primaire, la glose ENRICHIT ce concept (frame + cadre + 框架 réunis)
    // au lieu de créer un sens détaché. Un lexème neuf laisse sync décider.
    const targetMeaning = ex.length ? (ex[0].meaning_id || null) : null;
    const meaningId = await syncConceptSiblings(client, motId, english, langs.native, { meaningId: targetMeaning, userId: req.tokenUser.id });

    // Déjà possédé — par SENS (on peut posséder un autre sens du même terme).
    const { rows: owned } = await client.query(
      'SELECT 1 FROM user_mots WHERE user_id = $1 AND mot_id = $2 AND meaning_id = $3', [userId, motId, meaningId]
    );
    if (owned.length) {
      // Le user possède déjà ce concept → la création servait à AJOUTER une
      // traduction : le concept vient d'être enrichi ci-dessus. On valide sans
      // recharger de pièces ni dupliquer la possession. Une description saisie
      // met à jour la note perso (user_mots) de CE sens.
      if (description != null && String(description).trim()) {
        await client.query(
          'UPDATE user_mots SET description = $4 WHERE user_id = $1 AND mot_id = $2 AND meaning_id = $3',
          [userId, motId, meaningId, String(description).trim()]);
      }
      await client.query('COMMIT');
      const { rows: w } = await pool.query(
        `SELECT m.id, m.chinese, m.pinyin, mot_tr_sense(m.id, $2, $3) AS english, m.hsk,
                (SELECT description FROM user_mots WHERE user_id = $4 AND mot_id = m.id AND meaning_id = $2) AS description
         FROM mots m WHERE m.id = $1`,
        [motId, meaningId, langs.native, userId]);
      return res.json({ success: true, enriched: true, word: w[0] });
    }

    // Plafond du plan free (600 mots). Ne concerne que l'ajout d'un mot nouveau.
    const premium = await isUserPremium(userId);
    const maxWords = premium ? 100000 : 600;
    const { rows: wc } = await client.query('SELECT COUNT(*)::int AS n FROM user_mots WHERE user_id = $1', [userId]);
    if (wc[0].n >= maxWords) {
      await client.query('ROLLBACK');
      return res.status(403).json({
        error: `Free limit reached (${maxWords} words). Go Premium for unlimited.`,
        limitReached: true, upgradeRequired: true, feature: 'words', max: maxWords,
      });
    }

    await client.query('UPDATE users SET balance = balance - $1 WHERE id = $2', [COST, userId]);
    await client.query(
      `INSERT INTO transactions (user_id, amount, type, description)
       VALUES ($1, $2, $3, $4)`,
      [userId, -COST, 'capture_word', `Captured word ${chinese}`]
    );
    // Description = note PERSO du user (portée par user_mots, plus par mots).
    await client.query(
      'INSERT INTO user_mots (user_id, mot_id, meaning_id, score, description) VALUES ($1, $2, $3, 0, $4)',
      [userId, motId, meaningId, (description && String(description).trim()) || null]);

    await client.query('COMMIT');
    const word = await pool.query(
      `SELECT m.id, m.chinese, m.pinyin, mot_tr_sense(m.id, $2, $3) AS english, m.hsk,
              (SELECT description FROM user_mots WHERE user_id = $4 AND mot_id = m.id AND meaning_id = $2) AS description
       FROM mots m WHERE m.id = $1`,
      [motId, meaningId, langs.native, userId]);
    res.json({ success: true, word: word.rows[0], newBalance: balance - COST });
  } catch (e) {
    await client.query('ROLLBACK');
    console.error('m/words create error:', e);
    res.status(500).json({ error: 'Server error' });
  } finally {
    client.release();
  }
});

// ══ Import en masse (copier-coller) ══════════════════════════════════════════

const HAN_RE = /[㐀-鿿]/;
const PINYIN_TONE_RE = /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜüńňǹ]/i;

// Détecte le pinyin par SIGNAL FORT uniquement : accents de ton (xué) ou
// numéro de ton (ma1). Sans signal fort, un fragment latin seul est ambigu
// (« hello » ≈ une syllabe pinyin) → on le traite comme anglais, cas dominant
// d'une liste « chinois, anglais ». Le preview reste éditable.
function looksLikePinyin(s) {
  if (!s || HAN_RE.test(s)) return false;
  if (PINYIN_TONE_RE.test(s)) return true;                                  // accents de ton
  if (/[a-zü]+[1-5](\s|$)/i.test(s) && /^[a-zü1-5\s'’·-]+$/i.test(s)) return true; // pinyin numéroté
  return false;
}

// Une ligne composée UNIQUEMENT de caractères chinois (headword sur sa ligne).
const PURE_HAN_RE = /^[㐀-鿿·・]+$/;
// Groupe contigu de Hanzi (pour isoler le mot chinois même collé au reste).
const HAN_RUN_RE = /[㐀-鿿]+/g;

// Classe des tokens latins/pinyin en (pinyin, anglais) : un token avec ton ou
// numéro est du pinyin, le reste est de l'anglais. On garde l'anglais multi-mots.
function splitPinyinEnglish(rest) {
  const tokens = String(rest || '').split(/[\t;,]|\s+/).map((t) => t.trim()).filter(Boolean);
  const pinyin = tokens.filter(looksLikePinyin).join(' ');
  const latin = cleanDefinition(tokens.filter((t) => !looksLikePinyin(t)).join(' '));
  return { pinyin, latin };
}

function splitDelim(line) {
  if (line.includes('\t')) return line.split('\t');
  if (line.includes(';')) return line.split(';');
  if (line.includes(',')) return line.split(',');
  return [line];
}

// Nettoie une définition CC-CEDICT/Pleco : retire les annotations [pin1 yin1],
// les classificateurs « CL:… », et tout Hanzi résiduel (le champ est en latin).
function cleanDefinition(s) {
  return String(s || '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/;?\s*CL:.*$/i, '')
    .replace(/[㐀-鿿·・｜|]/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s*[;,]\s*$/g, '')
    .replace(/^[\s;,]+/, '')
    .trim();
}

// Extrait {pinyin, latin} d'une ligne "détail" (pinyin ⇥/, définition) sans y
// chercher de headword chinois (les Hanzi d'une déf. sont dans les CL:…).
function parseDetail(line) {
  return splitPinyinEnglish(line);
}

// Extrait les fragments d'une ligne "tout-en-un" (ex. 工作⇥gōng zuò⇥job…).
function fragmentsFrom(line) {
  // Headword chinois = 1er groupe contigu de Hanzi, isolé par regex (robuste même
  // si tout est sur la même ligne / collé / séparé par des espaces).
  const runs = line.match(HAN_RUN_RE) || [];
  const chinese = runs[0] || '';
  // Le reste (ligne sans les Hanzi) est classé en pinyin / anglais.
  const { pinyin, latin } = splitPinyinEnglish(line.replace(HAN_RUN_RE, ' '));
  return { chinese, pinyin, latin };
}

// ── Exports Pleco (fichiers flashcards) ──────────────────────────────────────
// Les exports Pleco arrivent en 2 formats. Le parseur générique ci-dessus les
// gère mal (XML sur peu de lignes → 1 mot par ligne ; TXT → pinyin/glose pollués
// par les phrases d'exemple). On détecte donc ces formats et on les parse à part.

// Décode les entités XML/HTML courantes d'une définition Pleco.
function decodeEntities(s) {
  return String(s || '')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(+n); } catch { return ''; } })
    .replace(/&amp;/g, '&');
}

// Glose anglaise concise : une définition Pleco/CC-CEDICT met TOUJOURS la glose
// AVANT les exemples (中文 pinyin traduction). On coupe donc au 1er caractère Han,
// on nettoie (crochets, CL:/M:), et on plafonne la longueur.
function plecoGloss(defn) {
  let s = decodeEntities(defn).replace(/\s+/g, ' ').trim();
  const m = s.match(HAN_RE);
  if (m) s = s.slice(0, s.indexOf(m[0]));
  s = cleanDefinition(s).replace(/\b(?:M|CL):\s*$/i, '').trim();
  return s.length > 90 ? s.slice(0, 90).trim() : s;
}

// Pinyin numéroté Pleco (yi1xia4, lu:3) → diacritique (yīxià, lǚ).
const PY_TONE_MARKS = { a: 'āáǎà', e: 'ēéěè', i: 'īíǐì', o: 'ōóǒò', u: 'ūúǔù', ü: 'ǖǘǚǜ' };
function sylToDiacritic(syl) {
  const m = syl.match(/^([a-zü:]+?)([1-5])$/i);
  if (!m) return syl.replace(/u:/gi, 'ü');
  const base = m[1].replace(/u:/gi, 'ü'); const tone = +m[2];
  if (tone === 5) return base;
  const low = base.toLowerCase();
  let idx = -1;
  if (low.includes('a')) idx = low.indexOf('a');
  else if (low.includes('e')) idx = low.indexOf('e');
  else if (low.includes('ou')) idx = low.indexOf('o');
  else for (let k = low.length - 1; k >= 0; k--) if ('iouü'.includes(low[k])) { idx = k; break; }
  if (idx < 0) return base;
  const mark = PY_TONE_MARKS[low[idx]] ? PY_TONE_MARKS[low[idx]][tone - 1] : low[idx];
  const cased = base[idx] === base[idx].toUpperCase() ? mark.toUpperCase() : mark;
  return base.slice(0, idx) + cased + base.slice(idx + 1);
}
function numberedPinyin(s) {
  const parts = String(s || '').match(/[a-zü:]+[1-5]?/gi);
  return parts ? parts.map(sylToDiacritic).join('') : '';
}

// Pleco XML (<plecoflash>) : un fragment par <card>, headword simplifié (sc).
function parsePlecoXml(text) {
  const out = [];
  const cards = text.match(/<card\b[\s\S]*?<\/card>/gi) || [];
  for (const c of cards) {
    const sc = c.match(/<headword[^>]*charset="sc"[^>]*>([\s\S]*?)<\/headword>/i)
            || c.match(/<headword[^>]*>([\s\S]*?)<\/headword>/i);
    const chinese = sc ? decodeEntities(sc[1]).replace(/\s+/g, '').trim() : '';
    if (!chinese) continue;
    const pr = c.match(/<pron[^>]*>([\s\S]*?)<\/pron>/i);
    const df = c.match(/<defn>([\s\S]*?)<\/defn>/i);
    const gloss = df ? plecoGloss(df[1]) : '';
    out.push({ chinese, pinyin: pr ? numberedPinyin(pr[1]) : '', latin: gloss, gloss });
    if (out.length >= 2000) break;
  }
  return out;
}

// Pleco TXT : "一下[一下]⇥yi1xia4⇥définition" (tabulé, un mot par ligne).
function parsePlecoTxt(text) {
  const out = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line.includes('\t')) continue;
    const cols = line.split('\t');
    const chinese = (cols[0] || '').replace(/\[[^\]]*\]/g, '').replace(/\s+/g, '').trim();
    if (!HAN_RE.test(chinese)) continue;
    const gloss = plecoGloss(cols.slice(2).join(' '));
    out.push({ chinese, pinyin: numberedPinyin(cols[1] || ''), latin: gloss, gloss });
    if (out.length >= 2000) break;
  }
  return out;
}

// Une majorité de lignes « <han…>⇥<pinyin numéroté>⇥<def> » → export TXT Pleco.
function looksLikePlecoTxt(text) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 40);
  if (lines.length < 2) return false;
  let hits = 0;
  for (const l of lines) {
    const cols = l.split('\t');
    if (cols.length >= 3 && HAN_RE.test(cols[0]) && /\d/.test(cols[1]) && /^[a-zü1-5:·'’\s]+$/i.test(cols[1].trim())) hits++;
  }
  return hits >= Math.ceil(lines.length * 0.6);
}

// Parse le texte collé en fragments { chinese, pinyin, latin }. Détecte d'abord
// les exports Pleco (XML flashcards, TXT tabulé), sinon retombe sur le parseur
// générique : format CC-CEDICT sur 2 lignes (caractère seul puis « pinyin ⇥ déf »)
// et format tout-en-un sur une ligne.
function parseImportText(text) {
  const src = String(text || '');
  if (/<plecoflash|<card\b/i.test(src)) {
    const p = parsePlecoXml(src);
    if (p.length) return p;
  }
  if (looksLikePlecoTxt(src)) {
    const p = parsePlecoTxt(src);
    if (p.length) return p;
  }
  const lines = src.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (PURE_HAN_RE.test(line)) {
      const next = lines[i + 1];
      if (next && !PURE_HAN_RE.test(next) && /[a-zü]/i.test(next)) {
        const d = parseDetail(next);
        out.push({ chinese: line, pinyin: d.pinyin, latin: d.latin });
        i++; // consomme la ligne détail
      } else {
        out.push({ chinese: line, pinyin: '', latin: '' });
      }
    } else {
      const f = fragmentsFrom(line);
      if (f.chinese || f.latin) out.push(f);
    }
    if (out.length >= 2000) break; // garde-fou
  }
  return out;
}

// isUserPremium() est défini plus haut (section helpers partagés) — déplacé hors
// du domaine collection pour pouvoir l'extraire proprement (il est injecté partout).

// ── POST /api/m/import/preview : parse + enrichit, sans rien écrire ───────────
// Direction-aware : on isole les mots dans la langue APPRISE.
//  • en→zh (apprend le chinois) → on ne garde que les lignes contenant du chinois ;
//    clé = chinois, traduction = anglais (auto depuis le dico si absente).
//  • zh→en (apprend l'anglais)  → on ne garde que les lignes contenant du latin ;
//    clé = anglais, traduction = chinois (auto depuis le dico si absente).
router.post('/api/m/import/preview', requireToken, async (req, res) => {
  try {
    const uid = req.tokenUser.id;
    // Direction fournie par le client (onboarding, avant sauvegarde) sinon en base.
    const bodyDir = req.body?.direction;
    let direction = (bodyDir === 'en→zh' || bodyDir === 'zh→en') ? bodyDir : null;
    if (!direction) {
      const dir = await pool.query('SELECT quiz_direction FROM users WHERE id = $1', [uid]);
      direction = dir.rows[0]?.quiz_direction || 'en→zh';
    }
    const learningChinese = direction !== 'zh→en';

    const parsed = parseImportText(req.body?.text);
    let toPinyin = null;
    try { toPinyin = require('pinyin-pro').pinyin; } catch { /* lib absente */ }

    const emptyStats = { total: 0, new: 0, needsTranslation: 0, owned: 0, duplicates: 0 };

    if (learningChinese) {
      // On ne relève QUE les mots chinois trouvés dans le texte.
      const withCn = parsed.filter((r) => r.chinese);
      const seen = new Set();
      const unique = withCn.filter((r) => (seen.has(r.chinese) ? false : seen.add(r.chinese)));
      const duplicates = withCn.length - unique.length;
      if (!unique.length) return res.json({ rows: [], stats: emptyStats, direction: 'en→zh' });

      // GROUP BY chinese : robuste aux doublons de `mots` (pas de contrainte
      // unique). owned = true si AU MOINS un doublon est possédé ; english/pinyin
      // privilégient la ligne possédée.
      const nat = (await getUserLangs(uid)).native;
      const { rows: dict } = await pool.query(
        `SELECT chinese, mot_tr(mid, $3) AS english, pinyin, owned FROM (
           SELECT m.chinese,
                  (array_agg(m.id     ORDER BY (um.user_id IS NOT NULL) DESC, m.id))[1] AS mid,
                  (array_agg(m.pinyin ORDER BY (um.user_id IS NOT NULL) DESC, m.id))[1] AS pinyin,
                  bool_or(um.user_id IS NOT NULL) AS owned
           FROM mots m
           LEFT JOIN user_mots um ON um.mot_id = m.id AND um.user_id = $1
           WHERE m.chinese = ANY($2::text[]) AND m.lang = 'zh'
           GROUP BY m.chinese
         ) t`, [uid, unique.map((r) => r.chinese), nat]);
      const dictMap = new Map(dict.map((d) => [d.chinese, d]));

      const rows = unique.map((r) => {
        const d = dictMap.get(r.chinese);
        // On ne fait JAMAIS confiance au pinyin/anglais tapé par l'utilisateur.
        //  • Mot connu du dico → on source pinyin + anglais depuis la base.
        //  • Mot inconnu → pinyin toujours généré par pinyin-pro ; l'anglais est
        //    auto-rempli via CC-CEDICT s'il existe, sinon laissé VIDE.
        const pinyin = d?.pinyin || (toPinyin ? toPinyin(r.chinese, { toneType: 'symbol' }) : '');
        // Anglais : base d'abord, sinon CEDICT (mot à créer), sinon glose fournie
        // par le fichier importé (Pleco), sinon vide.
        const cedictEn = d?.english ? '' : dictionary.translate(r.chinese);
        const english = d?.english || cedictEn || r.gloss || '';
        // owned : déjà dans ta collection · known : trad de la base (lecture seule)
        // new : rempli via CEDICT (mot créé, éditable) · needs_translation : à saisir.
        const status = d?.owned ? 'owned'
          : d?.english ? 'known'
            : english ? 'new'
              : 'needs_translation';
        return { chinese: r.chinese, pinyin, english, status };
      });
      return res.json({ rows, stats: buildStats(rows, duplicates), direction: 'en→zh' });
    }

    // Apprend l'anglais : on relève les mots latins (anglais).
    const withEn = parsed.filter((r) => r.latin);
    const seen = new Set();
    const unique = withEn.filter((r) => { const k = r.latin.toLowerCase(); return seen.has(k) ? false : seen.add(k); });
    const duplicates = withEn.length - unique.length;
    if (!unique.length) return res.json({ rows: [], stats: emptyStats, direction: 'zh→en' });

    // Apprend l'anglais : les lexèmes appris sont 'en' (leur terme = colonne
    // chinese). On matche par terme et la « traduction » (champ chinese renvoyé)
    // se dérive du concept dans la langue native (drop-safe, plus de m.english).
    const nat = (await getUserLangs(uid)).native;
    const { rows: dict } = await pool.query(
      `SELECT key, mot_tr(mid, $3) AS chinese, pinyin, owned FROM (
         SELECT lower(m.chinese) AS key,
                (array_agg(m.id     ORDER BY (um.user_id IS NOT NULL) DESC, m.id))[1] AS mid,
                (array_agg(m.pinyin ORDER BY (um.user_id IS NOT NULL) DESC, m.id))[1] AS pinyin,
                bool_or(um.user_id IS NOT NULL) AS owned
         FROM mots m
         LEFT JOIN user_mots um ON um.mot_id = m.id AND um.user_id = $1
         WHERE m.lang = 'en' AND lower(m.chinese) = ANY($2::text[])
         GROUP BY lower(m.chinese)
       ) t`,
      [uid, unique.map((r) => r.latin.toLowerCase()), nat]);
    const dictMap = new Map(dict.map((d) => [d.key, d]));

    const rows = unique.map((r) => {
      const d = dictMap.get(r.latin.toLowerCase());
      // Mot connu → traduction (chinois) du dico ; inconnu → celle de ta liste.
      const chinese = d?.chinese || r.chinese || '';
      const pinyin = d?.pinyin || r.pinyin || (chinese && toPinyin ? toPinyin(chinese, { toneType: 'symbol' }) : '');
      const status = d?.owned ? 'owned'
        : (!chinese ? 'needs_translation' : (d ? 'known' : 'new'));
      return { chinese, pinyin, english: r.latin, status };
    });
    return res.json({ rows, stats: buildStats(rows, duplicates), direction: 'zh→en' });
  } catch (e) {
    console.error('m/import preview error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

function buildStats(rows, duplicates) {
  return {
    total: rows.length,
    new: rows.filter((r) => r.status === 'new').length,
    known: rows.filter((r) => r.status === 'known').length,
    needsTranslation: rows.filter((r) => r.status === 'needs_translation').length,
    owned: rows.filter((r) => r.status === 'owned').length,
    duplicates,
  };
}

// ── POST /api/m/import/commit : insère les mots confirmés (gratuit) ───────────
router.post('/api/m/import/commit', requireToken, async (req, res) => {
  const uid = req.tokenUser.id;
  const langs = await getUserLangs(uid);
  const words = Array.isArray(req.body?.words) ? req.body.words : [];
  // On ne garde que les lignes valides (chinois + anglais).
  const clean = [];
  const seen = new Set();
  for (const w of words) {
    const chinese = (w?.chinese || '').trim();
    const english = (w?.english || '').trim();
    const pinyin = (w?.pinyin || '').trim();
    if (!chinese || !english || seen.has(chinese)) continue;
    seen.add(chinese);
    clean.push({ chinese, english, pinyin });
  }
  if (!clean.length) return res.status(400).json({ error: 'Nothing to import (each word needs a Chinese and an English).' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const premium = await isUserPremium(uid);
    const maxWords = premium ? 100000 : 600;
    const { rows: cnt } = await client.query('SELECT COUNT(*)::int AS n FROM user_mots WHERE user_id = $1', [uid]);
    const remaining = Math.max(0, maxWords - cnt[0].n);

    // ── Version ensembliste (quelques requêtes, pas une boucle N×round-trips) ──
    // 1. Mots déjà présents dans le dico (par chinois).
    const chineseArr = clean.map((w) => w.chinese);
    const { rows: existing } = await client.query(
      `SELECT DISTINCT ON (chinese) chinese, id FROM mots WHERE chinese = ANY($1::text[]) ORDER BY chinese, id`,
      [chineseArr]);
    const idByChinese = new Map(existing.map((r) => [r.chinese, r.id]));

    // 2. Insertion en masse des mots manquants (avec la trad de ta liste).
    const missing = clean.filter((w) => !idByChinese.has(w.chinese));
    if (missing.length) {
      const { rows: ins } = await client.query(
        `INSERT INTO mots (chinese, pinyin, lang)
         SELECT c, p, $3 FROM unnest($1::text[], $2::text[]) AS t(c, p) RETURNING chinese, id`,
        [missing.map((w) => w.chinese), missing.map((w) => w.pinyin || null), langs.learning]);
      ins.forEach((r) => idByChinese.set(r.chinese, r.id));
      // Modèle concept : concept + frère(s) natif(s) par sens pour chaque mot créé.
      const glossByChinese = new Map(missing.map((w) => [w.chinese, w.english]));
      for (const r of ins) {
        await syncConceptSiblings(client, r.id, glossByChinese.get(r.chinese), langs.native, { userId: req.tokenUser.id });
      }
    }

    // 3. Mots déjà dans la collection (pour ne pas les recompter).
    const allIds = [...new Set(clean.map((w) => idByChinese.get(w.chinese)).filter(Boolean))];
    const { rows: ownedRows } = await client.query(
      'SELECT mot_id FROM user_mots WHERE user_id = $1 AND mot_id = ANY($2::int[])', [uid, allIds]);
    const ownedSet = new Set(ownedRows.map((r) => r.mot_id));

    // 4. Candidats = non possédés, dédoublonnés ; on cape à la limite free.
    const candidates = [];
    const pushed = new Set();
    let skippedOwned = 0;
    for (const w of clean) {
      const id = idByChinese.get(w.chinese);
      if (!id || pushed.has(id)) continue;
      if (ownedSet.has(id)) { skippedOwned++; continue; }
      pushed.add(id);
      candidates.push(id);
    }
    // Free déjà au plafond : rien ne peut être ajouté → paywall (au lieu d'un
    // import « 0 mot » silencieux avec un simple succès).
    if (!premium && remaining === 0 && candidates.length > 0) {
      await client.query('ROLLBACK');
      return res.status(403).json({ error: `Free limit reached (${maxWords} words). Go Premium for unlimited.`, upgradeRequired: true, feature: 'words', max: maxWords });
    }
    const toAdd = candidates.slice(0, remaining);
    if (toAdd.length) {
      await client.query(
        `INSERT INTO user_mots (user_id, mot_id, meaning_id, score)
         SELECT $1, x, (SELECT min(meaning_id) FROM lexeme_senses WHERE mot_id = x), 0
         FROM unnest($2::int[]) AS x
         WHERE EXISTS (SELECT 1 FROM lexeme_senses WHERE mot_id = x)
         ON CONFLICT DO NOTHING`, [uid, toAdd]);
    }
    const added = toAdd.length;
    const limitReached = candidates.length > added;
    await client.query('COMMIT');
    res.json({ success: true, added, skippedOwned, limitReached, maxWords });
  } catch (e) {
    await client.query('ROLLBACK');
    console.error('m/import commit error:', e);
    res.status(500).json({ error: 'Server error' });
  } finally {
    client.release();
  }
});

// ── PUT /api/m/words/:motId : éditer un mot (chinois/pinyin/anglais) ──────────
router.put('/api/m/words/:motId', requireToken, async (req, res) => {
  try {
    // Gate anti-faux-comptes : modifier un mot (édite la base partagée) exige un
    // email vérifié, pour éviter qu'un compte non vérifié pollue le contenu.
    if (!(await isVerified(req.tokenUser.id))) return verifyRequired(res);
    // Garde-fou anti-vandalisme : plafond d'éditions partagées par jour.
    if (await editQuotaReached(req.tokenUser)) {
      return res.status(429).json({ error: `Daily edit limit reached (${DAILY_EDIT_LIMIT}/day).`, limitReached: true, feature: 'edit' });
    }
    const motId = parseInt(req.params.motId, 10);
    if (!motId) return res.status(400).json({ error: 'Invalid word' });
    const { chinese, pinyin, english, description } = req.body || {};

    // Édite le SENS possédé (meaning_id du body, sinon un sens possédé du mot).
    const reqMeaning = parseInt(req.body?.meaning_id, 10) || null;
    const owns = await pool.query(
      `SELECT meaning_id FROM user_mots WHERE user_id = $1 AND mot_id = $2
       ORDER BY (meaning_id = $3) DESC, meaning_id ASC LIMIT 1`,
      [req.tokenUser.id, motId, reqMeaning]
    );
    if (!owns.rows.length) return res.status(403).json({ error: 'Not your word' });
    const meaningId = owns.rows[0].meaning_id;

    const langs = await getUserLangs(req.tokenUser.id);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // chinese/pinyin = base partagée (mots) ; description = note PERSO (user_mots).
      // Audit : on journalise si la SURFACE partagée change réellement.
      const beforeRow = (await client.query('SELECT chinese, pinyin FROM mots WHERE id = $1', [motId])).rows[0] || {};
      await client.query(
        `UPDATE mots
         SET chinese = COALESCE($2, chinese),
             pinyin  = COALESCE($3, pinyin)
         WHERE id = $1`,
        [motId, chinese ?? null, pinyin ?? null]
      );
      const afterRow = (await client.query('SELECT chinese, pinyin FROM mots WHERE id = $1', [motId])).rows[0] || {};
      if (beforeRow.chinese !== afterRow.chinese || beforeRow.pinyin !== afterRow.pinyin) {
        await logEdit(client, req.tokenUser.id, motId, 'edit_surface', afterRow.chinese,
          { chinese: beforeRow.chinese, pinyin: beforeRow.pinyin },
          { chinese: afterRow.chinese, pinyin: afterRow.pinyin });
      }
      if (description != null) {
        await client.query(
          'UPDATE user_mots SET description = $4 WHERE user_id = $1 AND mot_id = $2 AND meaning_id = $3',
          [req.tokenUser.id, motId, meaningId, String(description).trim() || null]);
      }
      // Glose modifiée → réécrit les frères natifs de CE sens (replace, ciblé).
      if (english != null && String(english).trim()) {
        await syncConceptSiblings(client, motId, english, langs.native, { replace: true, meaningId, userId: req.tokenUser.id });
      }
      const { rows: out } = await client.query(
        `SELECT m.id, m.chinese, m.pinyin, mot_tr_sense(m.id, $2, $3) AS english, m.hsk,
                (SELECT description FROM user_mots WHERE user_id = $4 AND mot_id = m.id AND meaning_id = $2) AS description
         FROM mots m WHERE m.id = $1`,
        [motId, meaningId, langs.native, req.tokenUser.id]);
      await client.query('COMMIT');
      res.json({ word: { ...out[0], meaning_id: meaningId } });
    } catch (e) {
      await client.query('ROLLBACK');
      throw e;
    } finally {
      client.release();
    }
  } catch (e) {
    console.error('m/word update error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

// ── DELETE /api/m/words/:motId : retirer un mot de sa collection ──────────────
router.delete('/api/m/words/:motId', requireToken, async (req, res) => {
  try {
    const motId = parseInt(req.params.motId, 10);
    if (!motId) return res.status(400).json({ error: 'Invalid word' });
    // Suppression du SENS précis si fourni (?meaning_id=), sinon tous les sens du mot.
    const meaningId = parseInt(req.query.meaning_id, 10) || null;
    if (meaningId) {
      await pool.query('DELETE FROM user_mots WHERE user_id = $1 AND mot_id = $2 AND meaning_id = $3', [req.tokenUser.id, motId, meaningId]);
    } else {
      await pool.query('DELETE FROM user_mots WHERE user_id = $1 AND mot_id = $2', [req.tokenUser.id, motId]);
    }
    res.json({ success: true });
  } catch (e) {
    console.error('m/word delete error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

// ── POST /api/m/words/bulk-delete : suppression EN MASSE (PREMIUM) ────────────
// body: { ids:[motId…] } et/ou { packId }. Réservé au premium (403 upgradeRequired
// sinon). `packId` → retire tous les mots possédés qui appartiennent à ce pack ;
// `ids` → retire exactement ces mots. On ne touche QUE user_mots (la base globale
// `mots` et les packs restent intacts).
router.post('/api/m/words/bulk-delete', requireToken, async (req, res) => {
  const uid = req.tokenUser.id;
  if (!(await isUserPremium(uid))) {
    return res.status(403).json({ error: 'Premium required', upgradeRequired: true, feature: 'bulk_delete' });
  }
  try {
    const packId = parseInt(req.body?.packId, 10) || null;
    const ids = Array.isArray(req.body?.ids)
      ? req.body.ids.map((n) => parseInt(n, 10)).filter((n) => Number.isInteger(n) && n > 0).slice(0, 5000)
      : [];
    if (!packId && !ids.length) return res.status(400).json({ error: 'Nothing to delete' });

    let deleted = 0;
    if (packId) {
      const r = await pool.query(
        `DELETE FROM user_mots WHERE user_id = $1
           AND mot_id IN (SELECT mot_id FROM word_pack_items WHERE pack_id = $2)`, [uid, packId]);
      deleted += r.rowCount || 0;
      // « Forget » = oublier complètement le pack : on retire aussi l'achat pour
      // qu'il redevienne « non acheté » (re-téléchargeable) dans le store.
      await pool.query('DELETE FROM pack_purchases WHERE pack_id = $1 AND buyer_id = $2', [packId, uid]);
    }
    if (ids.length) {
      const r = await pool.query('DELETE FROM user_mots WHERE user_id = $1 AND mot_id = ANY($2)', [uid, ids]);
      deleted += r.rowCount || 0;
    }
    res.json({ success: true, deleted });
  } catch (e) {
    console.error('m/words bulk-delete error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

// Composants « réels » d'une chaîne de décomposition IDS (makemeahanzi) : on retire
// les caractères de description idéographique (⿰⿱⿲…, U+2FF0–2FFF), les inconnus
// (『？』) et le caractère lui-même ; on garde les sous-caractères Han uniques.
function parseHanziComponents(decomposition, self) {
  if (!decomposition) return [];
  const out = [];
  for (const c of Array.from(decomposition)) {
    const code = c.codePointAt(0);
    if (code >= 0x2ff0 && code <= 0x2fff) continue;  // IDC
    if (c === '？' || c === '?') continue;            // composant inconnu
    if (!/[㐀-鿿]/.test(c)) continue;                  // hors plage Han unifiée
    if (c === self) continue;                         // pas le caractère lui-même
    if (!out.includes(c)) out.push(c);
  }
  return out;
}

// Raccourcit une définition makemeahanzi (souvent multi-sens) pour l'affichage :
// on garde les 3 premiers sens et on plafonne la longueur.
function trimGloss(def) {
  const parts = String(def || '').split(/\s*[;/]\s*/).map((s) => s.trim()).filter(Boolean);
  let s = parts.slice(0, 3).join('; ');
  if (s.length > 80) s = s.slice(0, 80).replace(/[;,\s]+\S*$/, '') + '…';
  return s;
}

// ── GET /api/m/character/:char : sens d'un caractère seul (tap sur la carte) ──
// Fusionne NOTRE donnée (pinyin/trad/HSK depuis `mots`, langue native) avec la
// décomposition makemeahanzi (radical, décompo IDS, composants, étymologie).
router.get('/api/m/character/:char', requireToken, async (req, res) => {
  try {
    const ch = decodeURIComponent(req.params.char || '').trim();
    if (!ch) return res.status(400).json({ error: 'Missing character' });
    const nat = (await getUserLangs(req.tokenUser.id)).native;
    const uid = req.tokenUser.id;
    const [motQ, hanziQ, evoQ] = await Promise.all([
      pool.query(
        `SELECT m.id, m.chinese, m.pinyin, mot_tr(m.id, $2) AS english, m.hsk,
                (SELECT min(meaning_id) FROM lexeme_senses ls WHERE ls.mot_id = m.id) AS meaning_id,
                EXISTS(SELECT 1 FROM user_mots um WHERE um.user_id = $3 AND um.mot_id = m.id) AS owned
         FROM mots m WHERE m.chinese = $1 AND m.lang = 'zh' ORDER BY m.id ASC LIMIT 1`,
        [ch, nat, uid]),
      pool.query('SELECT radical, decomposition, etymology, etym_note, pinyin, definition FROM hanzi WHERE char = $1', [ch]),
      pool.query('SELECT era FROM hanzi_evolution WHERE char = $1 ORDER BY era', [ch]),
    ]);
    const mot = motQ.rows[0] || null;
    const hz = hanziQ.rows[0] || null;
    // Rien du tout (ni dans mots ni dans hanzi) → null (popup « non répertorié »).
    if (!mot && !hz) return res.json({ character: null });
    const character = {
      id: mot ? mot.id : null,
      meaning_id: mot ? mot.meaning_id : null,
      owned: mot ? mot.owned : false,
      chinese: (mot && mot.chinese) || ch,
      // Pinyin : celui de la collection/mots d'abord, sinon la lecture makemeahanzi
      // (utile pour un composant tapé qui n'est pas un mot à part entière).
      pinyin: (mot && mot.pinyin) || (hz && hz.pinyin) || null,
      // Traduction : celle de la collection/mots (langue native) d'abord ; sinon
      // repli sur la définition ANGLAISE makemeahanzi (sinon « unknown »).
      english: (mot && mot.english) || (hz && hz.definition ? trimGloss(hz.definition) : null),
      // Signale que la trad affichée est un repli anglais (le mot n'est pas dans mots).
      english_fallback: !(mot && mot.english) && !!(hz && hz.definition),
      hsk: mot ? mot.hsk : null,
      radical: hz ? hz.radical : null,
      decomposition: hz ? hz.decomposition : null,
      components: hz ? parseHanziComponents(hz.decomposition, ch) : [],
      etymology: hz ? hz.etymology : null,
      // Explication prête à afficher (enrichie) ; l'app la préfère au hint brut.
      etym_note: hz ? hz.etym_note : null,
      // « Time machine » : liste des eras historiques disponibles (EVOBC). Les
      // images sont servies par /api/m/evolution/:char/:era.
      evolution: EVO_DIR ? localEvoEras(ch) : evoQ.rows.map((r) => r.era),
      // Forme traditionnelle (si différente) → stop 繁 inséré avant le moderne dans
      // la frise. Seulement utile quand il y a une évolution à remonter.
      traditional: (EVO_DIR ? localEvoEras(ch).length : evoQ.rows.length) ? simptrad.toTrad(ch) : null,
    };
    res.json({ character });
  } catch (e) {
    console.error('m/character error:', e);
    res.status(500).json({ error: 'Server error' });
  }
});

// ── GET /api/m/evolution/:char/:era : image historique d'un caractère (EVOBC) ─
// PUBLIC (une balise <Image> n'envoie pas le token) ; immutable → mis en cache
// une fois pour toutes par le client. Sert le bytea depuis hanzi_evolution.
router.get('/api/m/evolution/:char/:era', async (req, res) => {
  try {
    const ch = decodeURIComponent(req.params.char || '').trim();
    const era = parseInt(req.params.era, 10);
    if (!ch || !Number.isInteger(era)) return res.status(400).end();
    // DEV : sert le WebP local si EVOLUTION_LOCAL_DIR est défini (cf. shim en tête).
    if (EVO_DIR) {
      const fp = path.join(EVO_DIR, `${ch}_${era}.webp`);
      if (fs.existsSync(fp)) {
        res.set('Content-Type', 'image/webp');
        res.set('Cache-Control', 'no-store');
        return res.send(fs.readFileSync(fp));
      }
      return res.status(404).end();
    }
    const { rows } = await pool.query('SELECT image, mime FROM hanzi_evolution WHERE char = $1 AND era = $2', [ch, era]);
    if (!rows.length) return res.status(404).end();
    res.set('Content-Type', rows[0].mime || 'image/png');
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(rows[0].image);
  } catch (e) {
    console.error('m/evolution error:', e);
    res.status(500).end();
  }
});

};
