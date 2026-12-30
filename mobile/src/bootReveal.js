// Rendez-vous entre l'écran d'ouverture et la première page : la page n'anime son
// entrée qu'au moment où l'écran d'ouverture commence à s'effacer.
let revealed = false;
let waiting = [];

export function hideFirstPage() { revealed = false; }
export function revealFirstPage() {
  revealed = true;
  const list = waiting; waiting = [];
  list.forEach((fn) => fn());
}
// Appelle `fn` tout de suite si la page est visible, sinon dès qu'elle l'est.
export function onReveal(fn) {
  if (revealed) { fn(); return () => {}; }
  waiting.push(fn);
  return () => { waiting = waiting.filter((x) => x !== fn); };
}
