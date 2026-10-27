import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Tabs, router, usePathname } from 'expo-router';
import { AddTransactionModal } from '../../components/add/AddTransactionModal';
import { TabBar, TabType } from '../../components/common/TabBar';

const routeForTab: Record<TabType, string> = {
  home: '/',
  charts: '/charts',
  books: '/books',
  settings: '/settings',
};

function activeTabForPath(pathname: string): TabType {
  if (pathname === '/charts' || pathname.endsWith('/charts')) return 'charts';
  if (pathname === '/books' || pathname.endsWith('/books')) return 'books';
  if (pathname === '/settings' || pathname.endsWith('/settings')) return 'settings';
  return 'home';
}

export default function TabsLayout() {
  const pathname = usePathname();
  const activeTab = useMemo(() => activeTabForPath(pathname), [pathname]);

  const handleTabChange = (tab: TabType) => {
    const destination = routeForTab[tab];
    if (destination !== pathname) {
      router.replace(destination);
    }
  };

  return (
    <View style={styles.container}>
      <Tabs
        screenOptions={{
          headerShown: false,
          // The app uses the existing Shark-style bar, including its center
          // add button. The native Tabs navigator still provides route state
          // and native back behavior while its visual bar stays hidden.
          tabBarStyle: { display: 'none' },
        }}
      >
        <Tabs.Screen name="index" options={{ title: '明细' }} />
        <Tabs.Screen name="charts" options={{ title: '图表' }} />
        <Tabs.Screen name="books" options={{ title: '账本' }} />
        <Tabs.Screen name="settings" options={{ title: '我的' }} />
      </Tabs>

      <AddTransactionModal />
      <TabBar activeTab={activeTab} onTabChange={handleTabChange} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    minHeight: 0,
    backgroundColor: '#F6F7F9',
  },
});
