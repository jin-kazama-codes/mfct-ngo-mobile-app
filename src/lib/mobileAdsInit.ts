import mobileAds from 'react-native-google-mobile-ads';

let initPromise: Promise<unknown> | null = null;

/**
 * Initializes the Google Mobile Ads SDK once per app session.
 */
export function initMobileAds(): Promise<unknown> {
  if (!initPromise) {
    initPromise = mobileAds()
      .initialize()
      .catch((err) => {
        if (__DEV__) {
          console.warn('Google Mobile Ads init error:', err);
        }
      });
  }
  return initPromise;
}
