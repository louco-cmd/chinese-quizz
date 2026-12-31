import { useEffect, useState, useCallback, useRef } from 'react';
import {
  View, Text, ScrollView, ActivityIndicator, Pressable,
  useWindowDimensions, Animated, PanResponder, Platform, Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import SettingsGroup from '../components/settings/SettingsGroup';
import SettingsRow from '../components/settings/SettingsRow';
import { openStoreReview } from '../reviewPrompt';
import { enablePush } from '../notifAsk';
import Toggle from '../ui/Toggle';
import { ErrorRetry } from '../components/ErrorRetry';
// Design-system : Modal (= Popup), Button, Badge.
import { Modal, Button, Badge } from '../ui';
import UpdateFooter from '../components/settings/UpdateFooter';
import { getSettings, getCachedSettings, updateSettings, deleteAccount, exportAccountData, getLearningPaths, activateLearningPath, getStudentClasses } from '../api';
import { useT } from '../i18n';
import { COLORS } from '../theme';
import { SettingsSkeleton } from '../components/PageSkeletons';
import { LANG_META } from '../langs';
import LearningPathPopup from '../components/settings/LearningPathPopup';
import FeedbackPopup from '../components/settings/FeedbackPopup';
import PasswordPopup from '../components/settings/PasswordPopup';

// ── Simplification "marché anglophone" ──────────────────────────────────────
// On épure l'app pour la rendre plus digeste. Les fonctions de la plateforme
// enseignant (trouver un prof, mon prof, messagerie) et la pratique d'écriture
// sont masquées pour l'instant. Repasser à true pour les réafficher.
const SHOW_TEACHER_FEATURES = false;
const SHOW_WRITING_PRACTICE = false;
// App recentrée EN→CN pour les nouveaux : on masque les parcours multi-langues.
const SHOW_LEARNING_PATHS = false;

// Petit badge PREMIUM pour les fonctions verrouillées au plan gratuit.
function PremiumPill() {
  return <Badge tone="warning" icon="star">PREMIUM</Badge>;
}

// Badge BETA pour les fonctions récentes / en rodage (accessibles à tous).
function BetaPill() {
  return <Badge tone="primary" icon="flask">BETA</Badge>;
}

export default function SettingsScreen({ onLogout, onOpen, onOpenTeacher, onBack, isPremium = false }) {
  const { t, setLang } = useT();
  const { width } = useWindowDimensions();
  const hPad = width >= 992 ? 24 : 16;

  // Réglages préchargés depuis la page Compte → affichage immédiat, sans spinner.
  // Lu UNE fois : chaque getSettings() remplace le cache, le relire à chaque rendu
  // relançait `load` en boucle (~8 requêtes/s tant que l'écran était ouvert).
  const cachedSettings = useRef(getCachedSettings()).current;
  const [s, setS] = useState(cachedSettings);
  const [loading, setLoading] = useState(!cachedSettings);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);

  // Lien « My teacher » : ouvre le prof si unique, sinon popup « Quel prof ? ».
  const [teacherBusy, setTeacherBusy] = useState(false);
  const [teacherPick, setTeacherPick] = useState(null); // null | liste de profs à choisir
  async function openMyTeacher() {
    if (teacherBusy) return;
    setTeacherBusy(true);
    try {
      const cls = await getStudentClasses();
      const mentors = cls?.mentors || [];
      if (mentors.length === 0) Alert.alert('', t('mt_none'));
      else if (mentors.length === 1) onOpenTeacher?.(mentors[0]);
      else setTeacherPick(mentors);
    } catch (e) {
      Alert.alert('', e.message || 'Error');
    } finally {
      setTeacherBusy(false);
    }
  }

  // Parcours d'apprentissage (multi-langues).
  const [paths, setPaths] = useState(null);
  const [pathPopup, setPathPopup] = useState(null); // { mode:'create'|'edit', path? }
  const [switchingId, setSwitchingId] = useState(null);
  const loadPaths = useCallback(() => {
    getLearningPaths().then((d) => setPaths(d.paths || [])).catch(() => {});
  }, []);
  useEffect(() => { loadPaths(); }, [loadPaths]);

  // Bascule sur un parcours : active côté serveur, suit la langue d'interface,
  // rafraîchit la liste + les réglages (la collection re-scope toute seule).
  async function switchPath(p) {
    if (p.is_active) return;
    setSwitchingId(p.id);
    try {
      const d = await activateLearningPath(p.id);
      if (d?.active?.interface_lang) setLang(d.active.interface_lang);
      const fresh = await getSettings();
      setS(fresh);
      loadPaths();
    } catch { /* silencieux : la liste reste en l'état */ }
    finally { setSwitchingId(null); }
  }
  // Après création/édition d'un parcours : recharge liste + réglages.
  async function onPathSaved() {
    try { const fresh = await getSettings(); setS(fresh); } catch { /* noop */ }
    loadPaths();
  }

  // Slide-in depuis la droite quand le contenu apparaît (façon navigation "push").
  const slideX = useRef(new Animated.Value(width)).current;
  useEffect(() => {
    if (loading) return;
    slideX.setValue(width);
    Animated.timing(slideX, { toValue: 0, duration: 260, useNativeDriver: true }).start();
  }, [loading]); // eslint-disable-line react-hooks/exhaustive-deps

  // Swipe vers la DROITE pour revenir au Compte (comme un "pop" de navigation).
  // On suit le doigt, puis on ferme si le geste dépasse ~1/3 de l'écran ou est
  // rapide, sinon on revient en place. Valeurs fraîches via refs (PanResponder
  // créé une seule fois).
  const onBackRef = useRef(onBack); onBackRef.current = onBack;
  const widthRef = useRef(width); widthRef.current = width;
  const pan = useRef(
    PanResponder.create({
      // On ne prend le geste QUE s'il est nettement horizontal vers la droite
      // → le scroll vertical de la page reste intact. Désactivé sur web (souris).
      onMoveShouldSetPanResponder: (_, g) =>
        Platform.OS !== 'web' && g.dx > 10 && g.dx > Math.abs(g.dy) * 1.6,
      onPanResponderMove: (_, g) => { slideX.setValue(Math.max(0, g.dx)); },
      onPanResponderRelease: (_, g) => {
        const w = widthRef.current;
        if (g.dx > w * 0.33 || g.vx > 0.5) {
          Animated.timing(slideX, { toValue: w, duration: 200, useNativeDriver: true })
            .start(() => onBackRef.current?.());
        } else {
          Animated.spring(slideX, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start();
        }
      },
      onPanResponderTerminate: () => {
        Animated.spring(slideX, { toValue: 0, useNativeDriver: true, bounciness: 0 }).start();
      },
    })
  ).current;

  const load = useCallback(async () => {
    setError('');
    try {
      setS(await getSettings());
    } catch (e) {
      // Revalidation en fond échouée mais on a déjà les données cachées → on
      // n'affiche pas l'écran d'erreur (qui remplacerait le contenu).
      if (!cachedSettings) setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [cachedSettings]);

  useEffect(() => { load(); }, [load]);

  // Mise à jour optimiste + persistance ; revert en cas d'échec.
  async function patch(fields) {
    const prev = s;
    setS((cur) => ({ ...cur, ...fields }));
    try {
      await updateSettings(fields);
    } catch {
      setS(prev);
    }
  }

  async function doDelete() {
    setDeleting(true);
    try {
      await deleteAccount();
      onLogout();
    } catch (e) {
      setError(e.message || 'Could not delete account.');
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  }

  // Export RGPD : récupère les données perso (hors collection) et les remet à
  // l'utilisateur — téléchargement d'un .json sur le web, copie presse-papier sur natif.
  async function doExport() {
    if (exporting) return;
    setExporting(true);
    try {
      const data = await exportAccountData();
      const json = JSON.stringify(data, null, 2);
      if (Platform.OS === 'web') {
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'jiayou-data-export.json';
        document.body.appendChild(a); a.click(); a.remove();
        URL.revokeObjectURL(url);
      } else {
        const Clipboard = require('expo-clipboard');
        await Clipboard.setStringAsync(json);
        Alert.alert(t('set_export'), t('set_export_copied'));
      }
    } catch (e) {
      Alert.alert(t('set_export'), e.message || 'Could not export.');
    } finally {
      setExporting(false);
    }
  }

  if (loading) {
    return (
      <SettingsSkeleton hPad={hPad} />
    );
  }
  if (error && !s) {
    return <View style={{ flex: 1, backgroundColor: '#f8f9fa' }}><ErrorRetry error={error} onRetry={load} /></View>;
  }

  return (
    <Animated.View {...pan.panHandlers} style={{ flex: 1, backgroundColor: '#f8f9fa', transform: [{ translateX: slideX }] }}>
      {/* En-tête : retour vers la page compte (la barre est masquée ici). */}
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: hPad, paddingTop: 14, paddingBottom: 6 }}>
        {onBack ? (
          <Pressable onPress={onBack} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Ionicons name="chevron-back" size={20} color={COLORS.jiayou} />
            <Text style={{ color: COLORS.jiayou, fontWeight: '600' }}>{t('set_back')}</Text>
          </Pressable>
        ) : null}
      </View>
      <ScrollView contentContainerStyle={{ paddingTop: 6, paddingBottom: 32 }}>
        <View style={{ width: '100%', maxWidth: 600, alignSelf: 'center', paddingHorizontal: hPad }}>

          {/* ── Learning paths (parcours multi-langues) ──
              Chaque parcours a sa collection (déjà scindée par mots.lang). La carte
              active en haut ; tap sur un autre parcours = bascule ; tap sur l'actif
              = édition (base + titre, direction verrouillée). Masqué tant que l'app
              est recentrée EN→CN. */}
          {SHOW_LEARNING_PATHS && (
          <View style={{ marginBottom: 24 }}>
            <Text style={{ fontSize: 11, fontWeight: '700', color: '#888', textTransform: 'uppercase', letterSpacing: 0.6, paddingHorizontal: 16, paddingBottom: 8 }}>
              {t('set_learning_paths')}
            </Text>
            {(paths || []).map((p) => {
              const endo = (c) => (LANG_META[c] || {}).endonym || c;
              const title = p.title || t('lp_learn_label').replace('{lang}', endo(p.learning_lang));
              const sub = `${t('lp_from_label').replace('{lang}', endo(p.native_lang))} · ${t('lp_words').replace('{n}', p.word_count)}`;
              return (
                <Pressable
                  key={p.id}
                  onPress={() => (p.is_active ? setPathPopup({ mode: 'edit', path: p }) : switchPath(p))}
                  style={{
                    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 13, borderRadius: 14, marginBottom: 10,
                    borderWidth: 1.5, borderColor: p.is_active ? COLORS.jiayou : '#e2e6ea',
                    backgroundColor: p.is_active ? '#e8f0ff' : '#fff',
                  }}
                >
                  <View style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: p.is_active ? COLORS.jiayou : '#f2f4f6' }}>
                    <Ionicons name="school" size={20} color={p.is_active ? '#fff' : COLORS.muted} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Text style={{ fontSize: 15.5, fontWeight: '800', color: COLORS.ink, flexShrink: 1 }} numberOfLines={1}>{title}</Text>
                      {p.is_active ? (
                        <View style={{ backgroundColor: COLORS.jiayou, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
                          <Text style={{ color: '#fff', fontSize: 10, fontWeight: '800' }}>{t('set_path_active')}</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={{ fontSize: 12.5, color: COLORS.muted, marginTop: 2 }} numberOfLines={1}>{sub}</Text>
                  </View>
                  {switchingId === p.id
                    ? <ActivityIndicator size="small" color={COLORS.jiayou} />
                    : <Ionicons name={p.is_active ? 'create-outline' : 'chevron-forward'} size={18} color={COLORS.mutedLight} />}
                </Pressable>
              );
            })}
            {/* Free : jusqu'à 2 parcours ; au-delà = premium (paywall). Premium : illimité. */}
            {(() => {
              const canAddPath = isPremium || (paths?.length || 0) < 2;
              return (
                <Pressable
                  onPress={() => (canAddPath ? setPathPopup({ mode: 'create' }) : onOpen?.('pricing'))}
                  style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 13, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: COLORS.jiayou, backgroundColor: '#fff' }}
                >
                  <Ionicons name="add" size={20} color={COLORS.jiayou} />
                  <Text style={{ color: COLORS.jiayou, fontWeight: '800', fontSize: 14.5 }}>{t('set_add_path')}</Text>
                  {!canAddPath ? <View style={{ marginLeft: 2 }}><PremiumPill /></View> : null}
                </Pressable>
              );
            })()}
          </View>
          )}

          {/* ── Learning (outils du cours) ── */}
          <SettingsGroup title={t('set_grp_learning')}>
            <SettingsRow icon="trophy" iconColor="#f5b301" iconBg="#fff7e6" label={t('set_trophies')} sub={t('set_trophies_sub')} onPress={() => onOpen?.('trophies')} />
            <SettingsRow icon="cloud-upload" iconColor="#0d6efd" iconBg="#e8f0ff" label={t('set_import')} sub={t('set_import_sub')} onPress={() => onOpen?.('import')} />
            {SHOW_WRITING_PRACTICE && (
              <SettingsRow
                icon="brush" iconColor="#7c3aed" iconBg="#f3e8ff" label={t('set_writing')} sub={t('set_writing_sub')}
                onPress={() => onOpen?.('writing')}
                right={<BetaPill />}
              />
            )}
          </SettingsGroup>

          {/* ── Notifications ── Master (notifications_enabled) + une catégorie par
              type de push. Les sous-toggles sont grisés/désactivés quand le master
              est off (rien ne part de toute façon). */}
          <SettingsGroup title={t('set_grp_notifications')}>
            <SettingsRow
              icon="notifications" iconColor="#198754" iconBg="#e8f5e9"
              label={t('set_push')} sub={t('set_push_sub')}
              right={<Toggle value={s.notifications_enabled} onValueChange={(v) => { patch({ notifications_enabled: v }); if (v) enablePush(); }} />}
            />
            <View style={{ opacity: s.notifications_enabled ? 1 : 0.45 }} pointerEvents={s.notifications_enabled ? 'auto' : 'none'}>
              <SettingsRow
                icon="flash" iconColor="#e8590c" iconBg="#fff1e6"
                label={t('set_notif_duels')} sub={t('set_notif_duels_sub')}
                right={<Toggle value={s.notif_duels} disabled={!s.notifications_enabled} onValueChange={(v) => patch({ notif_duels: v })} />}
              />
              <SettingsRow
                icon="cube" iconColor="#0d6efd" iconBg="#e8f0ff"
                label={t('set_notif_packs')} sub={t('set_notif_packs_sub')}
                right={<Toggle value={s.notif_packs} disabled={!s.notifications_enabled} onValueChange={(v) => patch({ notif_packs: v })} />}
              />
              <SettingsRow
                icon="gift" iconColor="#e83e8c" iconBg="#fde8f1"
                label={t('set_notif_social')} sub={t('set_notif_social_sub')}
                right={<Toggle value={s.notif_social} disabled={!s.notifications_enabled} onValueChange={(v) => patch({ notif_social: v })} />}
              />
              <SettingsRow
                icon="alarm" iconColor="#7c3aed" iconBg="#f3e8ff"
                label={t('set_notif_reminders')} sub={t('set_notif_reminders_sub')}
                right={<Toggle value={s.notif_reminders} disabled={!s.notifications_enabled} onValueChange={(v) => patch({ notif_reminders: v })} />}
              />
            </View>
          </SettingsGroup>

          {/* ── Privacy ── */}
          <SettingsGroup title={t('set_grp_privacy')}>
            {isPremium ? (
              <SettingsRow
                icon="eye-off" iconColor="#7c3aed" iconBg="#f3e8ff"
                label={t('set_ghost')} sub={t('set_ghost_sub')}
                right={<Toggle value={s.ghost_mode} onValueChange={(v) => patch({ ghost_mode: v })} />}
              />
            ) : (
              <SettingsRow
                icon="eye-off" iconColor="#7c3aed" iconBg="#f3e8ff"
                label={t('set_ghost')} sub={t('set_ghost_sub')}
                onPress={() => onOpen?.('pricing')}
                right={<PremiumPill />}
              />
            )}
          </SettingsGroup>
          {isPremium && s.ghost_mode && (
            <View style={{
              backgroundColor: '#fff8e1', borderWidth: 1, borderColor: '#ffe082', borderRadius: 12,
              padding: 12, marginTop: -12, marginBottom: 24,
            }}>
              <Text style={{ color: '#7c5800', fontSize: 12.5 }}>
                {t('set_ghost_notice')}
              </Text>
            </View>
          )}

          {/* ── Account ── */}
          <SettingsGroup title={t('set_grp_account')}>
            {SHOW_TEACHER_FEATURES && (
              <>
                <SettingsRow icon="school" iconColor="#0d6efd" iconBg="#e8f0ff" label={t('set_find_teacher')} sub={t('set_find_teacher_sub')} onPress={() => onOpen?.('teachers')} right={<BetaPill />} />
                <SettingsRow icon="person" iconColor="#6f42c1" iconBg="#efe7fb" label={t('set_my_teacher')} sub={t('set_my_teacher_sub')} onPress={openMyTeacher} right={teacherBusy ? <ActivityIndicator color={COLORS.jiayou} /> : <BetaPill />} />
                <SettingsRow icon="chatbubbles" iconColor="#0d6efd" iconBg="#e8f0ff" label={t('set_messages')} sub={t('set_messages_sub')} onPress={() => onOpen?.('messages')} right={<BetaPill />} />
              </>
            )}
            <SettingsRow icon="star" iconColor="#856404" iconBg="#fff3cd" label={t('set_premium')} sub={t('set_premium_sub')} onPress={() => onOpen?.('pricing')} />
            {/* Absent pour les comptes Google / Apple : ils n'ont pas de mot de passe. */}
            {s?.has_password ? <SettingsRow icon="lock-closed" label={t('set_password')} sub={t('set_password_sub')} onPress={() => setPasswordOpen(true)} /> : null}
          </SettingsGroup>

          {/* ── Getting started ── */}
          <SettingsGroup title={t('set_grp_getting_started')}>
            {/* Onboarding + tutoriel désormais FUSIONNÉS → une seule entrée. */}
            <SettingsRow icon="play-circle" iconColor={COLORS.jiayou} iconBg="#e8f0ff" label={t('set_replay_tutorial')} sub={t('set_replay_tutorial_sub')} onPress={() => onOpen?.('tutorial')} />
          </SettingsGroup>

          {/* ── Legal & Support ── */}
          <SettingsGroup title={t('set_grp_legal_support')}>
            <SettingsRow icon="chatbubble-ellipses" iconColor="#0d6efd" iconBg="#e8f0ff" label={t('set_feedback')} sub={t('set_feedback_sub')} onPress={() => setFeedbackOpen(true)} />
            {Platform.OS !== 'web' ? <SettingsRow icon="star" iconColor="#f5b301" iconBg="#fff7e6" label={t('set_rate')} sub={t('set_rate_sub')} onPress={openStoreReview} /> : null}
            <SettingsRow icon="document-text" iconColor="#555" iconBg="#f0f0f0" label={t('set_terms')} onPress={() => onOpen?.('terms')} />
            <SettingsRow icon="shield-checkmark" iconColor="#555" iconBg="#f0f0f0" label={t('set_privacy_policy')} onPress={() => onOpen?.('privacy')} />
            <SettingsRow icon="help-buoy" iconColor="#555" iconBg="#f0f0f0" label={t('set_support')} onPress={() => onOpen?.('support')} />
            <SettingsRow icon="ribbon" iconColor="#555" iconBg="#f0f0f0" label={t('set_credits')} onPress={() => onOpen?.('credits')} />
          </SettingsGroup>

          {/* ── Admin (réservé — visible uniquement pour l'admin) ── */}
          {s?.is_admin && (
            <SettingsGroup title="Admin">
              <SettingsRow icon="stats-chart" iconColor="#0d6efd" iconBg="#e8f0ff" label="Activity & retention" sub="Active users, weekly churn" onPress={() => onOpen?.('admin-stats')} />
            </SettingsGroup>
          )}

          {/* ── Danger zone ── */}
          <SettingsGroup title={t('set_grp_danger')}>
            <SettingsRow icon="download-outline" label={exporting ? t('set_export_wait') : t('set_export')} onPress={doExport} />
            <SettingsRow icon="log-out" danger label={t('set_logout')} onPress={() => setConfirmLogout(true)} />
            <SettingsRow icon="trash" danger label={t('set_delete')} onPress={() => setConfirmDelete(true)} />
          </SettingsGroup>

          <UpdateFooter />

        </View>
      </ScrollView>

      {/* Confirmation de suppression */}
      <Modal visible={confirmDelete} onClose={() => setConfirmDelete(false)} maxWidth={400}>
        <Text style={{ fontSize: 17, fontWeight: '700', color: '#1a1a2e', marginBottom: 8 }}>{t('set_delete_title')}</Text>
        <Text style={{ fontSize: 14, color: COLORS.muted, marginBottom: 20, lineHeight: 20 }}>
          {t('set_delete_body')}
        </Text>
        {error ? <Text style={{ color: COLORS.danger, fontSize: 13, marginBottom: 12, fontWeight: '600' }}>{error}</Text> : null}
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Button title={t('common_cancel')} variant="secondary" onPress={() => setConfirmDelete(false)} style={{ flex: 1, justifyContent: 'center' }} />
          <Button title={t('common_delete')} variant="danger" loading={deleting} onPress={doDelete} style={{ flex: 1, justifyContent: 'center' }} />
        </View>
      </Modal>

      <PasswordPopup visible={passwordOpen} onClose={() => setPasswordOpen(false)} />
      <FeedbackPopup visible={feedbackOpen} onClose={() => setFeedbackOpen(false)} />

      {/* Confirmation de déconnexion */}
      <Modal visible={confirmLogout} onClose={() => setConfirmLogout(false)} maxWidth={400}>
        <Text style={{ fontSize: 17, fontWeight: '700', color: '#1a1a2e', marginBottom: 8 }}>{t('set_logout_title')}</Text>
        <Text style={{ fontSize: 14, color: COLORS.muted, marginBottom: 20, lineHeight: 20 }}>
          {t('set_logout_body')}
        </Text>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Button title={t('common_cancel')} variant="secondary" onPress={() => setConfirmLogout(false)} style={{ flex: 1, justifyContent: 'center' }} />
          <Button title={t('set_logout')} onPress={onLogout} style={{ flex: 1, justifyContent: 'center' }} />
        </View>
      </Modal>

      {/* Choix du prof quand le compte en a plusieurs (lien « My teacher »). */}
      <Modal visible={!!teacherPick} onClose={() => setTeacherPick(null)} maxWidth={400}>
        <Text style={{ fontSize: 17, fontWeight: '700', color: '#1a1a2e', marginBottom: 14 }}>{t('mt_which')}</Text>
        {(teacherPick || []).map((m) => {
          const name = m.name || 'Teacher';
          const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase() || 'T';
          return (
            <Pressable
              key={m.teacher_id || m.id}
              onPress={() => { setTeacherPick(null); onOpenTeacher?.(m); }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 6, borderRadius: 12 }}
            >
              <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: '#e3f0ff', alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: COLORS.jiayou, fontWeight: '800', fontSize: 16 }}>{initials}</Text>
              </View>
              <Text style={{ flex: 1, fontSize: 15.5, fontWeight: '700', color: '#1a1a2e' }} numberOfLines={1}>{name}</Text>
              <Ionicons name="chevron-forward" size={18} color={COLORS.mutedLight} />
            </Pressable>
          );
        })}
      </Modal>

      {/* Création / édition d'un parcours d'apprentissage */}
      <LearningPathPopup
        visible={!!pathPopup}
        mode={pathPopup?.mode || 'create'}
        path={pathPopup?.path || null}
        onClose={() => setPathPopup(null)}
        onSaved={onPathSaved}
      />
    </Animated.View>
  );
}
