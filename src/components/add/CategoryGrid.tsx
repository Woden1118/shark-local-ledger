import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Category } from '../../types';
import { Colors } from '../../constants/theme';
import { useBookkeeping } from '../../context/BookkeepingContext';

interface CategoryGridProps {
  categories: Category[];
  selectedCategoryId: string;
  onSelectCategory: (category: Category) => void;
}

export const CategoryGrid: React.FC<CategoryGridProps> = ({
  categories,
  selectedCategoryId,
  onSelectCategory,
}) => {
  const { triggerHaptic } = useBookkeeping();

  const handlePress = (cat: Category) => {
    triggerHaptic('selection');
    onSelectCategory(cat);
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.contentContainer}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.grid}>
        {categories.map((cat) => {
          const isSelected = cat.id === selectedCategoryId;
          return (
            <TouchableOpacity
              key={cat.id}
              style={styles.itemWrapper}
              activeOpacity={0.7}
              onPress={() => handlePress(cat)}
            >
              <View
                style={[
                  styles.iconCircle,
                  isSelected && styles.iconCircleActive,
                ]}
              >
                <Ionicons
                  name={(cat.icon || 'pricetag-outline') as any}
                  size={24}
                  color={isSelected ? Colors.textDark : '#555555'}
                />
              </View>
              <Text
                style={[
                  styles.nameLabel,
                  isSelected && styles.nameLabelActive,
                ]}
              >
                {cat.name}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  contentContainer: {
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
  },
  itemWrapper: {
    width: '25%', // 4 columns exactly
    alignItems: 'center',
    marginBottom: 16,
  },
  iconCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  iconCircleActive: {
    backgroundColor: Colors.primaryYellow,
    shadowColor: Colors.primaryYellowDark,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.4,
    shadowRadius: 4,
    elevation: 3,
  },
  nameLabel: {
    fontSize: 12,
    color: '#666666',
    fontWeight: '500',
  },
  nameLabelActive: {
    color: Colors.textDark,
    fontWeight: '700',
  },
});
