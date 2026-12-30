// Mémoire des pages déjà vues : en revenant sur un onglet, on affiche tout de suite les
// dernières données connues pendant que les nouvelles arrivent en arrière-plan.
// Mémoire vive uniquement, vidée à chaque changement de compte ou de parcours.
let pages = {};
let epoch = 0;

export const cachedPage = (key) => pages[key];

// Attend la réponse et la retient, sauf si le compte a changé entre-temps.
export async function rememberPage(key, promise) {
  const at = epoch;
  const value = await promise;
  if (at === epoch) pages[key] = value;
  return value;
}

export function forgetPages() { pages = {}; epoch += 1; }
