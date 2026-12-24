// Les ~10 mots de base offerts : à l'onboarding, et au 1er « quiz du jour » de ceux qui ont
// moins de 10 mots. Une seule liste pour les deux.
const { pool } = require('../config/database');

const STARTER_ZH = ['我', '你', '好', '是', '不', '谢谢', '再见', '水', '人', '爱'];

// Ajoute (sans débit, sans doublon) les mots de base à la collection, dans la limite de
// `maxWords`, et renvoie [{ mot_id, meaning_id, chinese, pinyin }].
async function addStarterWords(userId, langs, maxWords) {
  const learning = langs.learning || 'zh';
  const native = langs.native || 'en';
  const client = await pool.connect();
  try {
    // Sens primaire d'un mot AYANT une traduction dans la langue native (sinon le
    // mot ne s'affiche pas en quiz). Mutualisé entre liste curée et repli.
    const senseWithNative = `
      (SELECT ls.meaning_id FROM lexeme_senses ls
         WHERE ls.mot_id = m.id
           AND EXISTS (SELECT 1 FROM lexeme_senses b JOIN mots s ON s.id = b.mot_id
                       WHERE b.meaning_id = ls.meaning_id AND s.lang = $2)
         ORDER BY ls.meaning_id ASC LIMIT 1)`;

    let cand;
    if (learning === 'zh') {
      cand = await client.query(
        `WITH curated AS (
           SELECT chinese, ord FROM unnest($3::text[]) WITH ORDINALITY AS c(chinese, ord)
         )
         SELECT DISTINCT ON (c.ord) m.id AS mot_id, ${senseWithNative} AS meaning_id,
                m.chinese, m.pinyin, c.ord
         FROM curated c JOIN mots m ON m.lang = $1 AND m.chinese = c.chinese
         WHERE ${senseWithNative} IS NOT NULL
         ORDER BY c.ord, m.id ASC`,
        [learning, native, STARTER_ZH]
      );
    } else {
      cand = await client.query(
        `SELECT m.id AS mot_id, ${senseWithNative} AS meaning_id, m.chinese, m.pinyin
         FROM mots m
         WHERE m.lang = $1 AND ${senseWithNative} IS NOT NULL
         ORDER BY m.hsk ASC NULLS LAST, m.id ASC
         LIMIT 10`,
        [learning, native]
      );
    }
    const rows = cand.rows.filter((r) => r.meaning_id != null).slice(0, 10);

    // Verrou par utilisateur : deux appels simultanés (réessai réseau) n'insèrent pas en double.
    await client.query('BEGIN');
    await client.query("SELECT pg_advisory_xact_lock(hashtext('starter-words'), $1)", [userId]);
    // Plafond du plan : on n'ajoute que ce qui rentre.
    const { rows: wc } = await client.query('SELECT COUNT(*)::int AS n FROM user_mots WHERE user_id = $1', [userId]);
    let room = Math.max(0, maxWords - wc[0].n);

    const added = [];
    for (const r of rows) {
      if (room <= 0) break;
      // Déjà possédé (ce sens) → on l'inclut dans la liste (pour le quiz) sans réinsérer.
      const { rows: own } = await client.query(
        'SELECT 1 FROM user_mots WHERE user_id = $1 AND mot_id = $2 AND meaning_id = $3',
        [userId, r.mot_id, r.meaning_id]
      );
      if (!own.length) {
        await client.query(
          'INSERT INTO user_mots (user_id, mot_id, meaning_id, score) VALUES ($1, $2, $3, 0)',
          [userId, r.mot_id, r.meaning_id]
        );
        room -= 1;
      }
      added.push(r);
    }
    await client.query('COMMIT');
    return added;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

module.exports = { addStarterWords };
