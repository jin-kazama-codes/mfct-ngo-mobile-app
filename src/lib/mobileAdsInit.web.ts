/**
 * No-op on web builds where the native Google Mobile Ads SDK is unavailable.
 */
export function initMobileAds(): Promise<void> {
  return Promise.resolve();
}
