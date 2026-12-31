// Mots de passe : règle commune, enregistrement, et fermeture des autres connexions.
//
// Un jeton (JWT) reste valable 30 jours. Changer de mot de passe doit pourtant couper
// quelqu'un déjà connecté : tout jeton émis AVANT le changement est refusé. Les dates sont
// gardées en mémoire (relues au démarrage) → aucune requête en plus à chaque appel.
// ⚠️ Vaut pour UNE instance du serveur ; à plusieurs, il faudra relire la base.
const bcrypt = require('bcrypt');
const { pool } = require('../config/database');

const RULE = /^(?=.*[A-Z])(?=.*\d).{8,}$/;
const validPassword = (p) => typeof p === 'string' && p.length <= 200 && RULE.test(p);

const changedAt = new Map(); // id du compte → seconde du dernier changement

async function load() {
  try {
    const { rows } = await pool.query(
      `SELECT id, EXTRACT(EPOCH FROM password_changed_at)::bigint AS at FROM users
       WHERE password_changed_at > NOW() - INTERVAL '31 days'`);
    for (const r of rows) changedAt.set(r.id, Math.max(Number(r.at), changedAt.get(r.id) || 0));
  } catch (e) {
    console.error('mots de passe, relecture:', e.message);
    setTimeout(load, 5000).unref(); // colonne pas encore créée ou base endormie
  }
}
load();

const isRevoked = (payload) => (payload.iat || 0) < (changedAt.get(payload.id) || 0);

// Enregistre le mot de passe et ferme toutes les connexions en cours (app et site). Le jeton
// de notification est oublié aussi : chaque appareil se réinscrit à sa prochaine ouverture.
async function setPassword(userId, password) {
  const hash = await bcrypt.hash(password, 10);
  const at = Math.floor(Date.now() / 1000);
  await pool.query(
    `UPDATE users SET password_hash = $1, password_changed_at = to_timestamp($2), expo_push_token = NULL WHERE id = $3`,
    [hash, at, userId]);
  changedAt.set(Number(userId), at);
  await pool.query(`DELETE FROM session WHERE sess->'passport'->>'user' = $1`, [String(userId)])
    .catch((e) => console.error('sessions web:', e.message));
}

module.exports = { validPassword, setPassword, isRevoked };
