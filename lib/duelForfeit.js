// Forfait d'un duel resté sans réponse. Les mises sont débitées à la création :
//   • un SEUL joueur a joué → il gagne par forfait et récupère sa mise ; l'absent perd la sienne
//   • personne n'a joué     → les deux perdent leur mise
// En base : status='expired', winner_id NULL (ne compte pas dans victoires/défaites).
// completed_at = date du règlement ; il est NULL sur les forfaits d'avant le 23/12/2026,
// qui n'ont PAS été remboursés.
async function forfeitDuel(pool, addTransaction, duelId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Les scores sont relus ICI : un joueur a pu finir sa partie depuis la sélection.
    const { rows } = await client.query(
      `UPDATE duels SET status = 'expired', completed_at = CURRENT_TIMESTAMP
       WHERE id = $1 AND status = 'pending'
       RETURNING challenger_id, opponent_id, challenger_score, opponent_score, bet_amount`, [duelId]);
    if (!rows.length) { await client.query('ROLLBACK'); return null; }
    const d = rows[0];
    const bet = d.bet_amount || 0;
    const playedC = d.challenger_score !== null;
    const playedO = d.opponent_score !== null;
    const presentId = playedC === playedO ? null : (playedC ? d.challenger_id : d.opponent_id);
    if (presentId && bet > 0) {
      const tx = await addTransaction(client, presentId, bet, 'bet_refund', 'Duel forfeit refund (opponent no-show)');
      if (!tx || tx.success === false) throw new Error(tx?.message || 'refund failed');
    }
    await client.query('COMMIT');
    return { presentId, bet };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

// Issue vue par un joueur. null = duel pas encore réglé.
function duelResultFor(d, uid) {
  if (d.status === 'completed') return d.winner_id === uid ? 'won' : d.winner_id === null ? 'draw' : 'lost';
  if (d.status !== 'expired') return null;
  const isC = d.challenger_id === uid;
  const mine = isC ? d.challenger_score : d.opponent_score;
  const theirs = isC ? d.opponent_score : d.challenger_score;
  if (mine !== null && theirs === null) return 'forfeit_won';
  if (mine === null && theirs !== null) return 'forfeit_lost';
  return 'forfeit_none';
}

module.exports = { forfeitDuel, duelResultFor };
