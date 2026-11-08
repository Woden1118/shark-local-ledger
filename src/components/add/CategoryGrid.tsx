import { useEntryDimensions } from '../../hooks/useEntryDimensions';
import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Category } from '../../types';
import { Typography, Colors } from '../../constants/theme';
import { useBookkeeping } from '../../context/BookkeepingContext';

interface CategoryGridProps {
  categories: Category[];
  selectedCategoryId: string;
  onSelectCategory: (category: Category) => void;
  onOpenSettings: () => void;
  searching?: boolean;
  scrollEnabled?: boolean;
  settingsLabel?: string;
  settingsAccessibilityLabel?: string;
  settingsIcon?: React.ComponentProps<typeof Ionicons>['name'];
}

export const CategoryGrid = React.memo(function CategoryGrid({
  categories,
  selectedCategoryId,
  onSelectCategory,
  onOpenSettings,
  searching = false,
  scrollEnabled = true,
  settingsLabel = '设置', settingsAccessibilityLabel = '分类列表设置', settingsIcon = 'settings-outline',
}: CategoryGridProps) {
  const { height, width } = useEntryDimensions();
  const compact = height < 480 && width > height;
  const { triggerHaptic, preferences } = useBookkeeping();

  const handlePress = (cat: Category) => {
    triggerHaptic('selection');
    onSelectCategory(cat);
  };

  return (
    <ScrollView
      style={[styles.container, scrollEnabled ? styles.scrollable : styles.expanded]}
      contentContainerStyle={[styles.contentContainer, compact && { paddingVertical: 6 }]}
      showsVerticalScrollIndicator={false}
      scrollEnabled={scrollEnabled}
      nestedScrollEnabled
      keyboardShouldPersistTaps="handled"
    >
      {categories.length === 0 ? (
        <View style={styles.emptyState}>
          <Ionicons name="folder-open-outline" size={28} color={Colors.textMuted} />
          <Text style={styles.emptyTitle}>{searching ? '没有匹配的分类' : '暂无可用分类'}</Text>
          <Text style={styles.emptySubtitle}>{searching ? '换个关键词，或进入分类设置' : '点击下方“分类设置”添加分类'}</Text>
        </View>
      ) : null}
        <View style={styles.grid}>
          {categories.map((cat) => {
          const isSelected = cat.id === selectedCategoryId;
          return (
            <TouchableOpacity
              key={cat.id}
              style={[styles.itemWrapper, compact && { marginBottom: 8 }]}
              activeOpacity={0.7}
              onPress={() => handlePress(cat)}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`分类 ${cat.name}`}
            >
              <View
                style={[
                  styles.iconCircle,
                  compact && styles.compactCircle,
                  isSelected && { backgroundColor: preferences?.accent || Colors.primaryYellow },
                ]}
              >
                <Ionicons
                  name={(cat.icon || 'pricetag-outline') as any}
                  size={28}
                  color={isSelected ? Colors.textDark : Colors.textRegular}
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
          <TouchableOpacity style={[styles.itemWrapper, compact && { marginBottom: 8 }]} activeOpacity={0.7}
            onPress={() => { triggerHaptic('selection'); onOpenSettings(); }}
            accessibilityRole="button" accessibilityLabel={settingsAccessibilityLabel} testID="category-grid-settings">
            <View style={[styles.iconCircle, compact && styles.compactCircle]}>
              <Ionicons name={settingsIcon} size={28} color="#555555" />
            </View>
            <Text style={styles.nameLabel}>{settingsLabel}</Text>
          </TouchableOpacity>
        </View>
    </ScrollView>
  );
});

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#FFFFFF',
  },
  scrollable: { flex: 1 },
  expanded: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  contentContainer: {
    paddingVertical: 20,
    paddingHorizontal: 12,
    flexGrow: 1,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
  },
  itemWrapper: {
    width: '25%', // 4 columns exactly
    alignItems: 'center',
    marginBottom: 20,
  },
  iconCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#F5F5F5',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  compactCircle: { width: 36, height: 36, borderRadius: 18, marginBottom: 3 },
  nameLabel: {
    ...Typography.label,
    color: Colors.textRegular,
    fontWeight: '400',
  },
  nameLabelActive: {
    color: Colors.textDark,
    fontWeight: '400',
  },
  emptyState: {
    flex: 1,
    minHeight: 140,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  emptyTitle: {
    marginTop: 10,
    fontSize: 14,
    fontWeight: '500',
    color: Colors.textRegular,
  },
  emptySubtitle: {
    marginTop: 4,
    fontSize: 12,
    color: Colors.textMuted,
  },
});
