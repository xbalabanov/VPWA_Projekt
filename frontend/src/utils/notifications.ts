// Zobrazí systémovú notifikáciu. V nainštalovanej PWA stránku riadi service worker
// a niektoré prehliadače (Chrome na Androide, časť Safari) vtedy `new Notification()`
// nepovolia (TypeError: Illegal constructor). Vtedy ju ukážeme cez service worker.
// https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerRegistration/showNotification
// Vráti false, ak sa notifikácia nedala zobraziť; onClick funguje iba pri `new Notification()`.
export async function showSystemNotification(
  title: string,
  options: NotificationOptions,
  onClick?: () => void,
): Promise<boolean> {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return false;
  try {
    const notification = new Notification(title, options);
    if (onClick) {
      notification.onclick = () => {
        window.focus();
        onClick();
        notification.close();
      };
    }
    return true;
  } catch {
    if (!('serviceWorker' in navigator)) return false;
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration) return false;
      await registration.showNotification(title, options);
      return true;
    } catch {
      return false;
    }
  }
}
