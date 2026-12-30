// Fonctions codées mais pas encore ouvertes.
// VOICE_SEARCH : recherche à la voix en restant appuyé sur le chat (components/VoiceCat.js).
// Tant que c'est faux, rien n'est chargé ni affiché, et aucune autorisation n'est demandée.
// Pour l'activer (nouveau build obligatoire) :
//   1. npm install expo-speech-recognition@^57 --save-exact   (version de la SDK Expo du moment)
//   2. app.json → plugins : ["expo-speech-recognition", { "microphonePermission": "…",
//      "speechRecognitionPermission": "Jiayou utilise la reconnaissance vocale pour écrire le mot
//      que vous dites et le retrouver.", "androidSpeechServicePackages":
//      ["com.google.android.googlequicksearchbox"] }] ; citer aussi la recherche à la voix dans
//      les textes du micro (infoPlist et expo-audio)
//   3. VOICE_SEARCH = true (ajoute aussi la ligne de la politique de confidentialité), puis build
export const VOICE_SEARCH = false;
