import React, { useState } from 'react';
import { Platform, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle, StyleProp } from 'react-native';
import { Colors, Layout } from '../../constants/theme';

type FormInputProps = TextInputProps & {
  ref?: React.Ref<TextInput>;
  containerStyle?: StyleProp<ViewStyle>;
  variant?: 'text' | 'amount' | 'pin';
  accent?: string;
  error?: boolean;
  compact?: boolean;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  suffix?: string;
};

/** Shared field chrome keeps text, currency and action controls on one grid. */
export function FormInput({ ref, containerStyle, style, variant = 'text', accent = Colors.primaryYellowDark,
  error = false, compact = false, leading, trailing, suffix, multiline = false, editable = true,
  onFocus, onBlur, ...props }: FormInputProps) {
  const [focused, setFocused] = useState(false);
  return <View style={[styles.frame, multiline && styles.multilineFrame, containerStyle,
    focused && editable && { borderColor: accent },
    error && styles.error, !editable && styles.disabled]}>
    {leading}
    {variant === 'amount' ? <Text style={styles.unit} accessible={false}>¥</Text> : null}
    <TextInput {...props} ref={ref} multiline={multiline} editable={editable}
      placeholderTextColor={props.placeholderTextColor ?? '#92979E'} selectionColor={props.selectionColor ?? accent}
      underlineColorAndroid="transparent"
      keyboardType={props.keyboardType ?? (variant === 'amount' ? 'decimal-pad' : variant === 'pin' ? 'number-pad' : 'default')}
      accessibilityState={{ ...props.accessibilityState, disabled: !editable }}
      style={[styles.input, compact && styles.compact, multiline && styles.multiline,
        variant === 'amount' && styles.amount, variant === 'pin' && styles.pin, style,
        !editable && styles.disabledText]}
      onFocus={event => { setFocused(true); onFocus?.(event); }}
      onBlur={event => { setFocused(false); onBlur?.(event); }} />
    {suffix ? <Text style={styles.unit} accessible={false}>{suffix}</Text> : null}
    {trailing}
  </View>;
}

const styles = StyleSheet.create({
  frame: { minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12,
    borderWidth: 1, borderColor: Colors.borderRegular, borderRadius: Layout.controlRadius, backgroundColor: Colors.background },
  input: { flex: 1, minWidth: 0, minHeight: Layout.touch, paddingHorizontal: 0, paddingVertical: 10,
    fontSize: 16, lineHeight: 24, color: Colors.textDark, textAlignVertical: 'center',
    ...(Platform?.OS === 'web' ? { outlineStyle: 'none' as const } : {}) },
  compact: { minHeight: 40, paddingVertical: 8 },
  multilineFrame: { alignItems: 'flex-start' },
  multiline: { minHeight: 140, textAlignVertical: 'top' },
  amount: { textAlign: 'right', fontWeight: '500', fontVariant: ['tabular-nums'] },
  pin: { textAlign: 'center', fontSize: 20, letterSpacing: 5, fontVariant: ['tabular-nums'] },
  unit: { flexShrink: 0, fontSize: 16, lineHeight: 24, color: Colors.textRegular, fontWeight: '500' },
  error: { borderColor: '#C93B3B', backgroundColor: '#FFF5F4' },
  disabled: { backgroundColor: '#ECEEF1', borderColor: '#E1E4E8' },
  disabledText: { color: Colors.textSecondary },
});
