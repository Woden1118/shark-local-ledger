import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BookkeepingProvider } from './src/context/BookkeepingContext';
import { TabBar, TabType } from './src/components/common/TabBar';
import { HomeScreen } from './src/screens/HomeScreen';
import { ChartsScreen } from './src/screens/ChartsScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { AddTransactionModal } from './src/components/add/AddTransactionModal';

function MainApp() {
  const [activeTab, setActiveTab] = useState<TabType>('home');

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />

      {/* Screen Views */}
      <View style={styles.screenContent}>
        {activeTab === 'home' && (
          <HomeScreen onOpenSettings={() => setActiveTab('settings')} />
        )}
        {activeTab === 'charts' && <ChartsScreen />}
        {activeTab === 'settings' && <SettingsScreen />}
      </View>

      {/* Floating Add Modal */}
      <AddTransactionModal />

      {/* Shark Bottom Navigation */}
      <TabBar activeTab={activeTab} onTabChange={setActiveTab} />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <BookkeepingProvider>
        <MainApp />
      </BookkeepingProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F6F7F9',
  },
  screenContent: {
    flex: 1,
  },
});
