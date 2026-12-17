import React from 'react';
import { StyleSheet, View } from 'react-native';

export interface VoiceWaveIconProps {
  size?: number;
  color?: string;
  active?: boolean;
  testID?: string;
}

const IDLE_RATIOS = [0.42, 0.94, 0.68, 0.36];
const ACTIVE_RATIOS = [0.62, 1.0, 0.78, 0.5];

/**
 * Crisp geometric soundwave icon (inspired by minimalist bookkeeping & voice apps).
 * Built with pure React Native views for zero webfont flash and uniform stroke weight on 1x/2x/3x screens.
 */
export const VoiceWaveIcon: React.FC<VoiceWaveIconProps> = ({
  size = 16,
  color = '#222222',
  active = false,
  testID = 'voice-wave-icon',
}) => {
  const ratios = active ? ACTIVE_RATIOS : IDLE_RATIOS;
  const barWidth = Math.max(1.5, Math.round(size * 0.115 * 10) / 10);
  const gap = Math.max(1.8, Math.round(size * 0.13 * 10) / 10);

  return (
    <View
      testID={testID}
      style={[styles.container, { height: size, gap }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {ratios.map((ratio, index) => {
        const barHeight = Math.max(barWidth * 2, Math.round(size * ratio * 10) / 10);
        return (
          <View
            key={index}
            style={{
              width: barWidth,
              height: barHeight,
              borderRadius: barWidth,
              backgroundColor: color,
            }}
          />
        );
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
