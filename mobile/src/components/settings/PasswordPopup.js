import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Modal, Button, Input, Text, COLORS } from '../../ui';
import { changePassword } from '../../api';
import { useT } from '../../i18n';

const RULE = /^(?=.*[A-Z])(?=.*\d).{8,}$/; // même règle que le serveur (lib/passwords.js)
const EMPTY = { current: '', next: '', again: '' };

// Changer son mot de passe : l'actuel, le nouveau deux fois. Les autres appareils sont déconnectés.
export default function PasswordPopup({ visible, onClose }) {
  const { t } = useT();
  const [v, setV] = useState(EMPTY);
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState(null); // { field, text }

  useEffect(() => { if (visible) { setV(EMPTY); setShown(false); setDone(false); setError(null); } }, [visible]);

  async function save() {
    if (busy || !v.current || !v.next) return;
    if (!RULE.test(v.next)) { setError({ field: 'next', text: t('pw_rule') }); return; }
    if (v.next !== v.again) { setError({ field: 'again', text: t('pw_mismatch') }); return; }
    setBusy(true); setError(null);
    try {
      await changePassword(v.current, v.next);
      setV(EMPTY); setDone(true);
    } catch (e) {
      if (e.data?.code === 'wrong_password') setError({ field: 'current', text: t('pw_wrong') });
      else setError({ field: 'again', text: t(e.status === 429 ? 'pw_many' : 'pw_error') });
    } finally { setBusy(false); }
  }

  const field = (key, label, auto) => (
    <Input
      value={v[key]} onChangeText={(x) => { setV((p) => ({ ...p, [key]: x })); setError(null); }}
      placeholder={label} accessibilityLabel={label} error={error?.field === key ? error.text : null}
      secureTextEntry={!shown} autoCapitalize="none" autoCorrect={false} autoComplete={auto} maxLength={200}
      onSubmitEditing={key === 'again' ? save : undefined} style={{ marginBottom: 12 }}
    />
  );

  return (
    <Modal visible={visible} onClose={onClose} maxWidth={400}>
      {done ? (
        <View style={{ alignItems: 'center' }}>
          <Ionicons name="checkmark-circle" size={56} color={COLORS.success} />
          <Text variant="title" align="center" style={{ marginTop: 10 }}>{t('pw_done')}</Text>
          <Text variant="muted" align="center" style={{ marginTop: 6, marginBottom: 20 }}>{t('pw_done_sub')}</Text>
          <Button title={t('common_done')} fullWidth onPress={onClose} />
        </View>
      ) : (
        <>
          <Text variant="title" style={{ marginBottom: 16 }}>{t('set_password')}</Text>
          {field('current', t('pw_current'), 'current-password')}
          {field('next', t('pw_new'), 'new-password')}
          {field('again', t('pw_confirm'), 'new-password')}
          <Text variant="muted">{t('pw_rule')}</Text>
          <Text onPress={() => setShown(!shown)} accessibilityRole="button" color={COLORS.jiayou} style={{ fontWeight: '700', paddingVertical: 12 }}>{t(shown ? 'pw_hide' : 'pw_show')}</Text>
          <View style={{ flexDirection: 'row', gap: 12, marginTop: 6 }}>
            <Button title={t('common_cancel')} variant="secondary" onPress={onClose} style={{ flex: 1 }} />
            <Button title={t('common_save')} loading={busy} disabled={!v.current || !v.next || !v.again} onPress={save} style={{ flex: 1 }} />
          </View>
        </>
      )}
    </Modal>
  );
}
