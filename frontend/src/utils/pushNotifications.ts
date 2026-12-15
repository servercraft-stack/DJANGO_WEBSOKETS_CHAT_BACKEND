import api from '../api/client';

/**
 * Converts a VAPID public key from base64url to a Uint8Array
 * for use with the Push API.
 */
function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/**
 * Checks if the browser supports service workers and push notifications.
 */
export function isPushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

/**
 * Gets the current notification permission state.
 */
export function getNotificationPermission(): NotificationPermission | 'unavailable' {
  if (!isPushSupported()) return 'unavailable';
  return Notification.permission;
}

/**
 * Registers the service worker and subscribes to web push notifications.
 * Should be called after user login.
 *
 * Steps:
 * 1. Register service worker
 * 2. Request notification permission
 * 3. Get VAPID public key from backend
 * 4. Subscribe to push manager
 * 5. Send subscription to backend
 */
export async function registerPushSubscription(): Promise<boolean> {
  if (!isPushSupported()) {
    console.log('[Push] Browser does not support push notifications');
    return false;
  }

  try {
    // 1. Register service worker
    const registration = await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
    });
    console.log('[Push] Service worker registered', registration.scope);

    // Wait for the service worker to be ready
    await navigator.serviceWorker.ready;

    // 2. Check/request notification permission
    if (Notification.permission === 'default') {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        console.log('[Push] Notification permission denied');
        return false;
      }
    } else if (Notification.permission === 'denied') {
      console.log('[Push] Notification permission previously denied');
      return false;
    }

    // 3. Get VAPID public key from backend
    const { data } = await api.get('/v1/notifications/web-push/vapid-key/');
    const publicKey = data?.data?.public_key;
    if (!publicKey) {
      console.log('[Push] VAPID public key not configured on server');
      return false;
    }

    // 4. Subscribe to push manager
    const applicationServerKey = urlBase64ToUint8Array(publicKey);
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: applicationServerKey as unknown as BufferSource,
    });

    const sub = subscription.toJSON();
    if (!sub.endpoint || !sub.keys) {
      console.log('[Push] Invalid subscription object');
      return false;
    }

    // 5. Send subscription to backend
    await api.post('/v1/notifications/web-push/subscribe/', {
      endpoint: sub.endpoint,
      p256dh_key: sub.keys.p256dh || '',
      auth_key: sub.keys.auth || '',
    });

    console.log('[Push] Subscription registered with backend');
    return true;
  } catch (err) {
    console.error('[Push] Failed to register push subscription:', err);
    return false;
  }
}

/**
 * Unsubscribes from web push notifications.
 * Should be called on logout.
 */
export async function unregisterPushSubscription(): Promise<void> {
  if (!isPushSupported()) return;

  try {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();

    if (subscription) {
      // Notify backend to remove the subscription
      await api.delete('/v1/notifications/web-push/unsubscribe/', {
        data: { endpoint: subscription.endpoint },
      }).catch(() => {
        // Best effort — subscription may already be removed
      });

      // Unsubscribe from push manager
      await subscription.unsubscribe();
      console.log('[Push] Unsubscribed from push notifications');
    }
  } catch (err) {
    console.error('[Push] Failed to unregister push subscription:', err);
  }
}
