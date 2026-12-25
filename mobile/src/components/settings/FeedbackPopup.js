import { useEffect, useState } from 'react';
import { View, Platform } from 'react-native';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import { Modal, Button, Chip, Input, Text, COLORS } from '../../ui';
import { sendFeedback } from '../../api';
import { useT } from '../../i18n';

const KINDS = [['idea', 'bulb-outline'], ['bug', 'bug-outline'], ['other', 'chatbubble-outline']];
const MAX = 2000; // même plafond côté serveur

// « Reach us » : un sujet, un message. Lu dans la page de statistiques (admin).
export default function FeedbackPopup({ visible, onClose }) {
  const { t } = useT();
  const [kind, setKind] = useState('idea');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  // Un message non envoyé reste là si on ferme par erreur ; après un envoi, on repart à vide.
  useEffect(() => { if (visible) { setSent(false); setError(''); } }, [visible]);

  async function send() {
    if (busy) return;
    setBusy(true); setError('');
    try {
      await sendFeedback({ kind, message: message.trim(), platform: Platform.OS, app_version: Constants.expoConfig?.version });
      setMessage(''); setKind('idea'); setSent(true);
    } catch (e) {
      setError(t(e.status === 429 ? 'fb_limit' : 'fb_error'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible={visible} onClose={onClose} maxWidth={420}>
      {sent ? (
        <View style={{ alignItems: 'center' }}>
          <Ionicons name="checkmark-circle" size={56} color={COLORS.success} />
          <Text variant="title" align="center" style={{ marginTop: 10 }}>{t('fb_thanks')}</Text>
          <Text variant="muted" align="center" style={{ marginTop: 6, marginBottom: 20 }}>{t('fb_thanks_sub')}</Text>
          <Button title={t('common_done')} fullWidth onPress={onClose} />
        </View>
      ) : (
        <>
          <Text variant="title">{t('set_feedback')}</Text>
          <Text variant="muted" style={{ marginTop: 4 }}>{t('fb_intro')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 16 }}>
            {KINDS.map(([k, icon]) => <Chip key={k} icon={icon} label={t(`fb_${k}`)} selected={kind === k} onPress={() => setKind(k)} />)}
          </View>
          <Input
            value={message} onChangeText={setMessage} placeholder={t('fb_ph')} accessibilityLabel={t('fb_ph')}
            multiline maxLength={MAX} textAlignVertical="top" inputStyle={{ height: 130 }} error={error}
          />
          <View style={{ flexDirection: 'row', gap: 12, marginTop: 18 }}>
            <Button title={t('common_cancel')} variant="secondary" onPress={onClose} style={{ flex: 1 }} />
            <Button title={t('fb_send')} loading={busy} disabled={!message.trim()} onPress={send} style={{ flex: 1 }} />
          </View>
        </>
      )}
    </Modal>
  );
}
