const { Pool } = require("pg");

// -------------------- Connexion PostgreSQL --------------------
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  // Tuning pool : borne les connexions (Neon a une limite), recycle les clients
  // inactifs, échoue vite si le pool est saturé, et coupe toute requête qui
  // dépasse 15 s (garde-fou anti-requête-folle qui bloquerait un client).
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000,
  statement_timeout: 15000,
});

// -------------------- Initialisation des tables --------------------
(async () => {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS mots (
        id SERIAL PRIMARY KEY,
        chinese TEXT NOT NULL,
        pinyin TEXT,
        hsk TEXT
      )
      -- NB : plus de colonne english (modele concept : la traduction est un
      -- lexeme frere, resolue par mot_tr) ni description (note PERSO portee par
      -- user_mots.description). lang/meaning_id ajoutes par la migration
      -- multilingue. Voir scripts/refacto-english-*.sql et refacto-description-*.sql.
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        name TEXT,
        provider TEXT NOT NULL,
        provider_id TEXT UNIQUE NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        last_login TIMESTAMP

      )
    `);

    // Table quiz_history nécessaire pour les contributions / historique quiz
    await pool.query(`
      CREATE TABLE IF NOT EXISTS quiz_history (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL,
        score INTEGER,
        total_questions INTEGER,
        ratio NUMERIC,
        quiz_type TEXT,
        words_used JSONB,
        date_completed TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);

       // 🆕 TABLE SESSION OBLIGATOIRE POUR connect-pg-simple
    await pool.query(`
      CREATE TABLE IF NOT EXISTS session (
        sid VARCHAR NOT NULL COLLATE "default",
        sess JSON NOT NULL,
        expire TIMESTAMP(6) NOT NULL
      )
    `);

      await pool.query(`
      CREATE INDEX IF NOT EXISTS "IDX_session_expire" 
      ON session ("expire")
    `);
    
    // ── Migration: colonne special_guest ──────────────────────────────────────
    await pool.query(`
      ALTER TABLE users
      ADD COLUMN IF NOT EXISTS special_guest BOOLEAN NOT NULL DEFAULT FALSE
    `);
    console.log("✅ Colonne 'special_guest' vérifiée ou créée sur 'users'.");

    // ── Table push_subscriptions (Web Push Notifications) ────────────────────
    await pool.query(`
      CREATE TABLE IF NOT EXISTS push_subscriptions (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        endpoint TEXT UNIQUE NOT NULL,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        enabled BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_push_user ON push_subscriptions(user_id)
    `);
    console.log("✅ Table 'push_subscriptions' vérifiée ou créée.");

    // ── Migration: quiz_direction + onboarding_done ───────────────────────────
    await pool.query(`
      ALTER TABLE users
      ADD COLUMN IF NOT EXISTS quiz_direction VARCHAR(10) NOT NULL DEFAULT 'en→zh'
    `);
    await pool.query(`
      ALTER TABLE users
      ADD COLUMN IF NOT EXISTS onboarding_done BOOLEAN NOT NULL DEFAULT FALSE
    `);
    console.log("✅ Colonnes 'quiz_direction' et 'onboarding_done' vérifiées ou créées.");

    // ── Migration: description PAR-USER (user_mots.description) ───────────────
    // La description devient une note PERSO : on l'ajoute à user_mots, on copie
    // l'existant de mots.description (hors marqueurs internes) vers chaque
    // possesseur, puis on retire les colonnes de mots. Idempotent & prod-safe :
    // la copie ne s'exécute que tant que mots.description existe encore.
    await pool.query(`ALTER TABLE user_mots ADD COLUMN IF NOT EXISTS description TEXT`);
    const hasMotsDesc = await pool.query(`
      SELECT 1 FROM information_schema.columns
      WHERE table_name='mots' AND column_name='description' LIMIT 1`);
    if (hasMotsDesc.rows.length) {
      await pool.query(`
        UPDATE user_mots um
        SET description = m.description
        FROM mots m
        WHERE m.id = um.mot_id
          AND COALESCE(m.description,'') NOT IN ('','auto:gloss','user:gloss','auto:gloss-promote')
          AND (um.description IS NULL OR um.description = '')`);
      await pool.query(`ALTER TABLE mots DROP COLUMN IF EXISTS description`);
    }
    await pool.query(`ALTER TABLE mots DROP COLUMN IF EXISTS description_zh`);
    console.log("✅ description PAR-USER (user_mots.description) migrée ; colonnes mots retirées.");

    // ── Migration: retirer toute contrainte/index UNIQUE sur mots(chinese) ────
    // "Éditer avant de capturer" (forceNew) crée une entrée PERSONNALISÉE même si
    // le chinois existe déjà → un unique(chinese) hérité du schéma d'origine faisait
    // échouer l'insert (500). Tout le code tolère déjà les doublons (DISTINCT ON).
    await pool.query(`
      DO $$
      DECLARE r record;
      BEGIN
        FOR r IN
          SELECT con.conname
          FROM pg_constraint con
          JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = ANY(con.conkey)
          WHERE con.conrelid = 'mots'::regclass AND con.contype = 'u'
            AND a.attname = 'chinese' AND array_length(con.conkey, 1) = 1
        LOOP
          EXECUTE format('ALTER TABLE mots DROP CONSTRAINT %I', r.conname);
        END LOOP;
        FOR r IN
          SELECT c.relname AS iname
          FROM pg_index i
          JOIN pg_class c ON c.oid = i.indexrelid
          JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY(i.indkey)
          WHERE i.indrelid = 'mots'::regclass AND i.indisunique
            AND a.attname = 'chinese' AND array_length(i.indkey, 1) = 1
        LOOP
          EXECUTE format('DROP INDEX IF EXISTS %I', r.iname);
        END LOOP;
      END $$;
    `);
    console.log("✅ Contrainte UNIQUE sur mots(chinese) retirée (autorise les copies personnalisées).");

    // ── Migration: score_reading sur user_mots (mode quiz "lecture" char→pinyin) ──
    await pool.query(`ALTER TABLE user_mots ADD COLUMN IF NOT EXISTS score_reading INTEGER DEFAULT 0`);
    console.log("✅ Colonne 'score_reading' vérifiée ou créée sur 'user_mots'.");

    // ── Migration: duels en mode lecture ── La contrainte d'origine ne connaissait que
    // pinyin/character/mixed et refusait la création. Élargie une seule fois.
    await pool.query(`
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'duels'::regclass AND conname = 'valid_quiz_type'
                     AND pg_get_constraintdef(oid) NOT LIKE '%reading%') THEN
          ALTER TABLE duels DROP CONSTRAINT valid_quiz_type,
            ADD CONSTRAINT valid_quiz_type CHECK (quiz_type IN ('pinyin', 'reading', 'character', 'mixed'));
        END IF;
      END $$`);

    // ── Migration: ghost_mode sur users ──────────────────────────────────────
    await pool.query(`
      ALTER TABLE users
      ADD COLUMN IF NOT EXISTS ghost_mode BOOLEAN NOT NULL DEFAULT FALSE
    `);
    console.log("✅ Colonne 'ghost_mode' vérifiée ou créée sur 'users'.");

    // ── Migration: notifications_enabled sur users ────────────────────────────
    await pool.query(`
      ALTER TABLE users
      ADD COLUMN IF NOT EXISTS notifications_enabled BOOLEAN NOT NULL DEFAULT FALSE
    `);
    console.log("✅ Colonne 'notifications_enabled' vérifiée ou créée sur 'users'.");

    // ── Migration: relance push des inactifs (2 paliers, cf. cron server.js) ──
    await pool.query(`
      ALTER TABLE users
      ADD COLUMN IF NOT EXISTS reengage_pushed_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS reengage_push_stage SMALLINT NOT NULL DEFAULT 0
    `);

    // ── Migration: toggles de notifs par catégorie (master = notifications_enabled).
    // Défaut TRUE : sous le master, chaque catégorie est active sauf refus explicite.
    // + pack_broadcast_at : throttle 1 broadcast « nouveau pack » / créateur / jour.
    await pool.query(`
      ALTER TABLE users
      ADD COLUMN IF NOT EXISTS notif_duels BOOLEAN NOT NULL DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS notif_packs BOOLEAN NOT NULL DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS notif_social BOOLEAN NOT NULL DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS notif_reminders BOOLEAN NOT NULL DEFAULT TRUE,
      ADD COLUMN IF NOT EXISTS pack_broadcast_at TIMESTAMPTZ
    `);

    // ── Migration: relances de duels en attente de jeu. reminder_stage = dernier
    // palier de rappel envoyé (0=aucun, 1=2j, 2=4j, 3=7j « dernière chance ») ;
    // évite de renvoyer le même rappel. Au-delà, le duel est forfait (both lose bet).
    await pool.query(`ALTER TABLE duels ADD COLUMN IF NOT EXISTS reminder_stage SMALLINT NOT NULL DEFAULT 0`);
    // opened_at : dernière ouverture du duel par un joueur qui n'a pas encore joué.
    // Le cron de forfait épargne les duels ouverts récemment → un duel EN COURS de
    // partie ne peut pas passer 'expired' pendant qu'on y joue.
    await pool.query(`ALTER TABLE duels ADD COLUMN IF NOT EXISTS opened_at timestamptz`);

    // ── Décomposition des caractères (makemeahanzi, dictionary.txt) ──
    // Sert la popup « tap sur un caractère » : radical, décomposition (IDS ⿰⿱…) et
    // étymologie. Import one-shot via scripts/import-hanzi.js. Les tracés (ordre des
    // traits) viennent d'ailleurs (proxy /api/m/hanzi/:char → hanzi-writer-data).
    await pool.query(`
      CREATE TABLE IF NOT EXISTS hanzi (
        char text PRIMARY KEY,
        radical text,
        decomposition text,
        etymology jsonb
      )`);
    // Enrichissement (scripts/enrich-hanzi.js) : lecture principale + explication
    // d'étymologie prête à afficher (déterministe pour les phono-sémantiques, LLM
    // pour les trous). Colonnes additives, remplies hors-ligne.
    await pool.query('ALTER TABLE hanzi ADD COLUMN IF NOT EXISTS pinyin text');
    await pool.query('ALTER TABLE hanzi ADD COLUMN IF NOT EXISTS etym_note text');
    // Définition anglaise makemeahanzi : fallback de traduction dans le popup quand
    // le caractère n'est pas (encore) dans `mots` (sinon « unknown »).
    await pool.query('ALTER TABLE hanzi ADD COLUMN IF NOT EXISTS definition text');

    // ── Évolution historique des caractères (EVOBC, « time machine ») ──────────
    // Une image nettoyée par (caractère, era) : 0=OBC 甲骨 · 1=BI 金文 · 2=SS 篆 ·
    // 3=SAC · 4=WSC · 5=CS 隶. Images auto-hébergées (HF bloqué en Chine). Servies
    // par /api/m/evolution/:char/:era ; la liste des eras dispo est jointe au popup.
    await pool.query(`
      CREATE TABLE IF NOT EXISTS hanzi_evolution (
        char text NOT NULL,
        era smallint NOT NULL,
        image bytea NOT NULL,
        mime text NOT NULL DEFAULT 'image/png',
        PRIMARY KEY (char, era)
      )`);

    // ── Migration: word_review_enabled sur users ──────────────────────────────
    await pool.query(`
      ALTER TABLE users
      ADD COLUMN IF NOT EXISTS word_review_enabled BOOLEAN NOT NULL DEFAULT FALSE
    `);
    console.log("✅ Colonne 'word_review_enabled' vérifiée ou créée sur 'users'.");

    // ── Migration: ig_promo_seen (drawer « suivez-nous sur Instagram », 1×/user) ──
    await pool.query(`
      ALTER TABLE users
      ADD COLUMN IF NOT EXISTS ig_promo_seen BOOLEAN NOT NULL DEFAULT FALSE
    `);

    // ── Migration: has_seen_tutorial (aiguillage du tutoriel) ─────────────────
    // Utilisée par le web (server.js) et l'app mobile (routes/mobile.js) ;
    // ajoutée ici pour garantir sa présence sur toute base (dev incluse).
    await pool.query(`
      ALTER TABLE users
      ADD COLUMN IF NOT EXISTS has_seen_tutorial BOOLEAN NOT NULL DEFAULT FALSE
    `);
    console.log("✅ Colonne 'has_seen_tutorial' vérifiée ou créée sur 'users'.");

    // ── Fix: tous les users sans onboarding = apprennent le chinois (en→zh) ──
    // La colonne a été créée avec DEFAULT 'zh→en' dans une version précédente,
    // ce qui a affecté tous les anciens comptes. On corrige tous sauf ceux
    // qui ont explicitement fait l'onboarding (donc ont choisi leur direction).
    await pool.query(`
      UPDATE users
      SET quiz_direction = 'en→zh'
      WHERE onboarding_done = FALSE
        AND quiz_direction = 'zh→en'
    `);
    console.log("✅ Fix quiz_direction : anciens comptes remis à 'en→zh'.");

    // ── Migration: interface_lang (langue de l'UI, DÉCOUPLÉE de la direction) ──
    // 'en' | 'zh'. Découple la langue de l'interface de ce qu'on apprend.
    await pool.query(`
      ALTER TABLE users
      ADD COLUMN IF NOT EXISTS interface_lang VARCHAR(5)
    `);
    // Backfill : dérive la langue UI de la direction pour les comptes existants
    // (préserve le comportement actuel). Ne touche que les NULL → n'écrase jamais
    // un choix explicite fait ensuite dans l'onboarding/les réglages.
    await pool.query(`
      UPDATE users
      SET interface_lang = CASE WHEN quiz_direction = 'zh→en' THEN 'zh' ELSE 'en' END
      WHERE interface_lang IS NULL
    `);
    console.log("✅ Colonne 'interface_lang' vérifiée + backfill.");

    // ⚠️ SUPPRIMÉ : ancienne migration "resync stripe_status = status" au démarrage.
    // Elle écrasait stripe_status (la source de vérité, alimentée par les webhooks
    // Stripe) avec la colonne `status`, ce qui annulait de vrais abonnements actifs
    // quand une seule colonne était temporairement désalignée. Ne pas réintroduire :
    // la cohérence est garantie à l'écriture (webhook + welcome_page).

    // ════════════════════════════════════════════════════════════════════════
    //  PLATEFORME PROFESSEUR (Phase 1 — modèle de données)
    //  Un prof = un user avec role='teacher'. Les élèves restent des users
    //  normaux, reliés à une classe. Le prof lit leurs données existantes
    //  (user_mots, quiz_history). Tout est additif : ne casse rien.
    // ════════════════════════════════════════════════════════════════════════

    // ── Migration: role sur users ('student' par défaut | 'teacher') ──────────
    await pool.query(`
      ALTER TABLE users
      ADD COLUMN IF NOT EXISTS role VARCHAR(10) NOT NULL DEFAULT 'student'
    `);
    console.log("✅ Colonne 'role' vérifiée ou créée sur 'users'.");

    // ── Table classrooms (les classes créées par un prof) ─────────────────────
    await pool.query(`
      CREATE TABLE IF NOT EXISTS classrooms (
        id SERIAL PRIMARY KEY,
        teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        join_code VARCHAR(12) UNIQUE NOT NULL,
        archived BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_classrooms_teacher ON classrooms(teacher_id)
    `);
    console.log("✅ Table 'classrooms' vérifiée ou créée.");

    // ── Table classroom_students (élèves inscrits dans une classe) ────────────
    // UNIQUE(classroom_id, student_id) : un élève ne peut rejoindre 2x la même classe.
    await pool.query(`
      CREATE TABLE IF NOT EXISTS classroom_students (
        id SERIAL PRIMARY KEY,
        classroom_id INTEGER NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
        student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        status VARCHAR(12) NOT NULL DEFAULT 'active',
        joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (classroom_id, student_id)
      )
    `);
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_classroom_students_class ON classroom_students(classroom_id)
    `);
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_classroom_students_student ON classroom_students(student_id)
    `);
    console.log("✅ Table 'classroom_students' vérifiée ou créée.");

    // ── Migration: type de classe ('group' | 'private') ───────────────────────
    // Fonctionnellement identique ; sert à l'organisation (groupe = mêmes devoirs).
    await pool.query(`
      ALTER TABLE classrooms
      ADD COLUMN IF NOT EXISTS type VARCHAR(10) NOT NULL DEFAULT 'group'
    `);
    console.log("✅ Colonne 'type' vérifiée ou créée sur 'classrooms'.");

    // ── Migration: annuaire mentors (opt-in) + lien externe ───────────────────
    await pool.query(`
      ALTER TABLE users ADD COLUMN IF NOT EXISTS mentor_listed BOOLEAN NOT NULL DEFAULT FALSE
    `);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS mentor_link TEXT`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS mentor_bio TEXT`);
    console.log("✅ Colonnes mentor (listed/link/bio) vérifiées ou créées sur 'users'.");

    // ── Table lessons (notes de cours par classe) ─────────────────────────────
    await pool.query(`
      CREATE TABLE IF NOT EXISTS lessons (
        id SERIAL PRIMARY KEY,
        classroom_id INTEGER NOT NULL REFERENCES classrooms(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        summary TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_lessons_classroom ON lessons(classroom_id)
    `);
    console.log("✅ Table 'lessons' vérifiée ou créée.");

    // ── Table lesson_words (mots à apprendre, reliés au dictionnaire 'mots') ───
    await pool.query(`
      CREATE TABLE IF NOT EXISTS lesson_words (
        id SERIAL PRIMARY KEY,
        lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
        mot_id INTEGER NOT NULL REFERENCES mots(id) ON DELETE CASCADE,
        UNIQUE (lesson_id, mot_id)
      )
    `);
    await pool.query(`
      CREATE INDEX IF NOT EXISTS idx_lesson_words_lesson ON lesson_words(lesson_id)
    `);
    console.log("✅ Table 'lesson_words' vérifiée ou créée.");

    // ── Table lesson_quiz_results : quiz passés par les élèves sur une task ────
    await pool.query(`
      CREATE TABLE IF NOT EXISTS lesson_quiz_results (
        id SERIAL PRIMARY KEY,
        lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
        student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        score INTEGER,
        total INTEGER,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_lqr_lesson ON lesson_quiz_results(lesson_id)`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_lqr_student ON lesson_quiz_results(student_id)`);
    console.log("✅ Table 'lesson_quiz_results' vérifiée ou créée.");

    // ── Table teacher_slots : agenda prof (créneaux de dispo + réservation élève) ─
    // La réservation est REPLIÉE dans le créneau : student_id NULL = créneau LIBRE.
    // Réserver = UPDATE atomique (WHERE student_id IS NULL) → pas de double-booking.
    await pool.query(`
      CREATE TABLE IF NOT EXISTS teacher_slots (
        id SERIAL PRIMARY KEY,
        teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        starts_at TIMESTAMPTZ NOT NULL,
        ends_at TIMESTAMPTZ NOT NULL,
        student_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        status VARCHAR(12) NOT NULL DEFAULT 'open',
        note TEXT,
        booked_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_teacher_slots_teacher ON teacher_slots(teacher_id, starts_at)`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_teacher_slots_student ON teacher_slots(student_id)`);
    // Récompenses prof idempotentes par créneau : reward_given = « cours donné »
    // (crédité au join visio), task_reward_given = « task envoyée ».
    await pool.query(`ALTER TABLE teacher_slots
      ADD COLUMN IF NOT EXISTS reward_given BOOLEAN NOT NULL DEFAULT FALSE,
      ADD COLUMN IF NOT EXISTS task_reward_given BOOLEAN NOT NULL DEFAULT FALSE`);
    console.log("✅ Table 'teacher_slots' vérifiée ou créée.");

    // ── Table lesson_notes : notes PRIVÉES du prof prises pendant la visio ──────
    // Un document de notes par cours (slot teacher_slots). teacher_id = auteur
    // (autorisation vérifiée via le slot). Pas de FK sur slot_id : un créneau peut
    // être supprimé (annulation/reprog) sans qu'on veuille perdre l'historique.
    await pool.query(`
      CREATE TABLE IF NOT EXISTS lesson_notes (
        slot_id INTEGER PRIMARY KEY,
        teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        body TEXT NOT NULL DEFAULT '',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_lesson_notes_teacher ON lesson_notes(teacher_id)`);
    console.log("✅ Table 'lesson_notes' vérifiée ou créée.");

    // ── Table lesson_recaps : compte rendu IA d'un cours (transcription → LLM) ──
    // 1 ligne par slot. status : pending (transcription activée, en attente du
    // webhook Daily) | ready (résumé + mots prêts) | none (pas de transcript) |
    // error. Alimentée par le webhook Daily + DeepSeek ; lue par la popup fin de
    // cours pour préremplir. transcript gardé court (purge RGPD).
    await pool.query(`
      CREATE TABLE IF NOT EXISTS lesson_recaps (
        slot_id INTEGER PRIMARY KEY,
        status VARCHAR(12) NOT NULL DEFAULT 'pending',
        summary TEXT NOT NULL DEFAULT '',
        words JSONB NOT NULL DEFAULT '[]'::jsonb,
        transcript TEXT,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log("✅ Table 'lesson_recaps' vérifiée ou créée.");

    // ── Table teacher_availability : « semaine type » récurrente du prof ────────
    // Un bloc = un créneau HORAIRE d'1h ouvert un jour de semaine donné
    // (weekday 0=lundi … 6=dimanche, hour 0..23). Les créneaux réservables des
    // élèves se DÉRIVENT de ce modèle (horizon glissant), moins ce qui est déjà
    // réservé (teacher_slots). teacher_slots ne contient donc QUE des cours réservés.
    await pool.query(`
      CREATE TABLE IF NOT EXISTS teacher_availability (
        teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        weekday SMALLINT NOT NULL,
        hour SMALLINT NOT NULL,
        PRIMARY KEY (teacher_id, weekday, hour)
      )
    `);
    // Un seul cours réservé par (prof, horaire) → anti double-booking au niveau DB.
    await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS uniq_teacher_slot_booked ON teacher_slots(teacher_id, starts_at) WHERE status = 'booked'`);
    console.log("✅ Table 'teacher_availability' vérifiée ou créée.");

    // ── Table teacher_ratings : notes données par les élèves (1 note / élève / prof) ─
    // La soumission des notes se fera plus tard ; la table est prête + la moyenne est
    // déjà exposée dans les stats prof.
    await pool.query(`
      CREATE TABLE IF NOT EXISTS teacher_ratings (
        id SERIAL PRIMARY KEY,
        teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
        comment TEXT,
        created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (teacher_id, student_id)
      )
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_teacher_ratings_teacher ON teacher_ratings(teacher_id)`);
    console.log("✅ Table 'teacher_ratings' vérifiée ou créée.");

    // ── Table teacher_date_slots : dispos PONCTUELLES sur une date précise ──────
    // S'AJOUTENT à la semaine type (teacher_availability). Un bloc = 1h ouverte un
    // jour donné. Permet d'ouvrir/retirer des créneaux pour une date spécifique.
    await pool.query(`
      CREATE TABLE IF NOT EXISTS teacher_date_slots (
        teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        day DATE NOT NULL,
        hour SMALLINT NOT NULL,
        PRIMARY KEY (teacher_id, day, hour)
      )
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_teacher_date_slots ON teacher_date_slots(teacher_id, day)`);
    console.log("✅ Table 'teacher_date_slots' vérifiée ou créée.");

    // ── Migration: profil professeur (annuaire mentor) ────────────────────────
    // (mentor_listed / mentor_bio / mentor_link existent déjà)
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS years_experience INT`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS languages_spoken TEXT`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS mentor_links JSONB NOT NULL DEFAULT '[]'::jsonb`);
    // Langues enseignées (liste, ex "Chinese, English") + prix d'une séance
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS teaching_languages TEXT`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS password_changed_at TIMESTAMPTZ`); // cf. lib/passwords.js
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS session_price NUMERIC(8,2)`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS session_currency VARCHAR(3) DEFAULT 'EUR'`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS presentation_video TEXT`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS timezone TEXT`); // fuseau IANA du prof (ex. Asia/Shanghai)
    console.log("✅ Colonnes profil prof (years_experience/languages_spoken/mentor_links/teaching_languages/session_price/presentation_video) vérifiées.");

    // ── Migration: Rail B (cours payants) — Stripe Connect + durée de cours ────
    // Compte Stripe Connect Express du prof (payouts) + flags miroir du statut
    // renvoyé par Stripe (accounts.retrieve). lesson_duration_min = durée d'un
    // cours payant (pour le futur achat de package élève). Prod, additif.
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS stripe_connect_id TEXT`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS connect_payouts_enabled BOOLEAN NOT NULL DEFAULT FALSE`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS connect_details_submitted BOOLEAN NOT NULL DEFAULT FALSE`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS lesson_duration_min SMALLINT`);
    console.log("✅ Colonnes Rail B (stripe_connect_id/connect_payouts_enabled/connect_details_submitted/lesson_duration_min) vérifiées.");

    // ── Entitlement Teacher Pro (abonnement prof) — miroir de rc_expires_at ────
    // Ajoutées historiquement à la main en prod ; codifiées ici pour que toute DB
    // (branche dev, DB fraîche) les possède. /api/m/me et isTeacherPro en dépendent.
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS teacher_pro_expires_at TIMESTAMPTZ`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS teacher_pro_will_renew BOOLEAN NOT NULL DEFAULT FALSE`);
    console.log("✅ Colonnes Teacher Pro (teacher_pro_expires_at/teacher_pro_will_renew) vérifiées.");

    // ── Rail B / Phase 2 : packages de cours payants + ledger de crédits ──────
    // L'élève achète N crédits (cours) chez un prof (paiement unique Stripe, EUR,
    // encaissé par la plateforme). Réserver un cours payant consomme 1 crédit.
    // Reversement au prof (escrow) = Phase 3. Prix/commission figés à l'achat.
    await pool.query(`
      CREATE TABLE IF NOT EXISTS lesson_packages (
        id SERIAL PRIMARY KEY,
        student_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        teacher_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        credits_total INT NOT NULL,
        credits_left INT NOT NULL,
        unit_price NUMERIC(8,2) NOT NULL,
        currency VARCHAR(3) NOT NULL DEFAULT 'EUR',
        commission_rate NUMERIC(4,3) NOT NULL,
        status VARCHAR(16) NOT NULL DEFAULT 'active',  -- active | expired | refunded
        stripe_checkout_session_id TEXT,
        stripe_payment_intent_id TEXT,
        paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_lesson_packages_student_teacher ON lesson_packages(student_id, teacher_id, status)`);
    // Idempotence webhook : une session Checkout ne crée qu'un package.
    await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS uniq_lesson_packages_session ON lesson_packages(stripe_checkout_session_id) WHERE stripe_checkout_session_id IS NOT NULL`);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS lesson_credits_ledger (
        id SERIAL PRIMARY KEY,
        package_id INT NOT NULL REFERENCES lesson_packages(id) ON DELETE CASCADE,
        student_id INT NOT NULL,
        delta INT NOT NULL,
        reason VARCHAR(16) NOT NULL,  -- purchase | consume | refund | expire
        slot_id INT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_credits_ledger_package ON lesson_credits_ledger(package_id)`);
    // Lien slot → package consommé (+ futur payout escrow en Phase 3).
    await pool.query(`ALTER TABLE teacher_slots ADD COLUMN IF NOT EXISTS package_id INT`);
    await pool.query(`ALTER TABLE teacher_slots ADD COLUMN IF NOT EXISTS payout_status VARCHAR(16)`);
    await pool.query(`ALTER TABLE teacher_slots ADD COLUMN IF NOT EXISTS stripe_transfer_id TEXT`);
    // Essai payant (prix unique 6€, commission 50%) : un « package » d'1 crédit flaggé
    // is_trial. Le flux crédits normal l'ignore (AND is_trial = FALSE) ; seul book-trial
    // le consomme. Le payout escrow reste identique (unit_price × (1 − commission)).
    await pool.query(`ALTER TABLE lesson_packages ADD COLUMN IF NOT EXISTS is_trial BOOLEAN NOT NULL DEFAULT FALSE`);
    console.log("✅ Rail B Phase 2 (lesson_packages / lesson_credits_ledger / teacher_slots.package_id) vérifiés.");

    // ── Migration: parrainage (referral) ──────────────────────────────────────
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_code VARCHAR(12)`);
    await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS users_referral_code_key ON users(referral_code) WHERE referral_code IS NOT NULL`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS referred_by INT`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS referral_rewarded BOOLEAN NOT NULL DEFAULT FALSE`);
    console.log("✅ Colonnes parrainage (referral_code/referred_by/referral_rewarded) vérifiées.");

    // ── Sign in with Apple : `sub` Apple stable (email peut être un relais privé) ──
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS apple_id TEXT`);
    await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS users_apple_id_key ON users(apple_id) WHERE apple_id IS NOT NULL`);
    console.log("✅ Colonne Sign in with Apple (apple_id) vérifiée.");

    // ── JiaStore : marketplace de packs de mots ───────────────────────────────
    // word_packs = packs vendables ; word_pack_items = mots du pack ;
    // pack_purchases = achats (empêche le rachat, trace les ventes).
    await pool.query(`
      CREATE TABLE IF NOT EXISTS word_packs (
        id SERIAL PRIMARY KEY,
        creator_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
        creator_name TEXT,
        title TEXT NOT NULL,
        description TEXT,
        price INTEGER NOT NULL DEFAULT 0 CHECK (price >= 0),
        cover_key TEXT,
        is_official BOOLEAN NOT NULL DEFAULT FALSE,
        published BOOLEAN NOT NULL DEFAULT TRUE,
        sales_count INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS word_pack_items (
        pack_id INTEGER NOT NULL REFERENCES word_packs(id) ON DELETE CASCADE,
        mot_id INTEGER NOT NULL REFERENCES mots(id) ON DELETE CASCADE,
        PRIMARY KEY (pack_id, mot_id)
      )
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS pack_purchases (
        id SERIAL PRIMARY KEY,
        pack_id INTEGER NOT NULL REFERENCES word_packs(id) ON DELETE CASCADE,
        buyer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        price_paid INTEGER NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        UNIQUE (pack_id, buyer_id)
      )
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_word_packs_published ON word_packs(published)`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_pack_items_pack ON word_pack_items(pack_id)`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_pack_purchases_buyer ON pack_purchases(buyer_id)`);
    console.log("✅ Tables JiaStore (word_packs/word_pack_items/pack_purchases) vérifiées.");

    // ── Migration : langue du pack (cours multilingue) ─────────────────────────
    // Un pack enseigne UNE langue. Le store ne montre à l'apprenant que les packs
    // de sa learning_lang. Backfill depuis la langue majoritaire des mots du pack.
    await pool.query(`ALTER TABLE word_packs ADD COLUMN IF NOT EXISTS lang VARCHAR(8) NOT NULL DEFAULT 'zh'`);
    await pool.query(`
      UPDATE word_packs wp SET lang = sub.lang FROM (
        SELECT i.pack_id, mode() WITHIN GROUP (ORDER BY m.lang) AS lang
        FROM word_pack_items i JOIN mots m ON m.id = i.mot_id
        GROUP BY i.pack_id
      ) sub
      WHERE sub.pack_id = wp.id AND sub.lang IS NOT NULL AND wp.lang IS DISTINCT FROM sub.lang
    `);
    console.log("✅ Colonne 'lang' sur word_packs vérifiée + backfill.");

    // ── Migration : langue de BASE du pack (paire de langues) ──────────────────
    // Un pack couvre une PAIRE (lang = langue apprise du créateur, native_lang =
    // sa langue d'interface). Le store ne le montre qu'aux utilisateurs dont la
    // direction correspond à cette paire (dans un sens OU l'autre). Backfill : les
    // packs existants sont la paire zh↔en → native_lang 'en' par défaut.
    await pool.query(`ALTER TABLE word_packs ADD COLUMN IF NOT EXISTS native_lang VARCHAR(8)`);
    await pool.query(`UPDATE word_packs SET native_lang = 'en' WHERE native_lang IS NULL`);
    await pool.query(`ALTER TABLE word_packs ALTER COLUMN native_lang SET DEFAULT 'en'`);
    console.log("✅ Colonne 'native_lang' sur word_packs vérifiée + backfill.");

    // ── Migration : promotion de pack (boost payé en coins → mise en avant store)
    // + remise TEMPORAIRE optionnelle sur le prix (appliquée tant que le boost est actif).
    await pool.query(`ALTER TABLE word_packs ADD COLUMN IF NOT EXISTS boosted_until TIMESTAMPTZ`);
    await pool.query(`ALTER TABLE word_packs ADD COLUMN IF NOT EXISTS boosted_from TIMESTAMPTZ`);
    await pool.query(`ALTER TABLE word_packs ADD COLUMN IF NOT EXISTS discount_pct SMALLINT NOT NULL DEFAULT 0`);
    await pool.query(`ALTER TABLE word_packs ADD COLUMN IF NOT EXISTS hidden_until TIMESTAMPTZ`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_word_packs_boosted ON word_packs(boosted_until)`);

    // ── Migration : personnalisation visuelle des packs (couleur + icône du header)
    await pool.query(`ALTER TABLE word_packs ADD COLUMN IF NOT EXISTS cover_color VARCHAR(20)`);
    await pool.query(`ALTER TABLE word_packs ADD COLUMN IF NOT EXISTS cover_icon  VARCHAR(60)`);

    // ── Migration : logo partenaire institutionnel (URL servie depuis /logos/*)
    await pool.query(`ALTER TABLE word_packs ADD COLUMN IF NOT EXISTS logo_url TEXT`);

    // ── Migration : modèle concept many-to-many (lexeme_senses) + mot_tr ───────
    // Un lexème peut appartenir à plusieurs sens → dédup des lexèmes tout en
    // gardant les concepts fidèles. Guardé : ne s'exécute que si `meanings` existe.
    try {
      const hasMeanings = await pool.query("SELECT to_regclass('public.meanings') AS t");
      if (hasMeanings.rows[0].t) {
        await pool.query(`
          CREATE TABLE IF NOT EXISTS lexeme_senses (
            mot_id     integer NOT NULL REFERENCES mots(id)     ON DELETE CASCADE,
            meaning_id integer NOT NULL REFERENCES meanings(id) ON DELETE CASCADE,
            PRIMARY KEY (mot_id, meaning_id)
          )`);
        await pool.query(`CREATE INDEX IF NOT EXISTS idx_lexeme_senses_meaning ON lexeme_senses(meaning_id)`);
        // Backfill une seule fois (si la table est vide) depuis le lien 1:1.
        await pool.query(`
          INSERT INTO lexeme_senses (mot_id, meaning_id)
          SELECT id, meaning_id FROM mots
          WHERE meaning_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM lexeme_senses)
          ON CONFLICT DO NOTHING`);
        // ANTI-RÉSURRECTION (à CHAQUE boot, AVANT le re-linker ci-dessous) :
        // une connexion supprimée via l'édition (DELETE lexeme_senses) laissait le
        // lexème délié avec `mots.meaning_id` pointant encore vers le concept — que
        // le re-linker orphelin ci-dessous ressuscitait au boot suivant. On dé-pointe
        // donc ces `meaning_id` pendouillants vers un sens que le lexème possède
        // ENCORE (min restant), sinon NULL. SÛR vis-à-vis des vrais orphelins crawler :
        // on ne touche QUE les lexèmes retirés d'un concept ENCORE VIVANT (qui a
        // d'autres membres) — signature d'une suppression volontaire. Un orphelin
        // crawler jamais lié pointe vers un concept sans autre membre → EXISTS faux
        // → intact → toujours re-lié par le bloc suivant. (Le correctif à la source
        // vit dans syncConceptSiblings ; ceci rattrape le backlog d'avant le fix.)
        const unstuck = await pool.query(`
          UPDATE mots m
          SET meaning_id = (SELECT min(ls.meaning_id) FROM lexeme_senses ls WHERE ls.mot_id = m.id)
          WHERE m.meaning_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM lexeme_senses ls WHERE ls.mot_id = m.id AND ls.meaning_id = m.meaning_id)
            AND EXISTS (SELECT 1 FROM lexeme_senses ls WHERE ls.meaning_id = m.meaning_id)`);
        if (unstuck.rowCount) console.log(`🔧 anti-résurrection : ${unstuck.rowCount} pointeur(s) meaning_id pendouillant(s) nettoyé(s).`);
        // Auto-réparation (à CHAQUE boot) : un mot inséré avec seulement
        // mots.meaning_id (ex. crawler / insert manuel) mais SANS ligne
        // lexeme_senses est invisible partout (search/collection/mot_tr font un
        // JOIN lexeme_senses). On recrée le lien manquant depuis meaning_id.
        // Idempotent : ne touche que les orphelins.
        const relinked = await pool.query(`
          INSERT INTO lexeme_senses (mot_id, meaning_id)
          SELECT id, meaning_id FROM mots m
          WHERE m.meaning_id IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM lexeme_senses ls WHERE ls.mot_id = m.id)
          ON CONFLICT DO NOTHING`);
        if (relinked.rowCount) console.log(`🔧 lexeme_senses : ${relinked.rowCount} mot(s) orphelin(s) re-liés.`);
        // Trigger réactif : à l'insertion de mots (crawler bulk compris), crée le
        // lien lexeme_senses depuis meaning_id → un mot ajouté est immédiatement
        // visible en recherche/collection SANS redémarrage. Statement-level +
        // REFERENCING NEW TABLE (efficace sur insert de masse), comme le trigger
        // d'enregistrement des langues.
        await pool.query(`
          CREATE OR REPLACE FUNCTION link_mot_senses() RETURNS trigger AS $lm$
          BEGIN
            INSERT INTO lexeme_senses (mot_id, meaning_id)
            SELECT id, meaning_id FROM newrows WHERE meaning_id IS NOT NULL
            ON CONFLICT DO NOTHING;
            RETURN NULL;
          END; $lm$ LANGUAGE plpgsql`);
        await pool.query(`DROP TRIGGER IF EXISTS trg_link_mot_senses ON mots`);
        await pool.query(`
          CREATE TRIGGER trg_link_mot_senses AFTER INSERT ON mots
          REFERENCING NEW TABLE AS newrows FOR EACH STATEMENT
          EXECUTE FUNCTION link_mot_senses()`);
        console.log("✅ Trigger lexeme_senses (auto-lien meaning_id) vérifié.");
        // Invariant : un créateur possède les concepts de SES packs UNIQUEMENT dans
        // la langue du CONTENU du pack (wp.lang = la langue apprise du pack) — jamais
        // dans la langue de traduction (wp.native_lang). Sinon, sur des parcours
        // miroirs (fr←en ET en←fr), les traductions d'un pack fuiteraient dans le
        // parcours de l'autre langue. La réciprocité pour les apprenants de l'autre
        // langue passe par l'ACHAT (qui résout vers la langue de l'acheteur), pas par
        // la possession du créateur. Parcours hermétiques. Idempotent.
        try {
          const heal = await pool.query(`
            INSERT INTO user_mots (user_id, mot_id, meaning_id, score)
            SELECT DISTINCT wp.creator_id, lx.id, lp.meaning_id, 0
            FROM word_packs wp
            JOIN word_pack_items wpi ON wpi.pack_id = wp.id
            JOIN lexeme_senses lp ON lp.mot_id = wpi.mot_id
            JOIN lexeme_senses ll ON ll.meaning_id = lp.meaning_id
            JOIN mots lx ON lx.id = ll.mot_id AND lx.lang = wp.lang
            WHERE wp.creator_id IS NOT NULL
            ON CONFLICT DO NOTHING`);
          if (heal.rowCount) console.log(`🔧 collections créateurs : ${heal.rowCount} possession(s) de pack rétablie(s).`);
        } catch (e) { console.error('creator-pack heal:', e.message); }
        // Anti-fuite : retire les possessions JAMAIS étudiées (score 0, nb_quiz 0)
        // d'un concept présent dans un pack de l'utilisateur, mais dans une langue
        // qui n'est la langue de CONTENU (wp.lang) d'AUCUN de ses packs contenant ce
        // concept — càd les traductions fuitées par l'ancien backfill (qui accordait
        // aussi wp.native_lang). Sûr : ne touche aucun mot travaillé, ni un mot
        // légitimement possédé comme contenu d'un autre pack, ni un mot capturé/appris.
        try {
          const leak = await pool.query(`
            DELETE FROM user_mots um USING mots m
            WHERE um.mot_id = m.id
              AND COALESCE(um.score,0) = 0 AND COALESCE(um.nb_quiz,0) = 0
              AND EXISTS (
                SELECT 1 FROM word_packs wp JOIN word_pack_items wpi ON wpi.pack_id = wp.id
                JOIN lexeme_senses lp ON lp.mot_id = wpi.mot_id
                WHERE wp.creator_id = um.user_id AND lp.meaning_id = um.meaning_id
              )
              AND NOT EXISTS (
                SELECT 1 FROM word_packs wp JOIN word_pack_items wpi ON wpi.pack_id = wp.id
                JOIN lexeme_senses lp ON lp.mot_id = wpi.mot_id
                WHERE wp.creator_id = um.user_id AND lp.meaning_id = um.meaning_id
                  AND m.lang = wp.lang
              )`);
          if (leak.rowCount) console.log(`🔧 anti-fuite sessions : ${leak.rowCount} possession(s) fuitée(s) retirée(s).`);
        } catch (e) { console.error('session-leak cleanup:', e.message); }
        await pool.query(`
          CREATE OR REPLACE FUNCTION mot_tr(p_mot_id int, p_native text) RETURNS text
          LANGUAGE sql STABLE AS $fn$
            SELECT string_agg(DISTINCT tr.chinese, ' / ' ORDER BY tr.chinese)
            FROM lexeme_senses a
            JOIN lexeme_senses b ON b.meaning_id = a.meaning_id
            JOIN mots tr ON tr.id = b.mot_id
            WHERE a.mot_id = p_mot_id AND tr.lang = p_native AND tr.id <> p_mot_id
          $fn$`);
        console.log("✅ lexeme_senses (M2M) + mot_tr vérifiés.");

        // Possession PAR-SENS : user_mots.meaning_id + PK à 3 colonnes + mot_tr_sense.
        await pool.query(`ALTER TABLE user_mots ADD COLUMN IF NOT EXISTS meaning_id integer REFERENCES meanings(id)`);
        await pool.query(`
          UPDATE user_mots um
          SET meaning_id = (SELECT min(ls.meaning_id) FROM lexeme_senses ls WHERE ls.mot_id = um.mot_id)
          WHERE um.meaning_id IS NULL
            AND EXISTS (SELECT 1 FROM lexeme_senses ls WHERE ls.mot_id = um.mot_id)`);
        // Bascule la PK vers (user_id, mot_id, meaning_id) une fois meaning_id peuplé.
        const pk = await pool.query(`
          SELECT string_agg(kcu.column_name, ',' ORDER BY kcu.ordinal_position) AS cols
          FROM information_schema.table_constraints tc
          JOIN information_schema.key_column_usage kcu ON kcu.constraint_name = tc.constraint_name
          WHERE tc.table_name = 'user_mots' AND tc.constraint_type = 'PRIMARY KEY'`);
        if (pk.rows[0].cols === 'user_id,mot_id'
            && !(await pool.query(`SELECT 1 FROM user_mots WHERE meaning_id IS NULL LIMIT 1`)).rows.length) {
          await pool.query(`ALTER TABLE user_mots ALTER COLUMN meaning_id SET NOT NULL`);
          await pool.query(`ALTER TABLE user_mots DROP CONSTRAINT user_mots_pkey`);
          await pool.query(`ALTER TABLE user_mots ADD PRIMARY KEY (user_id, mot_id, meaning_id)`);
        }
        await pool.query(`
          CREATE OR REPLACE FUNCTION mot_tr_sense(p_mot_id int, p_meaning int, p_native text) RETURNS text
          LANGUAGE sql STABLE AS $fn$
            SELECT string_agg(DISTINCT tr.chinese, ' / ' ORDER BY tr.chinese)
            FROM lexeme_senses b JOIN mots tr ON tr.id = b.mot_id
            WHERE b.meaning_id = p_meaning AND tr.lang = p_native AND tr.id <> p_mot_id
          $fn$`);
        console.log("✅ user_mots.meaning_id (par-sens) + mot_tr_sense vérifiés.");
      }
    } catch (e) { console.error('lexeme_senses migration:', e.message); }

    // ── Trophées : débloqués une fois, récompense en coins créditée à l'unlock ──
    // trophies_init : au 1er sync on backfill les paliers DÉJÀ atteints à 0 ₵
    // (badges rétro sans crédit) → pas d'inflation ; ensuite crédit normal.
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS trophies_init BOOLEAN NOT NULL DEFAULT FALSE`);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS user_trophies (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        trophy_id VARCHAR(48) NOT NULL,
        coins_awarded INTEGER NOT NULL DEFAULT 0,
        unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (user_id, trophy_id)
      )
    `);

    // ── Learning paths (parcours d'apprentissage multi-langues) ────────────────
    // Un user peut avoir plusieurs parcours (apprendre zh ET fr), chacun sa
    // collection (déjà scindée par mots.lang = learning_lang). Le parcours ACTIF
    // = celui dont learning_lang == users.learning_lang (dérivé, pas de colonne
    // active_path_id). UNIQUE(user_id, learning_lang) : un parcours par langue cible.
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS learning_paths (
          id SERIAL PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          learning_lang VARCHAR(8) NOT NULL,
          native_lang VARCHAR(8) NOT NULL,
          title TEXT,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          UNIQUE (user_id, learning_lang)
        )
      `);
      // Backfill : un parcours par défaut depuis la paire courante de chaque user.
      await pool.query(`
        INSERT INTO learning_paths (user_id, learning_lang, native_lang)
        SELECT id, COALESCE(learning_lang, 'zh'), COALESCE(native_lang, 'en')
        FROM users
        WHERE learning_lang IS NOT NULL
        ON CONFLICT (user_id, learning_lang) DO NOTHING
      `);
      // Pointeur du parcours ACTIF : learning_paths devient la SOURCE DE VÉRITÉ,
      // users.(learning_lang, native_lang, interface_lang, quiz_direction) = MIROIR.
      await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS active_path_id INTEGER REFERENCES learning_paths(id)`);
      // Désigne l'actif : le parcours qui matche la paire courante, sinon le plus
      // ancien (couvre les users mono-parcours dont users.* était erroné).
      await pool.query(`
        UPDATE users u SET active_path_id = COALESCE(
          (SELECT lp.id FROM learning_paths lp WHERE lp.user_id = u.id AND lp.learning_lang = u.learning_lang ORDER BY lp.id LIMIT 1),
          (SELECT lp.id FROM learning_paths lp WHERE lp.user_id = u.id ORDER BY lp.id LIMIT 1)
        ) WHERE u.active_path_id IS NULL
      `);
      // Resynchronise le miroir users.* DEPUIS le parcours actif (vérité). Corrige
      // les contradictions (ex. données learning_paths mises à jour à la main).
      await pool.query(`
        UPDATE users u
        SET learning_lang = lp.learning_lang, native_lang = lp.native_lang,
            interface_lang = lp.native_lang,
            quiz_direction = CASE WHEN lp.learning_lang = 'zh' THEN 'en→zh' ELSE 'zh→en' END
        FROM learning_paths lp
        WHERE lp.id = u.active_path_id
          AND (u.learning_lang IS DISTINCT FROM lp.learning_lang
            OR u.native_lang IS DISTINCT FROM lp.native_lang)
      `);
      console.log("✅ Table 'learning_paths' + active_path_id + resync miroir users.* vérifiés.");

      // Stats PAR PARCOURS : quiz_history et duels gagnent une langue (celle du
      // cours au moment de l'activité) pour scoper les compteurs du compte. Tout
      // l'historique d'avant le multi-cours était du chinois → backfill 'zh'.
      await pool.query(`ALTER TABLE quiz_history ADD COLUMN IF NOT EXISTS lang varchar(8)`);
      await pool.query(`ALTER TABLE duels ADD COLUMN IF NOT EXISTS lang varchar(8)`);
      await pool.query(`UPDATE quiz_history SET lang = 'zh' WHERE lang IS NULL`);
      await pool.query(`UPDATE duels SET lang = 'zh' WHERE lang IS NULL`);
      // Coins réellement gagnés par quiz : l'historique de compte affichait une
      // ré-estimation client fausse (paliers fixes) faute de valeur stockée. On
      // persiste désormais le montant serveur ; les vieux quiz restent NULL → « — ».
      await pool.query(`ALTER TABLE quiz_history ADD COLUMN IF NOT EXISTS coins_earned INTEGER`);
      console.log("✅ quiz_history.lang + duels.lang + coins_earned (stats par parcours) vérifiés.");
    } catch (e) { console.error('learning_paths migration:', e.message); }

    // ── Registre des langues + LISTENER d'auto-enregistrement ──────────────────
    // `languages` = source de vérité des langues apprenables (métadonnées + flag).
    // Un TRIGGER sur `mots` y insère automatiquement tout nouveau code langue dès
    // qu'un mot de cette langue est inséré (ex. le crawler ajoute l'espagnol) → le
    // front, qui lit /api/m/languages, devient réactif sans redéploiement.
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS languages (
          code VARCHAR(8) PRIMARY KEY,
          name TEXT,
          endonym TEXT,
          has_pinyin BOOLEAN DEFAULT FALSE,
          tts VARCHAR(16),
          learnable BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `);
      // Métadonnées des langues connues (l'espagnol est prêt : il apparaîtra tout
      // seul dès qu'il aura du contenu). ON CONFLICT DO NOTHING → ne réécrit pas
      // d'éventuelles retouches manuelles.
      await pool.query(`
        INSERT INTO languages (code, name, endonym, has_pinyin, tts) VALUES
          ('zh','Chinese','中文',TRUE,'zh-CN'),
          ('en','English','English',FALSE,'en-US'),
          ('fr','French','Français',FALSE,'fr-FR'),
          ('es','Spanish','Español',FALSE,'es-ES'),
          ('de','German','Deutsch',FALSE,'de-DE'),
          ('it','Italian','Italiano',FALSE,'it-IT'),
          ('pt','Portuguese','Português',FALSE,'pt-PT'),
          ('ja','Japanese','日本語',FALSE,'ja-JP'),
          ('ko','Korean','한국어',FALSE,'ko-KR'),
          ('ru','Russian','Русский',FALSE,'ru-RU')
        ON CONFLICT (code) DO NOTHING
      `);
      // Backfill : tout code déjà présent dans mots et pas encore enregistré.
      await pool.query(`
        INSERT INTO languages (code) SELECT DISTINCT lang FROM mots WHERE lang IS NOT NULL
        ON CONFLICT (code) DO NOTHING
      `);
      // Le listener : trigger AFTER INSERT (niveau STATEMENT, table de transition →
      // efficace même sur les inserts en masse du crawler) qui enregistre les
      // nouveaux codes langue automatiquement.
      await pool.query(`
        CREATE OR REPLACE FUNCTION register_languages() RETURNS trigger AS $rl$
        BEGIN
          INSERT INTO languages (code)
          SELECT DISTINCT lang FROM newrows WHERE lang IS NOT NULL
          ON CONFLICT (code) DO NOTHING;
          RETURN NULL;
        END;
        $rl$ LANGUAGE plpgsql
      `);
      await pool.query(`DROP TRIGGER IF EXISTS trg_register_languages ON mots`);
      await pool.query(`
        CREATE TRIGGER trg_register_languages
          AFTER INSERT ON mots
          REFERENCING NEW TABLE AS newrows
          FOR EACH STATEMENT EXECUTE FUNCTION register_languages()
      `);
      console.log("✅ Table 'languages' + trigger d'auto-enregistrement vérifiés.");
    } catch (e) { console.error('languages registry migration:', e.message); }

    // ── Red envelopes (虹包) : virements de coins entre utilisateurs ───────────
    await pool.query(`
      CREATE TABLE IF NOT EXISTS red_envelopes (
        id SERIAL PRIMARY KEY,
        sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        amount INTEGER NOT NULL CHECK (amount > 0),
        message TEXT,
        seen BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_red_env_recipient_unseen ON red_envelopes(recipient_id) WHERE seen = FALSE`);
    console.log("✅ Table 'red_envelopes' vérifiée.");

    // ── Notifications in-app (centre 🔔) ──────────────────────────────────────
    await pool.query(`
      CREATE TABLE IF NOT EXISTS notifications (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        type TEXT NOT NULL,
        title TEXT NOT NULL,
        body TEXT,
        data JSONB,
        read BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at DESC)`);

    // ── Messagerie prof ↔ élève (1:1, texte) ─────────────────────────────────
    // Une conversation = une paire (teacher_id, student_id) unique. *_read_at =
    // dernière lecture de chaque partie (→ compteur de non-lus). Autorisation
    // d'ouverture gérée côté route (lien classe actif OU cours d'essai booké).
    await pool.query(`
      CREATE TABLE IF NOT EXISTS conversations (
        id SERIAL PRIMARY KEY,
        teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        last_message_at TIMESTAMP,
        teacher_read_at TIMESTAMP,
        student_read_at TIMESTAMP,
        UNIQUE (teacher_id, student_id)
      )
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_conversations_teacher ON conversations(teacher_id, last_message_at DESC)`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_conversations_student ON conversations(student_id, last_message_at DESC)`);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS messages (
        id SERIAL PRIMARY KEY,
        conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        body TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id, id)`);
    console.log("✅ Tables 'conversations' / 'messages' vérifiées.");

    // Relance email "long time no see" : dernière relance envoyée (anti-spam).
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS reengage_emailed_at TIMESTAMP`);
    // Abonnement premium via RevenueCat (Play Billing / StoreKit) — piloté par webhook.
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS rc_expires_at TIMESTAMP`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS rc_will_renew BOOLEAN`);
    // Token Expo Push (notifications natives Android/iOS).
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS expo_push_token TEXT`);
    // Journal des push natifs : un envoi = une ligne, opened_at quand la personne la touche
    // (POST /api/m/push-opened). Sert au taux de clic de la page stats admin.
    await pool.query(`CREATE TABLE IF NOT EXISTS push_log (
      id BIGSERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      ok BOOLEAN,
      sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      opened_at TIMESTAMPTZ
    )`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_push_log_sent ON push_log(sent_at)`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_push_log_user ON push_log(user_id)`);
    // Messages envoyés depuis Réglages → « Reach us » (lus dans la page stats admin).
    await pool.query(`CREATE TABLE IF NOT EXISTS feedback (
      id BIGSERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      message TEXT NOT NULL,
      platform TEXT,
      app_version TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_feedback_user ON feedback(user_id, created_at)`);
    // Avatar : picto choisi (nom d'icône Ionicons) + couleur de fond (hex).
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_icon TEXT`);
    await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_color TEXT`);
    console.log("✅ Table 'notifications' + reengage_emailed_at vérifiées.");

    // Index de perf sur les tables chaudes filtrées par user (page account, profil,
    // stats, contributions). Sans eux ces requêtes font des scans séquentiels qui
    // ralentissent à mesure que les données de tous les users grossissent.
    // try/catch : ces tables legacy peuvent être absentes sur une base de dev neuve.
    try {
      await pool.query(`CREATE INDEX IF NOT EXISTS idx_user_mots_user ON user_mots(user_id)`);
      await pool.query(`CREATE INDEX IF NOT EXISTS idx_quiz_history_user_date ON quiz_history(user_id, date_completed DESC)`);
      await pool.query(`CREATE INDEX IF NOT EXISTS idx_duels_challenger ON duels(challenger_id)`);
      await pool.query(`CREATE INDEX IF NOT EXISTS idx_duels_opponent ON duels(opponent_id)`);
      // word_pack_items(mot_id) : le sous-select pack_ids de la collection et les
      // gardes NOT EXISTS de syncConceptSiblings joignent sur mot_id (seul pack_id
      // était indexé → scan). mots(lang, lower(chinese)) : la création/plan de pack
      // fait des dizaines de lookups `WHERE lang=$ AND lower(chinese)=lower($)` en
      // seq scan sur une table `mots` qui grossit — index fonctionnel = O(log n).
      await pool.query(`CREATE INDEX IF NOT EXISTS idx_pack_items_mot ON word_pack_items(mot_id)`);
      await pool.query(`CREATE INDEX IF NOT EXISTS idx_mots_lang_lower_chinese ON mots(lang, lower(chinese))`);
      console.log('✅ Index de perf (user_mots/quiz_history/duels/pack_items/mots) vérifiés.');
    } catch (e) {
      console.warn('⚠️ Index de perf non créés (table absente ?) :', e.message);
    }

    // ── Garde-fous P2P — Phase 1 : journal d'audit des modifications du graphe ──
    // La base de mots/concepts est éditable par tous (P2P) → on trace QUI modifie
    // QUOI (avant/après) pour pouvoir enquêter et, plus tard (Phase 2), détecter les
    // éditions en masse, geler et rétablir. Append-only, invisible côté user.
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS edit_log (
          id serial PRIMARY KEY,
          user_id int,
          mot_id int,
          action varchar(24) NOT NULL,     -- 'create' | 'edit_meaning' | 'edit_surface'
          surface text,                    -- surface du mot au moment du log (lisible dans l'alerte)
          before jsonb,
          after jsonb,
          created_at timestamptz DEFAULT now()
        )`);
      // Détection Phase 2 : « N éditions de concepts partagés en M minutes » par user.
      await pool.query(`CREATE INDEX IF NOT EXISTS idx_edit_log_user_time ON edit_log(user_id, created_at DESC)`);
      await pool.query(`CREATE INDEX IF NOT EXISTS idx_edit_log_mot ON edit_log(mot_id, created_at DESC)`);
      // Dernier modificateur d'un lexème (affichage rapide + forensic).
      await pool.query(`ALTER TABLE mots ADD COLUMN IF NOT EXISTS last_edited_by int`);
      await pool.query(`ALTER TABLE mots ADD COLUMN IF NOT EXISTS last_edited_at timestamptz`);
      console.log("✅ Audit P2P (edit_log + mots.last_edited_by/at) vérifié.");
    } catch (e) { console.error('edit_log migration failed:', e.message); }

    // ── Qualité P2P — ranking des résultats de recherche (crawler externe) ──
    // La table réellement alimentée/lue est `lexeme_pair_scores` (scores de paires
    // dirigées, plus bas). L'ancienne `lexeme_sense_scores` (Phase A, par lexème-sens)
    // n'a jamais été alimentée ni lue → supprimée (drop manuel en base + retrait ici).
    try {
      // Fonction de RANKING centralisée (un seul endroit à tuner). Score dans ~[0,1] :
      //   • justesse (confidence IA, prior NEUTRE 0.5 si non jugé) pèse le plus ;
      //   • popularité (possession_count) en log normalisé et SATURÉ (au-delà de
      //     ~POP_SAT possesseurs, plus de bonus) → évite qu'un mot ultra-partagé
      //     écrase tout (garde-fou anti « rich-get-richer »).
      // Priorité au `trust` explicite si le crawler l'a posé, sinon on le dérive.
      // Tout NULL (lexème non encore jugé) → score NEUTRE (0.65*0.5 = 0.325) : il ne
      // remonte pas au-dessus d'un mot jugé bon, ni ne coule sous un mot jugé mauvais.
      await pool.query(`
        CREATE OR REPLACE FUNCTION lexeme_rank(conf double precision, poss integer, trust double precision)
        RETURNS double precision LANGUAGE sql IMMUTABLE AS $lr$
          SELECT COALESCE(
            trust,
            0.65 * COALESCE(conf, 0.5)
            + 0.35 * LEAST(1.0, ln(1 + GREATEST(COALESCE(poss, 0), 0)) / ln(1 + 50))
          )
        $lr$`);
      // Table réellement alimentée par le crawler : scores de PAIRES dirigées
      // (src→tgt) par sens. CREATE IF NOT EXISTS → la jointure de ranking de la
      // recherche ne casse jamais sur une base neuve (prod l'a déjà, ~50k lignes).
      await pool.query(`
        CREATE TABLE IF NOT EXISTS lexeme_pair_scores (
          src_mot_id integer NOT NULL,
          tgt_mot_id integer NOT NULL,
          meaning_id integer NOT NULL,
          src_lang text,
          tgt_lang text,
          src_text text,
          tgt_text text,
          confidence double precision,
          reason text,
          possession_count integer DEFAULT 0,
          trust double precision,
          review_status text,
          judged_at timestamptz DEFAULT now(),
          PRIMARY KEY (src_mot_id, tgt_mot_id, meaning_id)
        )`);
      // La PK couvre le lookup par src_mot_id ; on indexe la direction inverse
      // (tgt_mot_id) car la recherche interroge les DEUX sens de la paire.
      await pool.query(`CREATE INDEX IF NOT EXISTS lexeme_pair_scores_tgt_meaning_idx ON lexeme_pair_scores(tgt_mot_id, meaning_id)`);
      await pool.query(`CREATE INDEX IF NOT EXISTS lexeme_pair_scores_src_meaning_idx ON lexeme_pair_scores(src_mot_id, meaning_id)`);
      console.log("✅ Qualité P2P (lexeme_pair_scores + lexeme_rank) vérifiée.");
    } catch (e) { console.error('lexeme_pair_scores migration failed:', e.message); }

    // Réconciliation des packs officiels HSK (idempotente).
    try {
      const r = await reconcileHskPacks();
      console.log(`✅ JiaStore réconcilié (packs HSK 1→6) :`, r.counts.join(', '));
    } catch (e) { console.error('JiaStore reconcile failed:', e.message); }

    // Réconciliation des packs officiels CEFR (en/fr A1→B2), idempotente.
    try {
      const r = await reconcileCefrPacks();
      console.log(`✅ JiaStore réconcilié (packs CEFR en/fr) :`, r.counts.join(', '));
    } catch (e) { console.error('JiaStore CEFR reconcile failed:', e.message); }

    // [RETIRÉ] Ancien backfill « Pack updates → acheteurs » : son INSERT dans
    // user_mots omettait meaning_id (devenu NOT NULL avec le modèle par-sens),
    // donc il échouait à CHAQUE boot (0 ligne, exception avalée) — legacy mort.
    // La propagation des éditions de pack se fait désormais à l'édition, avec le
    // meaning_id par-sens (cf. routes/mobile.js). Rien à rattraper ici.

  } catch (err) {
    console.error("❌ Erreur lors de l'initialisation :", err);
  }
})();

// Réconciliation des packs officiels HSK (idempotente, appelable à la demande).
//  - retire les anciens packs de démo seedés (préserve les packs de vrais users) ;
//  - garantit/renomme les 7 packs HSK 1→7 (HSK 3.0) et synchronise leur prix ;
//  - RE-SYNCHRONISE leurs mots : ajoute les nouveaux mots du niveau ET retire
//    ceux qui n'en font plus partie (résilient aux changements de la table mots).
//    `hsk::text` pour être agnostique au type (int ou text). Renvoie { counts }.
async function reconcileHskPacks() {
  await pool.query(`DELETE FROM word_packs WHERE is_official = FALSE AND creator_id IS NULL`);
  const HSK_PRICE = { 1: 180, 2: 380, 3: 600, 4: 800, 5: 1000, 6: 1200, 7: 1400 };
  const counts = [];
  for (let lvl = 1; lvl <= 7; lvl++) {
    const cover = `hsk${lvl}`;
    const ex = await pool.query(`SELECT id FROM word_packs WHERE cover_key = $1 AND is_official = TRUE LIMIT 1`, [cover]);
    let packId;
    if (ex.rows.length) packId = ex.rows[0].id;
    else {
      const ins = await pool.query(
        `INSERT INTO word_packs (creator_name, title, description, price, cover_key, is_official)
         VALUES ('JiaStore', $1, $2, $3, $4, TRUE) RETURNING id`,
        [`HSK ${lvl} Pack`, `Essential vocabulary from HSK level ${lvl}.`, HSK_PRICE[lvl], cover]);
      packId = ins.rows[0].id;
    }
    await pool.query(`UPDATE word_packs SET price = $1 WHERE id = $2`, [HSK_PRICE[lvl], packId]);
    // Ajoute les mots du niveau absents du pack…
    await pool.query(
      `INSERT INTO word_pack_items (pack_id, mot_id)
       SELECT $1, id FROM mots WHERE hsk::text = $2 ON CONFLICT DO NOTHING`, [packId, String(lvl)]);
    // …et retire les items qui ne correspondent plus au niveau (reclassés / hors niveau).
    await pool.query(
      `DELETE FROM word_pack_items wpi USING mots m
       WHERE wpi.pack_id = $1 AND wpi.mot_id = m.id AND m.hsk::text IS DISTINCT FROM $2`, [packId, String(lvl)]);
    // …et nettoie les items dont le mot a disparu.
    await pool.query(
      `DELETE FROM word_pack_items wpi WHERE wpi.pack_id = $1
         AND NOT EXISTS (SELECT 1 FROM mots m WHERE m.id = wpi.mot_id)`, [packId]);
    const c = await pool.query(`SELECT COUNT(*)::int AS n FROM word_pack_items WHERE pack_id = $1`, [packId]);
    counts.push(`HSK${lvl}=${c.rows[0].n}`);
  }
  return { counts };
}

// Réconciliation des packs officiels CEFR (idempotente, miroir de reconcileHskPacks).
//  - Un pack CEFR = UN niveau (A1..B2) pour UNE langue de contenu, rattaché à la
//    paire (lang de contenu, langue frère). On calque le modèle HSK (lang=zh,
//    native_lang=en) : ici (fr,en) pour les packs français et (en,fr) pour les
//    packs anglais → montrés aux apprenants en↔fr, dans les deux sens.
//  - Les items sont les mots du niveau AYANT un frère de concept dans l'autre
//    langue de la paire (sinon le filtre de réachabilité du store masquerait tout
//    le pack). Re-synchro ajout+retrait à chaque boot, résilient aux retags.
async function reconcileCefrPacks() {
  const LEVELS = ['A1', 'A2', 'B1', 'B2'];
  const PRICE = { A1: 180, A2: 380, B1: 600, B2: 800 };
  // [langue de contenu, langue frère/native, préfixe cover]
  const PACKS = [['fr', 'en', 'fr'], ['en', 'fr', 'en']];
  const LABEL = { fr: 'French', en: 'English' };
  const counts = [];
  for (const [lang, sib, pref] of PACKS) {
    for (const lvl of LEVELS) {
      const cover = `${pref}_${lvl.toLowerCase()}`; // ex. fr_a1, en_b2
      const ex = await pool.query(`SELECT id FROM word_packs WHERE cover_key = $1 AND is_official = TRUE LIMIT 1`, [cover]);
      let packId;
      if (ex.rows.length) packId = ex.rows[0].id;
      else {
        const ins = await pool.query(
          `INSERT INTO word_packs (creator_name, title, description, price, cover_key, is_official, published, lang, native_lang)
           VALUES ('JiaStore', $1, $2, $3, $4, TRUE, TRUE, $5, $6) RETURNING id`,
          [`${LABEL[lang]} ${lvl} Pack`, `Essential ${LABEL[lang]} vocabulary at CEFR level ${lvl}.`, PRICE[lvl], cover, lang, sib]);
        packId = ins.rows[0].id;
      }
      await pool.query(`UPDATE word_packs SET price = $1, lang = $2, native_lang = $3, published = TRUE WHERE id = $4`,
        [PRICE[lvl], lang, sib, packId]);
      // Ajoute les mots du niveau (langue de contenu) ayant un frère dans l'autre langue.
      await pool.query(
        `INSERT INTO word_pack_items (pack_id, mot_id)
         SELECT $1, m.id FROM mots m
         WHERE m.lang = $2 AND m.hsk = $3
           AND EXISTS (SELECT 1 FROM lexeme_senses a
                       JOIN lexeme_senses b ON b.meaning_id = a.meaning_id
                       JOIN mots s ON s.id = b.mot_id
                       WHERE a.mot_id = m.id AND s.lang = $4)
         ON CONFLICT DO NOTHING`, [packId, lang, lvl, sib]);
      // Retire les items qui ne correspondent plus (reclassés / langue changée).
      await pool.query(
        `DELETE FROM word_pack_items wpi USING mots m
         WHERE wpi.pack_id = $1 AND wpi.mot_id = m.id
           AND (m.lang IS DISTINCT FROM $2 OR m.hsk IS DISTINCT FROM $3)`, [packId, lang, lvl]);
      // Nettoie les items dont le mot a disparu.
      await pool.query(
        `DELETE FROM word_pack_items wpi WHERE wpi.pack_id = $1
           AND NOT EXISTS (SELECT 1 FROM mots m WHERE m.id = wpi.mot_id)`, [packId]);
      const c = await pool.query(`SELECT COUNT(*)::int AS n FROM word_pack_items WHERE pack_id = $1`, [packId]);
      counts.push(`${cover}=${c.rows[0].n}`);
    }
  }
  return { counts };
}

module.exports = { pool, reconcileHskPacks, reconcileCefrPacks };
