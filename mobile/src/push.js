// Web (et fallback) : pas de push natif ; le web garde son propre web-push (VAPID).
export async function pushState() { return 'unavailable'; }
export async function registerForPush() { return null; }
export function configureNotificationHandler() {}
export function addNotificationResponseListener() { return () => {}; }
