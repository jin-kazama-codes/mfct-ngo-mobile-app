import { AdEventType, InterstitialAd, TestIds } from 'react-native-google-mobile-ads';
import { initMobileAds } from './mobileAdsInit';

const DEFAULT_PROD_INTERSTITIAL_ID =
  process.env.EXPO_PUBLIC_ADMOB_INTERSTITIAL_ID || 'ca-app-pub-9950098479644890/8976944371';

const COOLDOWN_MS = 90_000;
const RETRY_DELAY_MS = 10_000;
const MAX_RETRIES = 2;

let interstitial: InterstitialAd | null = null;
let isLoaded = false;
let isLoading = false;
let isShowing = false;
let lastShownAt = 0;
let retryCount = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let unsubscribeListeners: Array<() => void> = [];
let pendingOnDone: (() => void) | null = null;

function getUnitId(): string {
  return __DEV__ ? TestIds.INTERSTITIAL : DEFAULT_PROD_INTERSTITIAL_ID;
}

function clearListeners() {
  for (const unsub of unsubscribeListeners) {
    try {
      unsub();
    } catch {
      // ignore cleanup errors
    }
  }
  unsubscribeListeners = [];
}

function flushPendingOnDone() {
  const cb = pendingOnDone;
  pendingOnDone = null;
  if (cb) {
    try {
      cb();
    } catch (err) {
      if (__DEV__) {
        console.warn('Interstitial onDone callback error:', err);
      }
    }
  }
}

/**
 * Preloads a Google AdMob interstitial ad in the background so it is ready
 * to display without blocking navigation or user actions.
 */
export async function preloadInterstitialAd(): Promise<void> {
  if (isLoaded || isLoading || isShowing) return;

  const unitId = getUnitId();
  if (!unitId) return;

  isLoading = true;

  try {
    await initMobileAds();

    clearListeners();
    const ad = InterstitialAd.createForAdRequest(unitId, {
      requestNonPersonalizedAdsOnly: false,
    });
    interstitial = ad;

    const unsubLoaded = ad.addAdEventListener(AdEventType.LOADED, () => {
      isLoaded = true;
      isLoading = false;
      retryCount = 0;
    });

    const unsubClosed = ad.addAdEventListener(AdEventType.CLOSED, () => {
      isLoaded = false;
      isShowing = false;
      lastShownAt = Date.now();
      clearListeners();
      interstitial = null;
      flushPendingOnDone();
      void preloadInterstitialAd();
    });

    const unsubError = ad.addAdEventListener(AdEventType.ERROR, (error) => {
      if (__DEV__) {
        console.warn('AdMob interstitial failed to load:', error?.message || error);
      }
      isLoaded = false;
      isLoading = false;
      isShowing = false;
      clearListeners();
      interstitial = null;
      flushPendingOnDone();

      if (retryCount < MAX_RETRIES) {
        retryCount += 1;
        if (retryTimer) clearTimeout(retryTimer);
        retryTimer = setTimeout(() => {
          retryTimer = null;
          void preloadInterstitialAd();
        }, RETRY_DELAY_MS);
      }
    });

    unsubscribeListeners = [unsubLoaded, unsubClosed, unsubError];
    ad.load();
  } catch (err) {
    if (__DEV__) {
      console.warn('AdMob interstitial init/load error:', err);
    }
    isLoaded = false;
    isLoading = false;
    clearListeners();
    interstitial = null;
  }
}

/**
 * Shows the preloaded interstitial ad if ready and outside the cooldown window.
 * Always invokes `onDone` (either after the user closes the ad, or immediately
 * if the ad is not ready or on cooldown) so navigation is never blocked.
 */
export function showInterstitialAd(onDone?: () => void): boolean {
  const inCooldown = lastShownAt > 0 && Date.now() - lastShownAt < COOLDOWN_MS;

  if (!isLoaded || !interstitial || isShowing || inCooldown) {
    if (!isLoaded && !isLoading && !isShowing) {
      void preloadInterstitialAd();
    }
    onDone?.();
    return false;
  }

  isShowing = true;
  pendingOnDone = onDone ?? null;

  try {
    const maybePromise = interstitial.show() as unknown as Promise<void> | undefined;
    if (maybePromise && typeof maybePromise.catch === 'function') {
      maybePromise.catch((err) => {
        if (__DEV__) {
          console.warn('AdMob interstitial show error:', err);
        }
        isLoaded = false;
        isShowing = false;
        clearListeners();
        interstitial = null;
        flushPendingOnDone();
        void preloadInterstitialAd();
      });
    }
    return true;
  } catch (err) {
    if (__DEV__) {
      console.warn('AdMob interstitial show threw:', err);
    }
    isLoaded = false;
    isShowing = false;
    clearListeners();
    interstitial = null;
    flushPendingOnDone();
    void preloadInterstitialAd();
    return false;
  }
}
