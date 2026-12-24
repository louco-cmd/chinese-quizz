// middleware/push.service.js
// Service centralisé pour l'envoi de notifications Web Push

const webpush = require('web-push');
const { pool } = require('../config/database');

// Initialisation VAPID (appelée une seule fois au démarrage)
function initVapid() {
  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) {
    console.warn('⚠️  VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY manquants — notifications push désactivées.');
    return;
  }
  webpush.setVapidDetails(
    process.env.VAPID_EMAIL || 'mailto:info@jiayou.fr',
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
  );
  console.log('✅ VAPID initialisé pour les notifications push.');
}

/**
 * Envoie une notification push à tous les appareils actifs d'un utilisateur.
 * @param {number} userId  - id de l'utilisateur destinataire
 * @param {object} payload - { title, body, url, tag }
 */
async function sendPushToUser(userId, payload) {
  if (!process.env.VAPID_PUBLIC_KEY) return; // pas configuré → skip silencieux

  let rows;
  try {
    const result = await pool.query(
      'SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1 AND enabled = true',
      [userId]
    );
    rows = result.rows;
  } catch (err) {
    console.error('[Push] Erreur lecture push_subscriptions :', err.message);
    return;
  }

  if (!rows.length) return;

  const data = JSON.stringify({
    title: payload.title ?? 'Jiayou',
    body:  payload.body  ?? '',
    url:   payload.url   ?? '/duels',
    tag:   payload.tag   ?? 'jiayou-duel',
  });

  const expiredIds = [];

  await Promise.allSettled(
    rows.map(async (row) => {
      const subscription = {
        endpoint: row.endpoint,
        keys: { p256dh: row.p256dh, auth: row.auth },
      };
      try {
        await webpush.sendNotification(subscription, data);
      } catch (err) {
        // 410 Gone ou 404 Not Found = subscription expirée, on la supprime
        if (err.statusCode === 410 || err.statusCode === 404) {
          expiredIds.push(row.id);
        } else {
          console.error(`[Push] Erreur envoi userId=${userId} :`, err.message);
        }
      }
    })
  );

  // Nettoyage des subscriptions expirées
  if (expiredIds.length) {
    await pool.query('DELETE FROM push_subscriptions WHERE id = ANY($1)', [expiredIds])
      .catch(e => console.error('[Push] Erreur suppression subscriptions expirées :', e.message));
  }
}

/**
 * Envoie une notification push NATIVE (app Expo) via l'API Expo Push.
 * Lit le token Expo + le réglage notifications de l'utilisateur.
 * @param {number} userId
 * @param {object} payload - { title, body, data }
 */
// Type de notif → colonne de préférence (catégorie). Le master reste
// notifications_enabled ; une catégorie à false coupe uniquement ce type.
const TYPE_CATEGORY = {
  duel_new: 'notif_duels', duel_result: 'notif_duels',
  duel_reminder: 'notif_duels', duel_expired: 'notif_duels',
  pack_new: 'notif_packs', pack_sold: 'notif_packs',
  red_envelope: 'notif_social', student_task_done: 'notif_social', lesson_cancelled: 'notif_social',
  message: 'notif_social',
  reengage: 'notif_reminders', daily_quiz: 'notif_reminders',
};

// Rappels "marketing" (relance d'inactivité, quiz du jour) : au plus UN par
// utilisateur et par jour, toutes sources confondues. On empile potentiellement
// plusieurs crons (18h reengage + 20h quiz…), ce plafond évite le spam. Les
// notifs événementielles (duels, red envelopes) ne sont PAS concernées.
const REMINDER_TYPES = new Set(['reengage', 'daily_quiz']);

// Journal (table push_log) : une ligne par destinataire, dont l'id part dans data.pushId pour
// que l'app signale le tap. Ne bloque jamais l'envoi. `kind` précise le type (ex. palier).
async function logPush(userIds, payload) {
  try {
    const { rows } = await pool.query(
      'INSERT INTO push_log (user_id, type) SELECT unnest($1::int[]), $2 RETURNING id, user_id',
      [userIds, payload.kind || payload.data?.type || 'other']);
    return new Map(rows.map((r) => [r.user_id, Number(r.id)]));
  } catch (e) { console.error('[ExpoPush] journal :', e.message); return new Map(); }
}
// Verdict d'Expo, un « ticket » par message dans l'ordre : ok, ou erreur (ex. appareil désinscrit).
async function logTickets(ids, res) {
  try {
    const body = await res.json();
    const tickets = Array.isArray(body?.data) ? body.data : [body?.data];
    const by = (ok) => ids.filter((id, i) => id && (tickets[i]?.status === 'ok') === ok);
    await pool.query('UPDATE push_log SET ok = (id = ANY($1::bigint[])) WHERE id = ANY($2::bigint[])', [by(true), [...by(true), ...by(false)]]);
  } catch (e) { console.error('[ExpoPush] tickets :', e.message); }
}

async function sendExpoPush(userId, payload) {
  let u;
  try {
    const { rows } = await pool.query(
      `SELECT expo_push_token, notifications_enabled,
              notif_duels, notif_packs, notif_social, notif_reminders,
              last_reminder_push_at
       FROM users WHERE id = $1`, [userId]);
    u = rows[0];
  } catch (e) {
    console.error('[ExpoPush] lecture user :', e.message);
    return;
  }
  if (!u || !u.expo_push_token) return;                 // pas d'appareil natif enregistré
  if (u.notifications_enabled === false) return;        // master coupé
  const type = payload?.data?.type;
  const cat = TYPE_CATEGORY[type];                      // catégorie coupée ?
  if (cat && u[cat] === false) return;
  // Plafond « 1 rappel / jour » : on saute si un rappel est déjà parti dans les
  // dernières 20 h (fenêtre < 24 h pour tolérer un léger décalage d'heure cron).
  const isReminder = REMINDER_TYPES.has(type);
  if (isReminder && u.last_reminder_push_at
      && (Date.now() - new Date(u.last_reminder_push_at).getTime()) < 20 * 60 * 60 * 1000) {
    return;
  }
  if (typeof fetch !== 'function') return;              // Node < 18 : pas de fetch global

  try {
    const pushId = (await logPush([userId], payload)).get(Number(userId));
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        to: u.expo_push_token,
        title: payload.title || 'Jiayou',
        body: payload.body || '',
        data: { ...(payload.data || {}), pushId },
        sound: 'default',
        channelId: 'default',
        priority: 'high',
      }),
    });
    await logTickets([pushId], res);
    if (isReminder) {
      // Horodate pour appliquer le plafond « 1 rappel / jour » au prochain cron.
      try { await pool.query('UPDATE users SET last_reminder_push_at = NOW() WHERE id = $1', [userId]); }
      catch (e) { console.error('[ExpoPush] stamp rappel :', e.message); }
    }
  } catch (e) {
    console.error('[ExpoPush] envoi :', e.message);
  }
}

/**
 * Envoi push NATIF groupé (broadcast) via l'API Expo Push, par lots de 100.
 * @param {{id:number, token:string}[]} recipients - déjà filtrés (notifs activées)
 * @param {object} payload  - { title, body, data }
 */
async function sendExpoPushBulk(recipients, payload) {
  const list = [...new Map((recipients || []).filter((r) => r.token).map((r) => [r.token, r])).values()]; // 1 par appareil
  if (!list.length || typeof fetch !== 'function') return;
  const base = {
    title: payload.title || 'Jiayou',
    body: payload.body || '',
    sound: 'default',
    channelId: 'default',
    priority: 'high',
  };
  const ids = await logPush(list.map((r) => r.id), payload);
  for (let i = 0; i < list.length; i += 100) {
    const lot = list.slice(i, i + 100);
    const messages = lot.map((r) => ({ to: r.token, ...base, data: { ...(payload.data || {}), pushId: ids.get(r.id) } }));
    try {
      const res = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(messages),
      });
      await logTickets(lot.map((r) => ids.get(r.id)), res);
    } catch (e) {
      console.error('[ExpoPushBulk] envoi :', e.message);
    }
  }
}

module.exports = { initVapid, sendPushToUser, sendExpoPush, sendExpoPushBulk };
