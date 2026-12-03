import React from 'react';
import { StyleProp, ViewStyle } from 'react-native';

interface AdMobBannerProps {
  unitId?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Web stub: AdMob native banners are not rendered on web builds.
 */
export function AdMobBanner(_props: AdMobBannerProps) {
  return null;
}

export default AdMobBanner;
