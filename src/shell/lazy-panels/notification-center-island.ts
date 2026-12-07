import '../desktop-shell/styles/desktop/notification-center-bundle.css';
export function mountNotificationCenterStyles(): HTMLElement | null {
  if (typeof document === 'undefined')
    return null; return document.getElementById('notification-center-panel');
}
