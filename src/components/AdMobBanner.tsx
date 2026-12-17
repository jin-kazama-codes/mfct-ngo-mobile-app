import React, { useEffect, useState } from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import { BannerAd, BannerAdSize, TestIds } from 'react-native-google-mobile-ads';
import { initMobileAds } from '../lib/mobileAdsInit';

interface AdMobBannerProps {
  /** Override ad unit ID; defaults to EXPO_PUBLIC_ADMOB_BANNER_ID in production. */
  unitId?: string;
  /** Optional container style applied around the banner wrapper. */
  style?: StyleProp<ViewStyle>;
}

const DEFAULT_PROD_BANNER_ID =
  process.env.EXPO_PUBLIC_ADMOB_BANNER_ID || 'ca-app-pub-9950098479644890/8641850181';
const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 5000;

/**
 * Reusable Google AdMob adaptive banner component for native mobile screens.
 * Waits for SDK initialization, uses Google's test ad unit in dev builds,
 * collapses if an ad fails to load, and retries briefly on transient failures.
 */
export function AdMobBanner({ unitId, style }: AdMobBannerProps) {
  const [sdkReady, setSdkReady] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const isDevBuild = __DEV__;
  const resolvedUnitId = isDevBuild
    ? TestIds.ADAPTIVE_BANNER
    : unitId || DEFAULT_PROD_BANNER_ID;

  useEffect(() => {
    let active = true;
    initMobileAds().finally(() => {
      if (active) setSdkReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hasFailed || retryCount >= MAX_RETRIES) return;
    const timer = setTimeout(() => {
      setHasFailed(false);
      setIsLoaded(false);
      setRetryCount((prev) => prev + 1);
    }, RETRY_DELAY_MS);
    return () => clearTimeout(timer);
  }, [hasFailed, retryCount]);

  if (!sdkReady || !resolvedUnitId || hasFailed) {
    return null;
  }

  return (
    <View
      style={[
        { alignItems: 'center', width: '100%', marginVertical: 10 },
        style,
        !isLoaded && { height: 0, marginVertical: 0, opacity: 0, overflow: 'hidden' },
      ]}
    >
      <BannerAd
        key={`${resolvedUnitId}-${retryCount}`}
        unitId={resolvedUnitId}
        size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
        requestOptions={{
          requestNonPersonalizedAdsOnly: false,
        }}
        onAdLoaded={() => {
          setIsLoaded(true);
        }}
        onAdFailedToLoad={(error) => {
          if (__DEV__) {
            console.warn('AdMob banner failed to load:', error.message);
          }
          setIsLoaded(false);
          setHasFailed(true);
        }}
      />
    </View>
  );
}

export default AdMobBanner;
