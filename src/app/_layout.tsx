import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AppearanceRuntime } from '../components/features/AppearanceRuntime';
import { PrivacyGate } from '../components/features/Privacy';
import { BookkeepingProvider } from '../context/BookkeepingContext';
import { prepareDatabase } from '../database/db';
import { AppDialogHost } from '../components/common/AppDialog';
import { PwaRuntime } from '../components/common/PwaSupport';

/**
 * App-wide providers belong above the route tree so every screen and the
 * existing provider-backed add transaction modal share one store.
 */
export default function RootLayout() {
  const [databaseReady, setDatabaseReady] = useState(false);
  const [databaseError, setDatabaseError] = useState(false);
  const [startupAttempt, setStartupAttempt] = useState(0);

  useEffect(() => {
    let active = true;

    prepareDatabase()
      .then(() => {
        if (active) setDatabaseReady(true);
      })
      .catch((error) => {
        console.error('Failed to prepare bookkeeping database:', error);
        if (active) setDatabaseError(true);
      });

    return () => {
      active = false;
    };
  }, [startupAttempt]);

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <PwaRuntime />
      {databaseReady ? (
        <BookkeepingProvider>
          <AppearanceRuntime />
          <PrivacyGate><Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(tabs)" />
          </Stack></PrivacyGate>
        </BookkeepingProvider>
      ) : (
        <View style={styles.loading}>
          {databaseError ? <>
            <Text style={styles.errorTitle}>暂时无法读取本机账本</Text>
            <Text style={styles.errorMessage}>请检查浏览器是否允许网站存储，再点击重试。保留网站数据，以免丢失账单。</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="重新读取账本" style={styles.retry} onPress={() => {
              setDatabaseError(false);
              setStartupAttempt(attempt => attempt + 1);
            }}><Text>重新读取账本</Text></TouchableOpacity>
          </> : <ActivityIndicator size="large" color="#1677FF" />}
        </View>
      )}
      <AppDialogHost />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F5F7FA',
    padding: 24,
  },
  errorTitle: { fontSize: 18, fontWeight: '700', marginBottom: 12 },
  errorMessage: { fontSize: 14, lineHeight: 22, maxWidth: 400 },
  retry: { backgroundColor: '#FFDA44', padding: 16, borderRadius: 10, marginTop: 20 },
});
