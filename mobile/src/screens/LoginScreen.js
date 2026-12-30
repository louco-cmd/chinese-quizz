import { useState, useEffect, useRef } from 'react';
import {
  View, Text, TextInput, Pressable,
  KeyboardAvoidingView, Platform, ScrollView, Animated, Easing, Keyboard,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFonts, LaBelleAurore_400Regular } from '@expo-google-fonts/la-belle-aurore';
import GoogleSignIn from '../components/GoogleSignIn';
import AppleSignIn from '../components/AppleSignIn';
import LegalScreen from './LegalScreen';
import { TERMS_BLOCKS, PRIVACY_BLOCKS } from '../data/legalContent';
import { login, register, checkEmail, loginWithGoogle, loginWithApple, setToken, checkReferral } from '../api';
import { Button } from '../ui';
import { COLORS } from '../theme';
import useKeyboardOpen from '../useKeyboardOpen';
import { fxTap } from '../onboardingFx';
import { onReveal } from '../bootReveal';
import { FloatingChars, BouncyTitle, CardCat } from '../components/LoginStage';

// Style explicite (et pas seulement className) : sur natif, NativeWind n'applique
// pas de façon fiable la couleur du texte d'un TextInput → texte invisible. On fixe
// donc color/fontSize/bordure en dur, identique web + natif.
const inputStyle = {
  flex: 1, minWidth: 0, paddingVertical: 14, fontSize: 16, color: '#1a1a2e',
  outlineStyle: 'none', // web : la bordure de Field montre déjà le focus
};

// Champ avec icône, bordure bleue au focus, contenu libre à droite.
function Field({ icon, locked, right, onFocus, onBlur, ...input }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{
      flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12, paddingHorizontal: 14,
      borderRadius: 16, borderWidth: 2,
      borderColor: focused ? COLORS.jiayou : 'transparent',
      backgroundColor: focused ? '#fff' : '#f1f4f9',
    }}>
      <Ionicons name={icon} size={19} color={focused ? COLORS.jiayou : '#9aa4b2'} />
      <TextInput
        style={[inputStyle, locked ? { color: '#6b7280' } : null]}
        placeholderTextColor="#9aa4b2"
        onFocus={(e) => { setFocused(true); onFocus?.(e); }}
        onBlur={(e) => { setFocused(false); onBlur?.(e); }}
        {...input}
      />
      {right}
    </View>
  );
}

// Fait entrer le contenu d'une étape en douceur.
function StepIn({ children }) {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(a, { toValue: 1, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, []);
  return (
    <Animated.View style={{ opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] }}>
      {children}
    </Animated.View>
  );
}

// Règle de mot de passe qui se coche en direct (mêmes règles que le serveur).
function Rule({ ok, label }) {
  const pop = useRef(new Animated.Value(1)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (!ok) return;
    fxTap();
    pop.setValue(0.8);
    Animated.spring(pop, { toValue: 1, speed: 18, bounciness: 16, useNativeDriver: true }).start();
  }, [ok]);
  return (
    <Animated.View style={{
      flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 5,
      backgroundColor: ok ? '#e6f6ee' : '#f1f4f9', transform: [{ scale: pop }],
    }}>
      <Ionicons name={ok ? 'checkmark-circle' : 'ellipse-outline'} size={13} color={ok ? COLORS.success : '#9aa4b2'} />
      <Text style={{ fontSize: 12, fontWeight: '600', color: ok ? COLORS.success : '#6b7280' }}>{label}</Text>
    </Animated.View>
  );
}

// Message d'échec Google : la cause n°1 pour notre public est le blocage de
// Google en Chine → on oriente vers le VPN. Bilingue (en + zh) car l'écran de
// login est en anglais par défaut mais l'utilisateur concerné lit le chinois.
const GOOGLE_FAIL_MSG =
  "Google sign-in failed. If you're in China, you may need a VPN to reach Google.\nGoogle 登录失败。如果你在中国，可能需要 VPN 才能连接 Google。";

// Login email-first (miroir de l'EJS) :
//  1) email → check-email → 'login' | 'signup' | 'google_only'
//  2) mot de passe → connexion ou création de compte.
export default function LoginScreen({ onLoggedIn, onForgot }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false); // afficher/masquer le mot de passe
  const [fontsLoaded] = useFonts({ LaBelleAurore_400Regular }); // police cursive du sous-titre
  const [step, setStep] = useState('email'); // 'email' | 'login' | 'signup' | 'google_only'
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [legalDoc, setLegalDoc] = useState(null); // 'terms' | 'privacy' | null (overlay pré-login)

  // Code de parrainage (optionnel), saisi à la création de compte. Vérif live via
  // l'endpoint public /api/m/referral/check → feedback ✓/✗ + prénom du parrain.
  const [refInput, setRefInput] = useState('');
  const [refStatus, setRefStatus] = useState(null); // null|'checking'|'valid'|'invalid'
  const [refName, setRefName] = useState(null);
  const refCheckTimer = useRef(null);
  const refCheckSeq = useRef(0);
  useEffect(() => {
    clearTimeout(refCheckTimer.current);
    const code = (refInput || '').trim();
    if (code.length < 4) { setRefStatus(null); setRefName(null); return undefined; }
    setRefStatus('checking');
    const seq = ++refCheckSeq.current;
    refCheckTimer.current = setTimeout(async () => {
      try {
        const r = await checkReferral(code);
        if (seq !== refCheckSeq.current) return;
        if (r.valid) { setRefStatus('valid'); setRefName(r.name || null); }
        else { setRefStatus('invalid'); setRefName(null); }
      } catch { if (seq === refCheckSeq.current) { setRefStatus(null); setRefName(null); } }
    }, 400);
    return () => clearTimeout(refCheckTimer.current);
  }, [refInput]);
  // Code normalisé transmis aux inscriptions (majuscules, alphanum, ≤12).
  const refCode = () => refInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12) || undefined;

  // Entrée de la carte + secousse à chaque erreur (même répétée).
  const enter = useRef(new Animated.Value(0)).current;
  const shake = useRef(new Animated.Value(0)).current;
  const [entered, setEntered] = useState(false); // ombre Android posée après le fondu
  useEffect(() => onReveal(() => {
    Animated.timing(enter, { toValue: 1, delay: 160, duration: 750, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(() => setEntered(true));
  }), []);
  function fail(msg) {
    setError(msg);
    fxTap();
    shake.setValue(0);
    Animated.timing(shake, { toValue: 1, duration: 380, easing: Easing.linear, useNativeDriver: true }).start();
  }

  // Clavier ouvert → décor réduit, la carte garde toute la place.
  const webKb = useKeyboardOpen();
  const [nativeKb, setNativeKb] = useState(false);
  const scrollRef = useRef(null);
  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    const ios = Platform.OS === 'ios';
    const subs = [
      Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setNativeKb(true)),
      Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setNativeKb(false)),
    ];
    return () => subs.forEach((x) => x.remove());
  }, []);
  const kb = webKb || nativeKb;
  useEffect(() => {
    if (!kb) return undefined;
    const id = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120);
    return () => clearTimeout(id);
  }, [kb, step]);

  async function exchangeGoogle(idToken) {
    setError('');
    try {
      const { token } = await loginWithGoogle(idToken, refCode());
      await setToken(token);
      onLoggedIn();
    } catch { fail(GOOGLE_FAIL_MSG); }
  }

  async function exchangeApple(identityToken, name) {
    setError('');
    try {
      const { token } = await loginWithApple(identityToken, name, refCode());
      await setToken(token);
      onLoggedIn();
    } catch (e) { fail(e.message || 'Apple sign-in failed'); }
  }

  // Étape 1 : détermine si l'email existe.
  async function continueEmail() {
    const e = email.trim();
    if (!e) { fail('Enter your email'); return; }
    setError(''); setLoading(true);
    try {
      const { step: next } = await checkEmail(e);
      setStep(next);
    } catch (err) { fail(err.message || 'Could not check this email'); }
    finally { setLoading(false); }
  }

  // Étape 2 : connexion (compte existant).
  async function doLogin() {
    if (!password) { fail('Enter your password'); return; }
    setError(''); setLoading(true);
    try {
      const { token } = await login(email.trim(), password);
      await setToken(token);
      onLoggedIn();
    } catch (e) { fail(e.message || 'Login failed'); }
    finally { setLoading(false); }
  }

  // Étape 2 : création de compte (email inconnu).
  async function doSignup() {
    if (!password) { fail('Choose a password'); return; }
    setError(''); setLoading(true);
    try {
      const { token } = await register(email.trim(), password, refCode());
      await setToken(token);
      onLoggedIn();
    } catch (e) { fail(e.message || 'Could not create account'); }
    finally { setLoading(false); }
  }

  function resetEmail() {
    setStep('email'); setPassword(''); setError(''); setShowPw(false);
  }

  const onEmailKey = () => { if (step === 'email') continueEmail(); };

  // Overlay CGU / Confidentialité accessible SANS être connecté (requis review Apple).
  if (legalDoc) {
    return (
      <LegalScreen
        onBack={() => setLegalDoc(null)}
        title={legalDoc === 'terms' ? 'Terms of Service' : 'Privacy Policy'}
        blocks={legalDoc === 'terms' ? TERMS_BLOCKS : PRIVACY_BLOCKS}
      />
    );
  }

  const second = step === 'login' || step === 'signup';
  const title = { login: 'Welcome back!', signup: 'Create your account' }[step];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.jiayou }}>
      <StatusBar style="light" />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView ref={scrollRef} bounces={false} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: kb ? 10 : 24 }} keyboardShouldPersistTaps="handled">
          <FloatingChars />

          {/* Titre : 加油! écrit + accroche manuscrite */}
          <View pointerEvents="box-none" style={{ alignItems: 'center', marginBottom: kb ? 8 : 0 }}>
            <BouncyTitle compact={kb} />
            {kb ? null : (
              <Text
                pointerEvents="none"
                style={{
                  // Pleine largeur : sinon Android garde la largeur mesurée avant l'arrivée
                  // de la police, et le dernier mot disparaît.
                  color: '#fff', width: '100%', textAlign: 'center',
                  fontFamily: fontsLoaded ? 'LaBelleAurore_400Regular' : undefined,
                  fontStyle: fontsLoaded ? 'normal' : 'italic',
                  // Police cursive à grandes hampes/jambages : lineHeight généreux
                  // (≈1.5×) sinon iOS rogne le haut/bas des lettres.
                  fontSize: 28, lineHeight: 42,
                }}
              >
                Learn Chinese
              </Text>
            )}
          </View>

          <Animated.View
            style={{
              width: '100%', maxWidth: 400, alignSelf: 'center',
              opacity: enter.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }),
              transform: [
                { translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [28, 0] }) },
                { translateX: shake.interpolate({ inputRange: [0, 0.2, 0.4, 0.6, 0.8, 1], outputRange: [0, -9, 8, -6, 4, 0] }) },
              ],
            }}
          >
            <CardCat hidden={kb} />
            <View
              style={{
                backgroundColor: '#fff', borderRadius: 28, padding: 18, paddingTop: 22,
                shadowColor: '#001b4d', shadowOffset: { width: 0, height: 16 }, shadowOpacity: 0.28, shadowRadius: 30, elevation: entered ? 10 : 0,
              }}
            >
              {title ? (
                <StepIn key={step}>
                  <Text style={{ fontSize: 21, fontWeight: '800', color: COLORS.ink, textAlign: 'center', marginBottom: 14 }}>{title}</Text>
                </StepIn>
              ) : null}

              {/* Apple / Google : masqués (mais gardés montés) à l'étape mot de passe.
                  Apple est requis par la règle 4.8 dès qu'on offre Google. */}
              <View style={{ display: second ? 'none' : 'flex' }}>
                <View style={{ marginBottom: 12, display: step === 'google_only' ? 'none' : 'flex' }}>
                  <AppleSignIn onSuccess={exchangeApple} onError={fail} />
                </View>
                <GoogleSignIn onSuccess={exchangeGoogle} onError={() => fail(GOOGLE_FAIL_MSG)} />
                <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 16 }}>
                  <View style={{ flex: 1, height: 1, backgroundColor: '#e9edf3' }} />
                  <Text style={{ marginHorizontal: 12, color: '#9aa4b2', fontSize: 12 }}>or</Text>
                  <View style={{ flex: 1, height: 1, backgroundColor: '#e9edf3' }} />
                </View>
              </View>

              {/* Email : verrouillé après l'étape 1, « Change » pour revenir. */}
              <Field
                icon="mail-outline" locked={step !== 'email'}
                autoCapitalize="none" keyboardType="email-address" autoCorrect={false} autoComplete="email"
                value={email} onChangeText={setEmail}
                editable={step === 'email'}
                onSubmitEditing={onEmailKey} returnKeyType="next"
                placeholder="Email address"
                right={step !== 'email' ? (
                  <Pressable onPress={() => { fxTap(); resetEmail(); }} hitSlop={10} accessibilityRole="button">
                    <Text style={{ color: COLORS.jiayou, fontSize: 13, fontWeight: '700' }}>Change</Text>
                  </Pressable>
                ) : null}
              />

              {step === 'email' && (
                <Button title="Continue" iconRight="arrow-forward" onPress={continueEmail} loading={loading} size="lg" fullWidth />
              )}

              {step === 'google_only' && (
                <StepIn>
                  <Text style={{ color: '#4b5563', fontSize: 14, textAlign: 'center' }}>This email is linked to a Google account. Use “Continue with Google” above.</Text>
                </StepIn>
              )}

              {second && (
                <StepIn key={`form-${step}`}>
                  <Field
                    icon="lock-closed-outline"
                    secureTextEntry={!showPw} value={password} onChangeText={setPassword}
                    autoComplete={step === 'signup' ? 'new-password' : 'current-password'}
                    autoFocus onSubmitEditing={step === 'login' ? doLogin : doSignup} returnKeyType="go"
                    placeholder={step === 'signup' ? 'Choose a password' : 'Password'}
                    right={(
                      <Pressable onPress={() => setShowPw((v) => !v)} hitSlop={10} accessibilityRole="button" accessibilityLabel={showPw ? 'Hide password' : 'Show password'}>
                        <Ionicons name={showPw ? 'eye-off-outline' : 'eye-outline'} size={21} color="#9aa4b2" />
                      </Pressable>
                    )}
                  />

                  {step === 'signup' && (
                    <>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                        <Rule ok={password.length >= 8} label="8 characters" />
                        <Rule ok={/[A-Z]/.test(password)} label="1 uppercase" />
                        <Rule ok={/[0-9]/.test(password)} label="1 number" />
                      </View>

                      {/* Code de parrainage (optionnel) — création de compte uniquement. */}
                      <Field
                        icon="gift-outline"
                        autoCapitalize="characters" autoCorrect={false}
                        value={refInput}
                        onChangeText={(v) => setRefInput(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12))}
                        placeholder="Referral code (optional)"
                      />
                      <Text style={{ fontSize: 12, marginTop: -4, marginBottom: 12, marginLeft: 4, color: refStatus === 'valid' ? COLORS.success : refStatus === 'invalid' ? COLORS.danger : '#8a94a3' }}>
                        {refStatus === 'checking' ? 'Checking…'
                          : refStatus === 'valid' ? (refName ? `✓ Invited by ${refName} — you start with +50 feet!` : '✓ Valid code — you start with +50 feet!')
                          : refStatus === 'invalid' ? 'Code not found'
                          : 'Have a friend’s code? Start with 50 bonus feet.'}
                      </Text>
                    </>
                  )}

                  <Button title={step === 'signup' ? 'Create account' : 'Sign in'} onPress={step === 'login' ? doLogin : doSignup} loading={loading} size="lg" fullWidth />
                  {step === 'login' && onForgot ? (
                    <Pressable onPress={onForgot} hitSlop={6} style={{ paddingTop: 14, alignItems: 'center' }}><Text style={{ color: '#6b7280', fontSize: 14 }}>Forgot password?</Text></Pressable>
                  ) : null}
                </StepIn>
              )}

              {error ? (
                <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', gap: 8, marginTop: 12, padding: 11, borderRadius: 14, backgroundColor: '#fdecee' }}>
                  <Ionicons name="alert-circle" size={18} color={COLORS.danger} />
                  <Text style={{ flex: 1, color: '#b02a37', fontSize: 13, lineHeight: 18, fontWeight: '500' }}>{error}</Text>
                </View>
              ) : null}
            </View>
          </Animated.View>

          {/* Pied de page légal — accessible avant toute création de compte. */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignSelf: 'center', maxWidth: 400, marginTop: kb ? 10 : 18 }}>
            <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 12 }}>By continuing you agree to our </Text>
            <Pressable onPress={() => setLegalDoc('terms')} hitSlop={6}><Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>Terms</Text></Pressable>
            <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 12 }}> · </Text>
            <Pressable onPress={() => setLegalDoc('privacy')} hitSlop={6}><Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>Privacy Policy</Text></Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
