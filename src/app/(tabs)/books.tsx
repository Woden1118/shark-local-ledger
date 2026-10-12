import React from 'react';
import { router } from 'expo-router';
import { BooksScreen } from '../../screens/BooksScreen';

export default function BooksRoute() {
  return <BooksScreen onOpenDetails={() => router.replace('/')} />;
}
