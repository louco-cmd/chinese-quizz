import { useState, useEffect } from 'react';
import { View, Text, Image, Pressable, ActivityIndicator, Modal, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Popup from '../ui/Popup';
import { getMarketPack, buyMarketPack, notifyNeedCoins, forgetPack, notifyUpgrade, promotePack } from '../api';
import { useT } from '../i18n';
import { COLORS } from '../theme';
import CatLoader from './CatLoader';
import Feet from './Feet';
import PackOpening from './PackOpening';
import { CountUp } from './quizJuice';
import { Button } from '../ui';
import { speak } from '../tts';
import { ttsFor } from '../langs';
import { fxTap, fxImpact } from '../onboardingFx';

// Tarif de promotion (miroir du backend) : 15 ₵/h, dégressif selon la durée.
const PROMOTE_PER_HOUR = 10;
const promoteDiscount = (h) => (h >= 72 ? 0.30 : h >= 24 ? 0.20 : h >= 6 ? 0.10 : 0);
const promoteCost = (h) => Math.max(1, Math.round(PROMOTE_PER_HOUR * h * (1 - promoteDiscount(h))));
// Durées proposées (heures) + libellé court.
const PROMOTE_DURATIONS = [
  { h: 1, label: '1h' }, { h: 6, label: '6h' }, { h: 12, label: '12h' },
  { h: 24, label: '1d' }, { h: 72, label: '3d' }, { h: 168, label: '7d' },
];

// Illustration fictive : fond bleu pâle + idéogramme du niveau HSK, ou le code
// de niveau CEFR (A1..C2) pour les packs en_/fr_, sinon le glyph générique 汉.
const HSK_GLYPH = { hsk1: '一', hsk2: '二', hsk3: '三', hsk4: '四', hsk5: '五', hsk6: '六', hsk7: '七' };
const CEFR_COVER_RE = /^[a-z]{2}_([abc][12])$/; // ex. en_a1, fr_b2
export const glyphOf = (k) => {
  if (HSK_GLYPH[k]) return HSK_GLYPH[k];
  const m = CEFR_COVER_RE.exec(k || '');
  if (m) return m[1].toUpperCase();
  return '汉';
};
export const COVER_BG = '#e8f0ff';
export const COVER_FG = '#5b8def';

// Palettes prédéfinies pour la personnalisation du header.
// Chaque entrée : { bg, fg } — la couleur de l'icône dérive du fond.
export const COVER_PALETTES = [
  { bg: '#e8f0ff', fg: '#5b8def' }, // bleu (défaut)
  { bg: '#fce8ff', fg: '#a855f7' }, // violet
  { bg: '#ffeaea', fg: '#ef4444' }, // rouge
  { bg: '#fff3e0', fg: '#f97316' }, // orange
  { bg: '#e8fff0', fg: '#22c55e' }, // vert
  { bg: '#e8fffe', fg: '#06b6d4' }, // cyan
  { bg: '#fef9c3', fg: '#ca8a04' }, // jaune
  { bg: '#f1f5f9', fg: '#64748b' }, // gris
];
export const DEFAULT_PALETTE = COVER_PALETTES[0];
// Résout la palette d'un pack : utilise cover_color si fourni, sinon la palette par défaut.
export function packPalette(pack) {
  if (pack?.cover_color) {
    const p = COVER_PALETTES.find((c) => c.bg === pack.cover_color);
    return p || DEFAULT_PALETTE;
  }
  return DEFAULT_PALETTE;
}

// Icônes disponibles pour la cover d'un pack (Ionicons).
export const COVER_ICONS = [
  'book-outline', 'school-outline', 'globe-outline', 'language-outline',
  'chatbubble-outline', 'mic-outline', 'headset-outline', 'pencil-outline',
  'star-outline', 'heart-outline', 'rocket-outline', 'flash-outline',
  'leaf-outline', 'pizza-outline', 'cafe-outline', 'restaurant-outline',
  'airplane-outline', 'car-outline', 'business-outline', 'home-outline',
  'people-outline', 'person-outline', 'briefcase-outline', 'medical-outline',
  'musical-notes-outline', 'color-palette-outline', 'basketball-outline', 'football-outline',
  'paw-outline', 'flower-outline', 'sunny-outline', 'moon-outline',
];
// Glyph de la cover : logo partenaire OU icône custom (Ionicons) OU glyph HSK OU '汉'.
export function packGlyph(pack) {
  if (pack?.logo_url) return { type: 'logo', uri: pack.logo_url };
  if (pack?.cover_icon && COVER_ICONS.includes(pack.cover_icon)) return { type: 'icon', name: pack.cover_icon };
  const hskGlyph = glyphOf(pack?.cover_key);
  return { type: 'text', char: hskGlyph };
}

// Packs réservés au premium (niveaux HSK avancés) — miroir de PREMIUM_PACK_COVERS
// côté serveur (routes/mobile.js). Repérés par cover_key.
export const PREMIUM_PACK_COVERS = ['hsk4', 'hsk5', 'hsk6', 'hsk7'];
export const isPremiumPack = (pack) => PREMIUM_PACK_COVERS.includes(pack?.cover_key);

// Jauge « part déjà possédée », posée en bas à droite de la cover bleue :
// barre remplie à X% + libellé. Rendue seulement si on possède déjà des mots.
export function OwnedProgress({ owned, total }) {
  const { t } = useT();
  if (!total) return null; // visible même à 0 % (indicateur de progression, partout)
  const pct = Math.min(100, Math.round(((owned || 0) / total) * 100));
  return (
    <View style={{ position: 'absolute', right: 8, bottom: 8, alignItems: 'flex-end' }}>
      <Text style={{ fontSize: 10, fontWeight: '800', color: COVER_FG, marginBottom: 3 }}>{pct}% {t('st_owned_gauge')}</Text>
      <View style={{ width: 66, height: 5, borderRadius: 999, backgroundColor: 'rgba(91,141,239,0.28)', overflow: 'hidden' }}>
        <View style={{ width: `${pct}%`, height: '100%', backgroundColor: COVER_FG, borderRadius: 999 }} />
      </View>
    </View>
  );
}

// Ligne d'un mot : deux colonnes justifiées — chinois + pinyin ensemble à
// gauche, anglais aligné à droite.
// La police suit la LANGUE du texte, pas la colonne : le chinois (hanzi) est
// toujours gros/gras (dense, lisible ainsi), l'occidental toujours plus léger —
// sinon un mot anglais en gras à gauche alourdit la popup.
const CJK_RE = /[㐀-鿿豈-﫿]/;
const scriptStyle = (s) => (CJK_RE.test(s || '')
  ? { fontSize: 18, fontWeight: '700', lineHeight: 24 }
  : { fontSize: 14.5, fontWeight: '500', lineHeight: 20 });

export function WordRow({ w, last, onPress }) {
  // Verrouillé : on montre le mot proposé (gauche) mais la traduction est masquée
  // (floutée sur web) — teaser avant achat.
  const locked = !!w.locked || (w.english == null);
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 11, borderBottomWidth: last ? 0 : 1, borderColor: '#eceef1' }}>
      {onPress ? <Ionicons name="volume-medium" size={17} color={COLORS.jiayou} /> : null}
      <View style={{ flex: 1 }}>
        <Text style={{ color: '#1a1a2e', ...scriptStyle(w.chinese) }}>{w.chinese}</Text>
        {w.pinyin ? <Text style={{ fontSize: 11.5, color: COLORS.muted, marginTop: 1 }}>{w.pinyin}</Text> : null}
      </View>
      {locked ? (
        // Traduction masquée : « ••• » (unifié avec « Your difficulties »).
        <Text style={{ flex: 1, textAlign: 'right', fontSize: 16, color: '#c4c9d2', letterSpacing: 1 }}>•••</Text>
      ) : (
        <Text style={{ flex: 1, textAlign: 'right', color: '#1a1a2e', ...scriptStyle(w.english) }} numberOfLines={2}>{w.english}</Text>
      )}
    </Pressable>
  );
}

// Popup de détail d'un pack — modèle unique (store + packs achetés) : cover,
// titre, créateur + stats, description, liste de mots (complète si possédé,
// aperçu de 3 sinon), et action (acheter / démarrer un quiz).
//   pack        : résumé du pack sélectionné (id, title, cover_key, price…) ou null → masqué
//   balance     : solde de l'utilisateur (pour le bouton d'achat)
//   onStartQuiz : (pack) => void — affiche "Start a quiz" si possédé
//   onBought    : (packId, { newBalance, wordsAdded }) => void — après achat
export default function PackDetailPopup({ pack, balance, isPremium = false, onClose, onStartQuiz, onBought, onEditPack, onUpgrade, onForgotten, onPromoted }) {
  const { t } = useT();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [opening, setOpening] = useState(null); // achat réussi : { pack, words, added, live }
  const [detail, setDetail] = useState(null); // { pack, words?, preview? }
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [buying, setBuying] = useState(false);
  const [msg, setMsg] = useState('');
  const [confirmForget, setConfirmForget] = useState(false); // « Forget this pack » (premium)
  const [forgetting, setForgetting] = useState(false);
  const [promoteOpen, setPromoteOpen] = useState(false); // panneau « booster ce pack »
  const [promoteHours, setPromoteHours] = useState(24);
  const [packDiscount, setPackDiscount] = useState(0); // remise sur le prix (%)
  const [promoting, setPromoting] = useState(false);

  useEffect(() => {
    if (!pack) return;
    let alive = true;
    setLoading(true); setDetail(null); setError(''); setMsg(''); setConfirmForget(false); setForgetting(false);
    setPromoteOpen(false); setPromoteHours(24); setPackDiscount(0); setPromoting(false);
    getMarketPack(pack.id)
      .then((d) => { if (alive) setDetail(d); })
      .catch((e) => { if (alive) setError(e.message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [pack?.id]); // pas `pack` : l'achat met à jour le résumé, ce n'est pas un nouveau pack

  const p = detail?.pack || pack || {};
  const words = detail?.words;
  const preview = detail?.preview;
  // Possédé = possession RÉELLE dans le parcours courant (achat, ou son propre pack
  // dont on a les mots dans la langue apprise). N'inclut PLUS « je suis le créateur »
  // tout court : sur un parcours miroir, un créateur ne possède pas encore les mots.
  const owned = !!p.owned;
  const isMine = !!p.isMine;
  // Prix effectif (remisé si une promo est active) — celui réellement débité.
  const effPrice = p.effective_price != null ? p.effective_price : p.price;
  const onSale = !!p.boosted && (p.discount_pct || 0) > 0 && effPrice < p.price;
  // Créateur récupérant SON pack qu'il ne possède pas encore (parcours miroir) →
  // acquisition GRATUITE (le back ne facture pas le créateur).
  const acquireFree = isMine && !owned;
  // Pack premium verrouillé pour un utilisateur gratuit → on propose l'upgrade
  // (jamais au créateur de son propre pack).
  const premiumLocked = isPremiumPack(p) && !isPremium && !owned && !isMine && onUpgrade;
  const hasWords = (p.word_count || 0) > 0;
  // Solde inconnu (profil pas encore chargé) → optimiste : on tente l'achat, le
  // backend tranchera (402 → handler global). Solde connu & insuffisant → on
  // ouvrira la popup « gagner des pièces ». Gratuit pour le créateur.
  const affordable = acquireFree || balance == null || balance >= effPrice;
  // Bouton cliquable même sans fonds → on ferme la popup pack et on ouvre la
  // popup « comment gagner des pièces » (même commit = swap propre, pas de
  // stacking de modals sur iOS). Sinon le bouton grisé n'apprend rien à l'user.
  const canBuy = !owned && hasWords;
  const buyPress = affordable
    ? buy
    : () => { onClose?.(); notifyNeedCoins({ cost: effPrice, balance }); };

  async function buy() {
    setBuying(true); setError('');
    try {
      const d = await buyMarketPack(pack.id);
      let fresh = null;
      try { fresh = await getMarketPack(pack.id); setDetail(fresh); } catch { /* noop */ }
      onBought?.(pack.id, d);
      const list = (fresh?.words || []).filter((w) => w.chinese);
      if (!list.length) { setMsg(t('st_added').replace('{n}', d.wordsAdded)); return; }
      // Le pack s'ouvre en grand. iOS n'affiche pas deux modals à la fois : on laisse la
      // popup se fermer avant de monter l'ouverture.
      setOpening({ pack: fresh.pack, added: d.wordsAdded, total: list.length, words: list.slice(0, 8).map((w) => ({ ...w, chinese: w.chinese.split('/')[0].trim() })) });
      setTimeout(() => setOpening((o) => (o ? { ...o, live: true } : o)), 380);
    } catch (e) { setError(e.message); } finally { setBuying(false); }
  }

  // « Forget this pack » (premium) : retire de la collection tous les mots du pack.
  // Non premium → paywall (swap propre : on ferme la popup puis on ouvre le paywall).
  function onForgetPress() {
    if (!isPremium) { onClose?.(); notifyUpgrade('bulk_delete'); return; }
    setConfirmForget(true);
  }
  async function doForget() {
    setForgetting(true); setError('');
    try {
      const d = await forgetPack(pack.id);
      onForgotten?.(pack.id, d?.deleted || 0);
      setForgetting(false);
      onClose?.();
    } catch (e) {
      setError(e.message || 'Could not remove the words.');
      setForgetting(false);
    }
  }

  async function doPromote() {
    setPromoting(true); setError('');
    try {
      const d = await promotePack(pack.id, promoteHours, packDiscount);
      onPromoted?.(pack.id, d);
      try { setDetail(await getMarketPack(pack.id)); } catch { /* noop */ }
      setPromoteOpen(false);
      // Programmée (file d'attente) → on annonce la date de départ ; sinon active.
      setMsg(d.scheduled && d.boosted_from
        ? t('st_boost_queued').replace('{date}', new Date(d.boosted_from).toLocaleString())
        : t('st_boost_done'));
    } catch (e) {
      // Solde insuffisant → popup « gagner des pièces » (swap propre).
      if (e?.status === 402 || e?.data?.insufficient) { onClose?.(); notifyNeedCoins({ cost: e?.data?.cost, balance: e?.data?.balance }); return; }
      setError(e.message || 'Could not promote the pack.');
    } finally {
      setPromoting(false);
    }
  }

  // Bouton « booster » (créateur uniquement). Libellé selon boost en cours.
  const promoteBtn = (
    <Pressable
      onPress={() => { setError(''); setMsg(''); setPackDiscount(p.boosted ? (p.discount_pct || 0) : 0); setPromoteOpen(true); }}
      style={{ borderWidth: 1.5, borderColor: '#f5b301', borderRadius: 999, paddingVertical: 13, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 8 }}
    >
      <Ionicons name="megaphone-outline" size={16} color="#f5b301" />
      <Text style={{ color: '#b3820a', fontWeight: '700', fontSize: 15 }}>{p.boosted ? t('st_boost_extend') : t('st_boost_pack')}</Text>
    </Pressable>
  );

  // Écoute d'un mot de l'aperçu. Le texte affiché est dans la langue apprise.
  const say = (w) => {
    fxTap();
    speak(w.chinese.split('/')[0], ttsFor(CJK_RE.test(w.chinese) ? 'zh' : p.lang === 'zh' ? p.native_lang : p.lang), { rate: 0.9 })?.catch?.(() => {});
  };

  const bodyLoading = loading && !detail;
  // Feedback + actions = FOOTER collé en bas du Popup (bouton d'achat toujours
  // visible, ne scrolle pas avec la liste de mots).
  const footerNode = bodyLoading ? null : (
    <View style={{ paddingTop: 12 }}>
      {msg ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#e8f5e9', borderRadius: 12, padding: 12, marginBottom: 10 }}>
          <Ionicons name="checkmark-circle" size={20} color={COLORS.success} />
          <Text style={{ flex: 1, fontSize: 13.5, color: '#1b5e20', fontWeight: '600' }}>{msg}</Text>
        </View>
      ) : null}
      {error ? <Text style={{ color: COLORS.danger, fontSize: 13, fontWeight: '600', marginBottom: 10 }}>{error}</Text> : null}
      {promoteOpen ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable onPress={() => setPromoteOpen(false)} disabled={promoting}
            style={{ flex: 1, paddingVertical: 13, borderRadius: 999, borderWidth: 2, borderColor: COLORS.line, alignItems: 'center' }}>
            <Text style={{ color: '#444', fontWeight: '700' }}>{t('co_cancel')}</Text>
          </Pressable>
          <Pressable onPress={doPromote} disabled={promoting}
            style={{ flex: 1.5, paddingVertical: 13, borderRadius: 999, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 8, backgroundColor: COLORS.jiayou }}>
            {promoting ? <ActivityIndicator color="#fff" size="small" /> : (
              <>
                <Ionicons name="megaphone" size={15} color="#fff" />
                <Text style={{ color: '#fff', fontWeight: '800' }}>{t('st_boost_cta').replace('{price}', promoteCost(promoteHours))} <Feet size={13} color="#fff" /></Text>
              </>
            )}
          </Pressable>
        </View>
      ) : confirmForget ? (
        <View>
          <Text style={{ fontSize: 14, color: '#1a1a2e', lineHeight: 20, marginBottom: 14, textAlign: 'center' }}>
            {t('st_forget_confirm')}
          </Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Pressable onPress={() => setConfirmForget(false)} disabled={forgetting}
              style={{ flex: 1, paddingVertical: 13, borderRadius: 999, borderWidth: 2, borderColor: COLORS.line, alignItems: 'center' }}>
              <Text style={{ color: '#444', fontWeight: '700' }}>{t('co_cancel')}</Text>
            </Pressable>
            <Pressable onPress={doForget} disabled={forgetting}
              style={{ flex: 1.3, paddingVertical: 13, borderRadius: 999, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 8, backgroundColor: COLORS.danger }}>
              {forgetting ? <ActivityIndicator color="#fff" size="small" /> : (
                <>
                  <Ionicons name="trash" size={15} color="#fff" />
                  <Text style={{ color: '#fff', fontWeight: '800' }}>{t('st_forget_pack')}</Text>
                </>
              )}
            </Pressable>
          </View>
        </View>
      ) : owned ? (
        <View style={{ gap: 10 }}>
          {onStartQuiz ? (
            <Pressable
              onPress={() => onStartQuiz(p)}
              style={{ backgroundColor: COLORS.jiayou, borderRadius: 999, paddingVertical: 14, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 8 }}
            >
              <Ionicons name="play" size={16} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>{t('st_start_quiz')}</Text>
            </Pressable>
          ) : null}
          {isMine ? promoteBtn : null}
          {!p.isMine ? (
            <Pressable onPress={onForgetPress} hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 2 }}>
              <Ionicons name="trash-outline" size={15} color={COLORS.danger} />
              <Text style={{ color: COLORS.danger, fontWeight: '700', fontSize: 13.5 }}>{t('st_forget_pack')}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (p.word_count || 0) === 0 ? (
        <View style={{ backgroundColor: '#e9ecef', borderRadius: 999, paddingVertical: 14, alignItems: 'center' }}>
          <Text style={{ color: COLORS.muted, fontWeight: '700' }}>{t('st_coming_soon')}</Text>
        </View>
      ) : premiumLocked ? (
        <Pressable
          onPress={() => { onClose?.(); onUpgrade?.(); }}
          style={{ borderRadius: 999, paddingVertical: 14, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 8, backgroundColor: '#f5b301' }}
        >
          <Ionicons name="star" size={16} color="#fff" />
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 15 }}>{t('st_upgrade')}</Text>
        </Pressable>
      ) : (
        <View style={{ gap: 10 }}>
          {/* Créateur d'un pack non encore possédé (parcours miroir) : il peut
              toujours l'éditer (lien dans l'encart mots) et l'acquérir gratuitement. */}
          {isMine ? promoteBtn : null}
          {balance != null && !acquireFree && effPrice > 0 ? (
            <Text style={{ textAlign: 'center', fontSize: 13, fontWeight: '600', color: COLORS.muted }}>
              {affordable
                ? <>{t('st_balance_after').replace('{a}', balance).replace('{b}', balance - effPrice)} <Feet size={12} /></>
                : <>{t('st_missing').replace('{n}', effPrice - balance)} <Feet size={12} /></>}
            </Text>
          ) : null}
          <Pressable
            onPress={() => { fxImpact(); buyPress(); }}
            disabled={buying || !canBuy}
            style={{ borderRadius: 999, paddingVertical: 14, alignItems: 'center', flexDirection: 'row', justifyContent: 'center', gap: 8, backgroundColor: affordable ? COLORS.jiayou : '#fff3cd' }}
          >
            {buying ? <ActivityIndicator color="#fff" size="small" /> : (
              <>
                <Ionicons name={acquireFree ? 'add-circle' : (affordable ? 'cart' : 'wallet-outline')} size={16} color={affordable ? '#fff' : '#856404'} />
                <Text style={{ color: affordable ? '#fff' : '#856404', fontWeight: '700', fontSize: 15 }}>
                  {acquireFree ? t('st_add_free') : (affordable ? <>{t('st_buy_for').replace('{price}', effPrice)} <Feet size={14} color="#fff" /></> : t('st_earn_coins'))}
                </Text>
              </>
            )}
          </Pressable>
        </View>
      )}
    </View>
  );

  const openedPal = packPalette(opening?.pack);
  const openedGlyph = packGlyph(opening?.pack);
  return (
    <>
    <Modal visible={!!opening?.live} transparent animationType="none" statusBarTranslucent onRequestClose={() => { setOpening(null); onClose?.(); }}>
      {opening?.live ? (
        <PackOpening
          words={opening.words}
          total={opening.total}
          title={opening.pack.title}
          coverBg={openedPal.bg}
          cover={openedGlyph.type === 'icon' ? <Ionicons name={openedGlyph.name} size={36} color={openedPal.fg} />
            : openedGlyph.type === 'logo' ? <Image source={{ uri: openedGlyph.uri }} style={{ width: 40, height: 40 }} resizeMode="contain" />
            : <Text allowFontScaling={false} style={{ fontSize: 36, fontWeight: '700', color: openedPal.fg }}>{openedGlyph.char}</Text>}
          skipLabel={t('st_tap_skip')}
          from={{ x: screenW / 2, y: screenH * 0.36, w: 240 }}
          to={{ x: 6 + 1.5 * (screenW - 12) / 5, y: screenH - ((insets.bottom > 0 ? insets.bottom + 6 : 12) + 32) }}
          finale={(close) => {
            const leave = (then) => close(() => { setOpening(null); then?.(); });
            return (
              <>
                <CountUp to={opening.added} format={(n) => `+${n}`} style={{ fontSize: 50, fontWeight: '900', color: COLORS.success, letterSpacing: -1 }} />
                <Text style={{ fontSize: 16, fontWeight: '700', color: '#1a1a2e', textAlign: 'center', marginBottom: 18 }}>{t('st_words_yours')}</Text>
                {onStartQuiz ? <Button title={t('st_start_quiz')} icon="play" fullWidth onPress={() => { const q = opening.pack; leave(() => onStartQuiz(q)); }} /> : null}
                <Pressable onPress={() => leave(onClose)} hitSlop={8} accessibilityRole="button" style={{ paddingVertical: 12 }}>
                  <Text style={{ fontSize: 14.5, fontWeight: '700', color: COLORS.muted }}>{t('st_later')}</Text>
                </Pressable>
              </>
            );
          }}
        />
      ) : null}
    </Modal>
    <Popup visible={!!pack && !opening} onClose={onClose} maxWidth={420} maxHeight={Math.round(screenH * 0.72)} footer={footerNode}>
      {loading && !detail ? (
        <View style={{ marginVertical: 30, alignItems: 'center' }}><CatLoader size={90} /></View>
      ) : promoteOpen ? (
        // Vue PROMOTION plein écran : le détail du pack s'efface, place aux réglages.
        <View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 }}>
            <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: '#fff7e6', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="megaphone" size={18} color="#f5b301" />
            </View>
            <Text style={{ fontSize: 18, fontWeight: '800', color: '#1a1a2e', flex: 1 }} numberOfLines={1}>{p.title}</Text>
          </View>
          <Text style={{ fontSize: 15, fontWeight: '800', color: '#1a1a2e', marginTop: 10 }}>{t('st_boost_title')}</Text>
          <Text style={{ fontSize: 13, color: COLORS.muted, marginTop: 2, lineHeight: 18 }}>{t('st_boost_sub')}</Text>
          {/* File d'attente : une promo tourne déjà → la tienne démarrera plus tard. */}
          {p.promo_queue_until && new Date(p.promo_queue_until) > new Date() ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, backgroundColor: '#e8f0ff', borderRadius: 10, padding: 10 }}>
              <Ionicons name="hourglass-outline" size={15} color={COLORS.jiayou} />
              <Text style={{ flex: 1, fontSize: 12.5, color: COLORS.jiayou, fontWeight: '600' }}>
                {t('st_boost_queue').replace('{date}', new Date(p.promo_queue_until).toLocaleString())}
              </Text>
            </View>
          ) : null}
          {p.boosted && p.boosted_until ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10, backgroundColor: '#fff7e6', borderRadius: 10, padding: 10 }}>
              <Ionicons name="time-outline" size={15} color="#b3820a" />
              <Text style={{ flex: 1, fontSize: 12.5, color: '#b3820a', fontWeight: '600' }}>
                {t('st_boost_active').replace('{date}', new Date(p.boosted_until).toLocaleString())}
              </Text>
            </View>
          ) : null}
          <Text style={{ fontSize: 11, fontWeight: '700', color: COLORS.mutedLight, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 18, marginBottom: 8 }}>{t('st_boost_duration')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {PROMOTE_DURATIONS.map(({ h, label }) => {
              const active = promoteHours === h;
              const disc = promoteDiscount(h);
              return (
                <Pressable key={h} onPress={() => setPromoteHours(h)}
                  style={{ flexGrow: 1, flexBasis: '30%', borderWidth: 2, borderColor: active ? COLORS.jiayou : '#e0e0e0', backgroundColor: active ? '#e8f0ff' : '#fff', borderRadius: 14, paddingVertical: 12, alignItems: 'center' }}>
                  <Text style={{ fontSize: 16, fontWeight: '800', color: active ? COLORS.jiayou : '#1a1a2e' }}>{label}</Text>
                  <Text style={{ fontSize: 13, color: active ? COLORS.jiayou : COLORS.muted, fontWeight: '700', marginTop: 3 }}>{promoteCost(h)} <Feet size={12} color={active ? COLORS.jiayou : COLORS.muted} /></Text>
                  {disc ? <Text style={{ fontSize: 10, color: COLORS.success, fontWeight: '800', marginTop: 2 }}>-{Math.round(disc * 100)}%</Text> : null}
                </Pressable>
              );
            })}
          </View>
          {/* Remise TEMPORAIRE optionnelle sur le prix du pack (pendant la promo). */}
          <Text style={{ fontSize: 11, fontWeight: '700', color: COLORS.mutedLight, textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 18, marginBottom: 8 }}>{t('st_boost_discount')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {[0, 10, 20, 30, 50].map((d) => {
              const active = packDiscount === d;
              return (
                <Pressable key={d} onPress={() => setPackDiscount(d)}
                  style={{ flexGrow: 1, flexBasis: '30%', borderWidth: 2, borderColor: active ? COLORS.jiayou : '#e0e0e0', backgroundColor: active ? '#e8f0ff' : '#fff', borderRadius: 12, paddingVertical: 11, alignItems: 'center' }}>
                  <Text style={{ fontWeight: '800', color: active ? COLORS.jiayou : '#1a1a2e' }}>{d === 0 ? t('st_boost_no_discount') : `-${d}%`}</Text>
                </Pressable>
              );
            })}
          </View>
          {/* Prix du pack : actuel → remisé si une remise est choisie. */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 }}>
            <Text style={{ fontSize: 13, color: COLORS.muted }}>{t('st_pack_price')}:</Text>
            {packDiscount > 0 ? (
              <>
                <Text style={{ fontSize: 14, color: COLORS.mutedLight, textDecorationLine: 'line-through' }}>{p.price} <Feet size={13} color={COLORS.mutedLight} /></Text>
                <Ionicons name="arrow-forward" size={13} color={COLORS.muted} />
                <Text style={{ fontSize: 16, fontWeight: '800', color: COLORS.success }}>{Math.round(p.price * (100 - packDiscount) / 100)} <Feet size={14} color={COLORS.success} /></Text>
              </>
            ) : (
              <Text style={{ fontSize: 15, fontWeight: '800', color: '#1a1a2e' }}>{p.price} <Feet size={14} color="#1a1a2e" /></Text>
            )}
          </View>

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 16 }}>
            <Text style={{ fontSize: 13, color: COLORS.muted }}>{t('st_balance')}: {balance != null ? balance : '—'} <Feet size={12} color={COLORS.muted} /></Text>
            <Text style={{ fontSize: 15, fontWeight: '800', color: '#1a1a2e' }}>{t('st_total')}: {promoteCost(promoteHours)} <Feet size={14} color="#1a1a2e" /></Text>
          </View>
        </View>
      ) : (
        <View>
          {(() => {
            const pal = packPalette(p);
            const glyph = packGlyph(p);
            return (
              <View style={{ height: 84, borderRadius: 14, backgroundColor: pal.bg, alignItems: 'center', justifyContent: 'center', marginBottom: 14, overflow: 'hidden' }}>
                {glyph.type === 'logo'
                  ? <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
                      <Image source={{ uri: glyph.uri }} style={{ width: 38, height: 38 }} resizeMode="contain" />
                    </View>
                  : glyph.type === 'icon'
                  ? <Ionicons name={glyph.name} size={40} color={pal.fg} />
                  : <Text style={{ fontSize: 40, fontWeight: '700', color: pal.fg }}>{glyph.char}</Text>}
                {isPremiumPack(p) ? (
                  <View style={{ position: 'absolute', top: 8, left: 8, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#f5b301', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 }}>
                    <Ionicons name="star" size={11} color="#fff" />
                    <Text style={{ color: '#fff', fontSize: 10, fontWeight: '800' }}>{t('st_premium_tag')}</Text>
                  </View>
                ) : null}
                {!owned ? <OwnedProgress owned={p.owned_words} total={p.word_count} /> : null}
                {p.boosted ? (
                  <View style={{ position: 'absolute', top: 8, right: 8, flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#f5b301', borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4 }}>
                    <Ionicons name="megaphone" size={11} color="#fff" />
                    <Text style={{ color: '#fff', fontSize: 10, fontWeight: '800' }}>{t('st_boosted_tag')}</Text>
                  </View>
                ) : null}
              </View>
            );
          })()}
          <Text style={{ fontSize: 19, fontWeight: '800', color: '#1a1a2e' }}>{p.title}</Text>
          <Text style={{ fontSize: 13, color: COLORS.muted, marginTop: 2 }}>
            {t('st_by')} {p.creator || '—'} · {p.word_count || 0} {t('st_words')} · {p.sales_count || 0} {t('st_bought')}
          </Text>
          {p.description ? (
            <Text style={{ fontSize: 13.5, color: '#444', marginTop: 10, lineHeight: 19 }}>{p.description}</Text>
          ) : null}

          {/* Lien « Edit » discret, aligné à droite de l'en-tête de l'encart mots. */}
          {(() => {
            const editLink = (isMine && onEditPack) ? (
              <Pressable
                onPress={() => onEditPack({ id: p.id, title: p.title, description: p.description, price: p.price, words: words || [], cover_color: p.cover_color, cover_icon: p.cover_icon, lang: p.lang })}
                hitSlop={8}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
              >
                <Ionicons name="create-outline" size={13} color={COLORS.jiayou} />
                <Text style={{ color: COLORS.jiayou, fontWeight: '700', fontSize: 12 }}>{t('st_edit_pack')}</Text>
              </Pressable>
            ) : null;
            const head = (label) => (
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: COLORS.mutedLight, textTransform: 'uppercase', letterSpacing: 0.5 }}>{label}</Text>
                {editLink}
              </View>
            );
            return words?.length ? (
              <View style={{ marginTop: 14, backgroundColor: '#f8f9fa', borderRadius: 12, padding: 10 }}>
                {head(`${t('st_words_head')} · ${words.length}`)}
                {words.map((w, i) => <WordRow key={w.id} w={w} last={i === words.length - 1} onPress={w.chinese ? () => say(w) : undefined} />)}
              </View>
            ) : preview?.length ? (
              <View style={{ marginTop: 14, backgroundColor: '#f8f9fa', borderRadius: 12, padding: 10 }}>
                {head(t('st_preview'))}
                {preview.map((w, i) => <WordRow key={w.id} w={w} last={i === preview.length - 1} onPress={w.chinese ? () => say(w) : undefined} />)}
              </View>
            ) : null;
          })()}

        </View>
      )}
    </Popup>
    </>
  );
}
