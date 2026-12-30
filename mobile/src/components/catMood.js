import { Animated } from 'react-native';

// Humeur du chat posé sur la barre d'onglets, partagée avec l'accueil qui l'écoute :
// 0 = il somnole, 1 = il se redresse (il écoute, et il réagit au volume de la voix).
export const catMood = new Animated.Value(0);
