import { sendNotification, setVapidDetails } from 'web-push';

setVapidDetails(
  process.env.VAPID_EMAIL,
  process.env.VAPID_PUBLIC_KEY,
  process.env.VAPID_PRIVATE_KEY
);

export async function sendPushNotification(subscription, payload) {
  try {
    await sendNotification(subscription, JSON.stringify(payload));
  } catch (err) {
    console.error('[push] Failed to send:', err.statusCode, err.message);
  }
}
