import React from 'react';
import { ChartsScreen } from '../../screens/ChartsScreen';
import { useBookkeeping } from '../../context/BookkeepingContext';

export default function ChartsRoute() {
  const { currentYear, currentMonth } = useBookkeeping();
  return <ChartsScreen key={`${currentYear}-${currentMonth}`} />;
}
