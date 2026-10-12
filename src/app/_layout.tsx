import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Stack } from 'expo-router';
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

  useEffect(() => {
    let active = true;

    prepareDatabase()
      .then(() => {
        if (active) setDatabaseReady(true);
      })
      .catch((error) => {
        console.error('Failed to prepare bookkeeping database:', error);
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <SafeAreaProvider>
      <PwaRuntime />
      {databaseReady ? (
        <BookkeepingProvider>
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="(tabs)" />
          </Stack>
        </BookkeepingProvider>
      ) : (
        <View style={styles.loading}>
          <ActivityIndicator size="large" color="#1677FF" />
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
  },
});
