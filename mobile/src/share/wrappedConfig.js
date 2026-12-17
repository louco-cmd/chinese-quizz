// ─────────────────────────────────────────────────────────────────────────────
//  Feature flags "Jiayou Wrap Up" (récap annuel partageable). MODIFIABLES EN OTA
//  — aucun rebuild requis (la capture native view-shot est déjà embarquée).
//
//   • WRAPPED_ENABLED        : master. Entrée permanente dans le Profil + partage.
//   • WRAPPED_BANNER_ENABLED : bannière saisonnière en haut du Home. Mets à false
//                              (par OTA) quand la période fin d'année est passée.
// ─────────────────────────────────────────────────────────────────────────────
export const WRAPPED_ENABLED = true;
export const WRAPPED_BANNER_ENABLED = false;

// La bannière Home s'affiche-t-elle ? (master + flag bannière)
export function wrappedBannerVisible() {
  return WRAPPED_ENABLED && WRAPPED_BANNER_ENABLED;
}
