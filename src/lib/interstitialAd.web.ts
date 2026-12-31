/**
 * Web stub: AdMob interstitial ads are not supported on web.
 */
export async function preloadInterstitialAd(): Promise<void> {
  // No-op on web
}

export function showInterstitialAd(onDone?: () => void): boolean {
  onDone?.();
  return false;
}
