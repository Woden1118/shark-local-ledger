import React from 'react';
import { router } from 'expo-router';
import { HomeScreen } from '../../screens/HomeScreen';

export default function HomeRoute() {
  return <HomeScreen onOpenSettings={() => router.push('/settings')} />;
}
