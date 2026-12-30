import { useState, useEffect, useCallback } from 'react';
import { View, Text, Pressable, Image, ActivityIndicator, TextInput } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AccountCard from './AccountCard';
import Popup from '../../ui/Popup';
import PackDetailPopup, { packPalette, packGlyph } from '../PackDetailPopup';
import Feet from '../Feet';
import { getMyPacks, getPurchasedPacks, getMe, updatePack, deletePack } from '../../api';
import { useT } from '../../i18n';
import { COLORS } from '../../theme';
import { TilesSkeleton } from '../PageSkeletons';
import { cachedPage, rememberPage } from '../../pageCache';

const inputStyle = {
  backgroundColor: '#fff', borderRadius: 12, borderWidth: 1.5, borderColor: COLORS.line,
  paddingHorizontal: 14, paddingVertical: 10, fontSize: 15,
};

// Glyph de la cover (logo / icône / caractère), façon tuile du JiaStore.
function Glyph({ pack, color }) {
  const g = packGlyph(pack);
  if (g.type === 'logo') {
    return (
      <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
        <Image source={{ uri: g.uri }} style={{ width: 24, height: 24 }} resizeMode="contain" />
      </View>
    );
  }
  if (g.type === 'icon') return <Ionicons name={g.name} size={26} color={color} />;
  return <Text style={{ fontSize: 26, fontWeight: '700', color }}>{g.char}</Text>;
}

// Une tuile de pack (créé ou acheté). kind: 'mine' | 'bought'.
function PackTile({ pack, kind, onPress }) {
  const { t } = useT();
  const pal = packPalette(pack);
  const stats = kind === 'mine'
    ? `${pack.word_count} ${t('st_words')} · ${pack.sales_count || 0} ${t('mp_sold')}`
    : `${pack.word_count} ${t('st_words')} · ${t('st_by')} ${pack.creator}`;
  return (
    <View style={{ width: '50%', paddingHorizontal: 5, marginBottom: 10 }}>
      <Pressable
        onPress={() => onPress(pack)}
        style={{ borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: '#eceff3', backgroundColor: '#fff' }}
      >
        {/* Bandeau coloré + glyph */}
        <View style={{ height: 54, backgroundColor: pal.bg, justifyContent: 'center', paddingHorizontal: 12 }}>
          <Glyph pack={pack} color={pal.fg} />
          {kind === 'mine' ? (
            <View style={{ position: 'absolute', top: 7, right: 7, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(255,255,255,0.85)', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name="pencil" size={12} color={pal.fg} />
            </View>
          ) : (
            <View style={{ position: 'absolute', top: 7, right: 7, backgroundColor: COLORS.success, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 2 }}>
              <Text style={{ color: '#fff', fontSize: 9.5, fontWeight: '800' }}>{t('st_owned')}</Text>
            </View>
          )}
        </View>
        {/* Corps */}
        <View style={{ padding: 10 }}>
          <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: '800', color: '#1a1a2e' }}>{pack.title}</Text>
          <Text numberOfLines={1} style={{ fontSize: 11, color: COLORS.muted, marginTop: 3 }}>{stats}</Text>
          {kind === 'mine' ? (
            <Text style={{ fontSize: 12.5, fontWeight: '800', color: COLORS.jiayou, marginTop: 6 }}>
              {pack.price === 0 ? t('st_free') : <>{pack.price} <Feet size={12} color={COLORS.jiayou} /></>}
            </Text>
          ) : null}
        </View>
      </Pressable>
    </View>
  );
}

// Carte unique de la page account regroupant les packs créés par l'utilisateur
// (éditables) et les packs achetés (ouverts en détail). Rendu en grille 2 colonnes
// de tuiles reprenant le style du JiaStore.
export default function PacksCard({ onNavigate, onStartQuiz }) {
  const { t: tr } = useT();
  const [mine, setMine] = useState(() => cachedPage('packs-mine')?.packs || null);
  const [bought, setBought] = useState(() => cachedPage('packs-bought')?.packs || null);
  const [isPremium, setIsPremium] = useState(false); // « Forget this pack » = premium

  // Édition d'un pack créé.
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ title: '', description: '', price: '' });
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [error, setError] = useState('');

  // Détail d'un pack acheté (popup identique au store).
  const [selected, setSelected] = useState(null);

  const loadMine = useCallback(async () => {
    try { const d = await rememberPage('packs-mine', getMyPacks()); setMine(d.packs || []); } catch { setMine([]); }
  }, []);
  const loadBought = useCallback(async () => {
    try { const d = await rememberPage('packs-bought', getPurchasedPacks()); setBought(d.packs || []); } catch { setBought([]); }
  }, []);
  useEffect(() => { loadMine(); loadBought(); }, [loadMine, loadBought]);
  useEffect(() => { getMe().then((u) => setIsPremium(!!u?.isPremium)).catch(() => {}); }, []);

  function openEdit(p) {
    setForm({ title: p.title, description: p.description || '', price: String(p.price) });
    setError(''); setConfirmDel(false); setEditing(p);
  }
  async function save() {
    setBusy(true); setError('');
    try {
      await updatePack(editing.id, { title: form.title.trim(), description: form.description.trim(), price: parseInt(form.price, 10) });
      await loadMine(); setEditing(null);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function remove() {
    setBusy(true); setError('');
    try { await deletePack(editing.id); await loadMine(); setEditing(null); }
    catch (e) { setError(e.message); setBusy(false); }
  }

  const loading = mine === null || bought === null;
  // Rien à montrer (ni créés ni achetés) → on masque la carte.
  if (!loading && mine.length === 0 && bought.length === 0) return null;

  return (
    <AccountCard icon="pricetags-outline" title={tr('ac_my_packs')} actionLabel={tr('ac_create_pack')} onPress={() => onNavigate?.('create-pack')}>
      {loading ? (
        <TilesSkeleton />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5 }}>
          {mine.map((p) => <PackTile key={`m${p.id}`} pack={p} kind="mine" onPress={openEdit} />)}
          {bought.map((p) => <PackTile key={`b${p.id}`} pack={p} kind="bought" onPress={setSelected} />)}
        </View>
      )}

      {/* ── Popup éditer / supprimer (pack créé) ── */}
      <Popup visible={!!editing} onClose={() => { if (!busy) setEditing(null); }} maxWidth={440}>
        {confirmDel ? (
          <View>
            <Text style={{ fontSize: 17, fontWeight: '700', color: '#1a1a2e', marginBottom: 8 }}>{tr('mp_delete_title')}</Text>
            <Text style={{ fontSize: 14, color: COLORS.muted, marginBottom: 20, lineHeight: 20 }}>
              {tr('mp_delete_body').replace('{title}', editing?.title || '')}
            </Text>
            {error ? <Text style={{ color: COLORS.danger, fontSize: 13, marginBottom: 12, fontWeight: '600' }}>{error}</Text> : null}
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Pressable onPress={() => setConfirmDel(false)} style={{ flex: 1, backgroundColor: '#f1f3f5', borderRadius: 999, paddingVertical: 13, alignItems: 'center' }}>
                <Text style={{ color: COLORS.muted, fontWeight: '700' }}>{tr('common_cancel')}</Text>
              </Pressable>
              <Pressable onPress={remove} disabled={busy} style={{ flex: 1, backgroundColor: COLORS.danger, borderRadius: 999, paddingVertical: 13, alignItems: 'center' }}>
                {busy ? <ActivityIndicator color="#fff" size="small" /> : <Text style={{ color: '#fff', fontWeight: '700' }}>{tr('common_delete')}</Text>}
              </Pressable>
            </View>
          </View>
        ) : (
          <View>
            <Text style={{ fontSize: 18, fontWeight: '800', color: '#1a1a2e', marginBottom: 16 }}>{tr('st_edit_pack')}</Text>
            <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.muted, marginBottom: 4 }}>{tr('mp_title')}</Text>
            <TextInput value={form.title} onChangeText={(t) => setForm((f) => ({ ...f, title: t }))} maxLength={80} style={{ ...inputStyle, marginBottom: 12 }} />
            <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.muted, marginBottom: 4 }}>{tr('mp_description')}</Text>
            <TextInput value={form.description} onChangeText={(t) => setForm((f) => ({ ...f, description: t }))} maxLength={300} multiline style={{ ...inputStyle, minHeight: 64, textAlignVertical: 'top', marginBottom: 12 }} />
            <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.muted, marginBottom: 4 }}>{tr('mp_price')}</Text>
            <TextInput value={form.price} onChangeText={(t) => setForm((f) => ({ ...f, price: t.replace(/[^0-9]/g, '') }))} keyboardType="number-pad" style={{ ...inputStyle, width: 120, marginBottom: 8 }} />
            <Text style={{ fontSize: 12, color: COLORS.mutedLight, marginBottom: 16 }}>{tr('mp_words_note')}</Text>
            {error ? <Text style={{ color: COLORS.danger, fontSize: 13, marginBottom: 12, fontWeight: '600' }}>{error}</Text> : null}
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Pressable onPress={() => setConfirmDel(true)} style={{ paddingVertical: 13, paddingHorizontal: 14, borderRadius: 999, borderWidth: 2, borderColor: '#f3d0d0', alignItems: 'center', flexDirection: 'row', gap: 6 }}>
                <Ionicons name="trash" size={16} color={COLORS.danger} />
                <Text style={{ color: COLORS.danger, fontWeight: '700' }}>{tr('common_delete')}</Text>
              </Pressable>
              <Pressable onPress={save} disabled={busy || !form.title.trim()} style={{ flex: 1, backgroundColor: form.title.trim() ? COLORS.jiayou : '#e9ecef', borderRadius: 999, paddingVertical: 13, alignItems: 'center' }}>
                {busy ? <ActivityIndicator color="#fff" size="small" /> : <Text style={{ color: form.title.trim() ? '#fff' : COLORS.muted, fontWeight: '700' }}>{tr('common_save')}</Text>}
              </Pressable>
            </View>
          </View>
        )}
      </Popup>

      {/* ── Popup détail (pack acheté) ── */}
      <PackDetailPopup
        pack={selected}
        isPremium={isPremium}
        onClose={() => setSelected(null)}
        onForgotten={() => loadBought()}
        onStartQuiz={onStartQuiz ? (p) => { setSelected(null); onStartQuiz(p); } : undefined}
      />
    </AccountCard>
  );
}
