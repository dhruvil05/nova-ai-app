/** Loads expo-notifications when first needed. In its own file so tests can put a stand-in here. */
export const loadNotifications = () => import('expo-notifications');
