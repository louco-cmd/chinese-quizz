const { pool } = require('../config/database');

// === MIDDLEWARE D'AUTHENTIFICATION ===
function ensureAuth(req, res, next) {
  console.log('🔐 ensureAuth →', req.method, req.url);

  // 1️⃣ Cas Passport normal
  if (req.isAuthenticated && req.isAuthenticated()) {
    console.log('✅ Auth OK (Passport)');
    return next();
  }

  // 2️⃣ Cas bypass via req.user (dev/login-as l'a mis lui-même)
  if (req.user) {
    console.log('✅ Auth OK (req.user présent)');
    return next();
  }

  // 3️⃣ Cas session.user défini
  if (req.session?.user) {
    console.log('⚠️ Auth OK via req.session.user (compat)');
    req.user = req.session.user;
    return next();
  }

  // 4️⃣ Cas session.passport.user (Passport stocké en session)
  if (req.session?.passport?.user) {
    console.log('⚠️ Auth OK via session.passport.user');
    // Si Passport n'a pas rechargé req.user, on le pose à minima
    req.user = { id: req.session.passport.user };
    return next();
  }

  // ❌ Rien trouvé → non authentifié
  console.log('❌ Auth échouée → redirection / ou 401 API');

  // Si API
  if (req.url.startsWith('/api/')) {
    return res.status(401).json({
      error: 'Non authentifié',
      redirect: '/'
    });
  }

  // Sauvegarder l'URL cible pour y revenir après login
  if (req.session && req.originalUrl && req.originalUrl !== '/') {
    req.session.returnTo = req.originalUrl;
    console.log(`💾 returnTo sauvegardé: ${req.originalUrl}`);
  }

  // Si page
  return res.redirect('/');
}

function ensureAdmin(req, res, next) {
  if (req.user?.is_admin) return next();
  return res.status(403).json({
    error: 'forbidden',
    message: 'Only administrators can modify word translations.'
  });
}

// Garde "espace professeur" : laisse passer les profs (et les admins).
// API → 403 JSON ; pages → redirection vers le dashboard élève.
function ensureTeacher(req, res, next) {
  if (req.user && (req.user.role === 'teacher' || req.user.is_admin)) return next();
  if (req.path.startsWith('/api')) {
    return res.status(403).json({ error: 'forbidden', message: 'Espace réservé aux professeurs.' });
  }
  return res.redirect('/dashboard');
}

function isValidEmail(email) {
  if (!email || typeof email !== 'string') return false;
  
  // Regex email simple mais efficace
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) return false;
  
  // Rejeter les emails jetables courants
  const disposableDomains = [
    'tempmail.com', 'mailinator.com', 'guerrillamail.com',
    '10minutemail.com', 'throwawaymail.com', 'yopmail.com',
    'fakeinbox.com', 'temp-mail.org'
  ];
  
  const domain = email.split('@')[1].toLowerCase();
  return !disposableDomains.some(d => domain.includes(d));
}

// === MIDDLEWARE DE SESSIONS ===

// Résilience Cloud - Middleware pour gérer les sessions
const resilience = (req, res, next) => {
  console.log('🌐 Session Check:', {
    id: req.sessionID ? req.sessionID.substring(0, 8) : 'none',
    hasSession: !!req.session,
    hasUser: !!req.user,
    cookies: req.headers.cookie ? 'present' : 'missing'
  });

  const originalEnd = res.end;
  res.end = function(...args) {
    if (req.session && typeof req.session.save === 'function') {
      req.session.save((err) => {
        if (err) {
          console.error('❌ Session save error:', err);
        }
        originalEnd.apply(this, args);
      });
    } else {
      originalEnd.apply(this, args);
    }
  };
  
  next();
};

// Réparateur de sessions
const repair = (req, res, next) => {
  if (req.session && !req.session.initialized) {
    req.session.initialized = true;
    req.session.createdAt = new Date().toISOString();
  }
  
  if (req.session && req.session.passport && !req.user) {
    console.log('🔄 Tentative de réparation session...');
  }
  
  next();
};

// Vérificateur de session
const checker = (req, res, next) => {
  console.log('🔍 Session State:', {
    id: req.sessionID?.substring(0, 8),
    exists: !!req.session,
    user: req.user?.id || 'none',
    cookies: req.headers.cookie ? req.headers.cookie.length + ' chars' : 'none',
    url: req.url
  });
  next();
};

// Sécurité des sessions
const security = (req, res, next) => {
  if (req.session) {
    if (!req.session.lastActivity) {
      req.session.lastActivity = Date.now();
    }
    
    const inactiveTime = Date.now() - req.session.lastActivity;
    const maxInactiveTime = 24 * 60 * 60 * 1000;
    
    if (inactiveTime > maxInactiveTime && req.isAuthenticated()) {
      console.log('🔐 Session expirée par inactivité');
      return req.logout((err) => {
        if (err) console.error('Erreur déconnexion:', err);
        res.redirect('/index?error=session_expired');
      });
    }
    
    if (req.isAuthenticated()) {
      req.session.lastActivity = Date.now();
    }
  }
  next();
};

// Réauthentification automatique
const reauth = async (req, res, next) => {
  if (req.isAuthenticated() && !req.user) {
    try {
      const userRes = await pool.query(
        'SELECT id, email, name FROM users WHERE id = $1',
        [req.session.passport.user]
      );
      
      if (userRes.rows.length > 0) {
        req.user = userRes.rows[0];
        console.log('🔄 Utilisateur récupéré depuis la base');
      } else {
        console.log('❌ Utilisateur non trouvé en base, déconnexion');
        req.logout();
        return res.redirect('/index?error=user_not_found');
      }
    } catch (error) {
      console.error('Erreur récupération utilisateur:', error);
    }
  }
  next();
};

// === MIDDLEWARE DE LOGGING ===
const requestLogger = (req, res, next) => {
  console.log(`📨 ${req.method} ${req.url} - ${new Date().toISOString()}`);
  next();
};

// === MIDDLEWARE DE GESTION D'ERREURS ===
const errorHandler = (err, req, res, next) => {
  console.error('❌ Erreur:', err.message);
  console.error('Stack:', err.stack);
  
  res.status(500).json({
    success: false,
    message: 'Erreur serveur',
    ...(process.env.NODE_ENV === 'development' && { error: err.message })
  });
};


// ==================== FONCTIONS UTILITAIRES ====================
async function generateDuelQuiz(transaction, user1Id, user2Id, duelType, quizType, wordCount) {
  try {
    console.log('🎲 Génération quiz duel:', { duelType, quizType, wordCount });
    
    let wordIds = [];

    if (duelType === 'classic') {
      // Répartition équilibrée : floor(wordCount/2) pour user1, reste pour user2
      const count1 = Math.floor(wordCount / 2);
      const count2 = wordCount - count1;

      // On tire large : un mot possédé par les deux joueurs ne doit compter qu'une
      // fois, et être remplacé (sinon le duel avait moins de mots que prévu).
      const user1Words = await getRandomUserWords(transaction, user1Id, wordCount);
      const user2Words = await getRandomUserWords(transaction, user2Id, wordCount);
      
      if (user1Words.length < count1 || user2Words.length < count2) {
        console.warn(`⚠️ Pas assez de mots pour un duel classique: besoin ${count1}/${count2}, dispo ${user1Words.length}/${user2Words.length}`);
        return null;
      }
      
      const own1 = user1Words.slice(0, count1);
      const own2 = user2Words.filter((id) => !own1.includes(id)).slice(0, count2);
      // Petites collections très proches : on complète avec ce qu'il reste.
      wordIds = [...new Set([...own1, ...own2, ...user2Words, ...user1Words])].slice(0, wordCount);
      
    } else if (duelType === 'match_aa') {
      // wordCount mots communs aux deux joueurs
      wordIds = await getCommonWords(transaction, user1Id, user2Id, wordCount);
      
      if (wordIds.length < wordCount) {
        console.warn(`⚠️ Pas assez de mots communs pour un match AA: besoin ${wordCount}, dispo ${wordIds.length}`);
        return null;
      }
    } else {
      // Autres types de duel (non gérés)
      return null;
    }

    // Mélanger les mots pour éviter un ordre prévisible
    wordIds = shuffleArray(wordIds);

    // Récupérer les informations complètes des mots. La traduction (`english`)
    // est dérivée du concept via mot_tr() dans la langue native de l'initiateur
    // (drop-safe : plus de dépendance à la colonne mots.english).
    const wordsResult = await transaction.query(`
      SELECT id, chinese, pinyin,
             mot_tr(id, (SELECT COALESCE(native_lang, 'en') FROM users WHERE id = $2)) AS english,
             hsk
      FROM mots
      WHERE id = ANY($1)
    `, [wordIds, user1Id]);

    const quizData = {
      words: wordsResult.rows,
      total_questions: wordsResult.rows.length,
      duel_type: duelType,
      quiz_type: quizType,
      generated_at: new Date().toISOString()
    };

    console.log(`✅ Quiz généré: ${wordCount} mots`);
    return quizData;

  } catch (err) {
    console.error('❌ Erreur génération quiz:', err);
    return null;
  }
}

async function getRandomUserWords(transaction, userId, count) {
  // Cours multilingue : ne tire que des mots de la langue apprise par le joueur.
  // On exige aussi une traduction anglaise non vide : c'est le fallback universel
  // affiché quand la langue native de l'adversaire n'a pas de traduction. Sans
  // fallback, la question serait vide → on ne poole jamais un tel mot.
  const result = await transaction.query(`
    SELECT um.mot_id
    FROM user_mots um JOIN mots m ON m.id = um.mot_id
    WHERE um.user_id = $1
      AND m.lang = (SELECT COALESCE(learning_lang, 'zh') FROM users WHERE id = $1)
      AND COALESCE(btrim(mot_tr(m.id, 'en')), '') <> ''
    GROUP BY um.mot_id -- un mot possédé sous deux sens ne sort qu'une fois
    ORDER BY RANDOM()
    LIMIT $2
  `, [userId, count]);
  return result.rows.map(row => row.mot_id);
}

async function getCommonWords(transaction, user1Id, user2Id, count) {
  // Mots communs DANS la langue apprise par l'initiateur (cours multilingue).
  // Même garde que getRandomUserWords : exiger une traduction anglaise (fallback
  // universel) pour ne jamais pooler un mot qui afficherait une question vide.
  const result = await transaction.query(`
    SELECT um1.mot_id
    FROM user_mots um1
    JOIN user_mots um2 ON um1.mot_id = um2.mot_id
    JOIN mots m ON m.id = um1.mot_id
    WHERE um1.user_id = $1 AND um2.user_id = $2
      AND m.lang = (SELECT COALESCE(learning_lang, 'zh') FROM users WHERE id = $1)
      AND COALESCE(btrim(mot_tr(m.id, 'en')), '') <> ''
    GROUP BY um1.mot_id
    ORDER BY RANDOM()
    LIMIT $3
  `, [user1Id, user2Id, count]);
  return result.rows.map(row => row.mot_id);
}

function shuffleArray(array) {
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

async function updateWordScore(userId, motId, isCorrect, quizType = 'pinyin') {
  try {
    console.log(`🎯 updateWordScore - User:${userId}, Mot:${motId}, Correct:${isCorrect}, Type:${quizType}`);

    // Déterminer la colonne à mettre à jour : pinyin='score', caractères=
    // 'score_character', lecture (caractères→pinyin)='score_reading'.
    const scoreColumn = quizType === 'character' ? 'score_character'
      : quizType === 'reading' ? 'score_reading'
      : 'score';

    // Vérifier si le mot existe dans user_mots
    const existing = await pool.query(
      'SELECT * FROM user_mots WHERE user_id = $1 AND mot_id = $2',
      [userId, motId]
    );

    if (existing.rows.length === 0) {
      // Nouveau mot - initialiser les deux scores à 0
      console.log(`➕ Nouveau mot ${motId} - Initialisation`);

      await pool.query(
        `INSERT INTO user_mots (user_id, mot_id, score, score_character, score_reading, nb_quiz, nb_correct)
         VALUES ($1, $2, 0, 0, 0, 0, 0)`,
        [userId, motId]
      );

      // Puis faire comme une mise à jour normale (le mot existe maintenant)
      // On rappelle la fonction ou on fait directement la mise à jour
      // Solution simple : on laisse la suite se dérouler en récupérant la ligne nouvellement créée
      return updateWordScore(userId, motId, isCorrect, quizType);
    }

    // Mise à jour du score existant
    const current = existing.rows[0];
    const newNbQuiz = (current.nb_quiz || 0) + 1;
    const newNbCorrect = (current.nb_correct || 0) + (isCorrect ? 1 : 0);

    // Récupérer le score actuel pour la colonne concernée
    const currentScore = current[scoreColumn] || 0;

    // Calcul du nouveau score (+20 juste / -15 faux). Courbe volontairement plus
    // clémente : récompense ≥ pénalité → la progression se sent, ~4 bonnes réponses
    // pour atteindre la maîtrise (seuil 85), une erreur recule d'à peine 3/4 de rep.
    let newScore;
    if (isCorrect) {
      newScore = Math.min(100, currentScore + 20);
    } else {
      newScore = Math.max(0, currentScore - 15);
    }

    console.log(`✏️ Mise à jour ${scoreColumn} mot ${motId}: ${currentScore} -> ${newScore} (${isCorrect ? '+20' : '-15'})`);

    // Mettre à jour uniquement la colonne concernée, et nb_quiz/nb_correct
    await pool.query(
      `UPDATE user_mots SET ${scoreColumn} = $1, nb_quiz = $2, nb_correct = $3 
       WHERE user_id = $4 AND mot_id = $5`,
      [newScore, newNbQuiz, newNbCorrect, userId, motId]
    );

    console.log(`✅ Score mis à jour pour mot ${motId}`);
  } catch (error) {
    console.error('❌ Erreur updateWordScore:', error);
  }
}

async function addTransaction(client, userId, amount, type, description = "") {
  try {
    // Vérifier existence et verrouiller la ligne pour éviter concurrence
    const { rows } = await client.query(
      "SELECT balance FROM users WHERE id = $1 FOR UPDATE",
      [userId]
    );

    if (rows.length === 0) {
      return { success: false, message: "Utilisateur introuvable" };
    }

    const balance = rows[0].balance;

    if (amount < 0 && balance + amount < 0) {
      return { success: false, message: "Solde insuffisant" };
    }

    // Mettre à jour le solde
    await client.query(
      "UPDATE users SET balance = balance + $1 WHERE id = $2",
      [amount, userId]
    );

    // Insérer la transaction
    const result = await client.query(
      "INSERT INTO transactions (user_id, amount, type, description) VALUES ($1, $2, $3, $4) RETURNING *",
      [userId, amount, type, description]
    );

    return { 
      success: true, 
      transaction: result.rows[0],
      message: "Transaction effectuée avec succès"
    };

  } catch (error) {
    return { success: false, message: error.message };
  }
}

// === FONCTIONS D'AIDE POUR LE CHOIX DES MOT QUIZ ===

// FONCTION POUR UTILISATEUR AVANCÉ
function selectForAdvancedUser(words, count) {
  const masteredWords = words.filter(w => w.score >= 90);
  const otherWords = words.filter(w => w.score < 90);
  
  // 30% de mots maîtrisés (ceux avec le moins de nb_quiz)
  const reviewCount = Math.min(Math.ceil(count * 0.3), masteredWords.length);
  
  const reviewWords = masteredWords
    .sort((a, b) => (a.nb_quiz || 0) - (b.nb_quiz || 0))
    .slice(0, reviewCount);
  
  // 70% d'autres mots (aléatoire)
  const remainingCount = count - reviewWords.length;
  let otherSelected = [];
  
  if (otherWords.length > 0 && remainingCount > 0) {
    const shuffled = shuffleArray([...otherWords]);
    otherSelected = shuffled.slice(0, remainingCount);
  } else if (remainingCount > 0) {
    // Si pas d'autres mots, prendre plus de mots maîtrisés
    const extraMastered = masteredWords
      .filter(w => !reviewWords.includes(w))
      .slice(0, remainingCount);
    reviewWords.push(...extraMastered);
  }
  
  return [...reviewWords, ...otherSelected];
}

// FONCTION NORMALE (priorité aux mots faibles)
function selectWordsNormal(words, count) {
  // Trie par score (faible d'abord) puis par nb_quiz (moins testé d'abord)
  const sortedWords = words.sort((a, b) => {
    // Priorité aux scores bas
    if (a.score !== b.score) {
      return a.score - b.score;
    }
    // En cas d'égalité, priorité aux moins testés
    return (a.nb_quiz || 0) - (b.nb_quiz || 0);
  });
  
  return sortedWords.slice(0, Math.min(count, words.length));
}


// === EXPORT DE TOUS LES MIDDLEWARES ===
module.exports = {
  // Authentification
  ensureAuth,
  ensureAdmin,
  ensureTeacher,
  isValidEmail,

  // Sessions
  resilience,
  repair, 
  checker,
  security,
  reauth,
  
  // Logging
  requestLogger,
  
  // Erreurs
  errorHandler,

  // Utilitaire
  generateDuelQuiz,
  getRandomUserWords,
  getCommonWords,
  shuffleArray,
  updateWordScore,
  addTransaction,

  // Aide choix mots
  selectWordsNormal,
  selectForAdvancedUser,
};