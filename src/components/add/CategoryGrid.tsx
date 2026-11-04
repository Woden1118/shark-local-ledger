import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  useWindowDimensions,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Category } from '../../types';
import { Colors } from '../../constants/theme';
import { useBookkeeping } from '../../context/BookkeepingContext';

interface CategoryGridProps {
  categories: Category[];
  selectedCategoryId: string;
  onSelectCategory: (category: Category) => void;
  onOpenSettings: () => void;
  searching?: boolean;
  scrollEnabled?: boolean;
}

export const CategoryGrid: React.FC<CategoryGridProps> = ({
  categories,
  selectedCategoryId,
  onSelectCategory,
  onOpenSettings,
  searching = false,
  scrollEnabled = true,
}) => {
  const { height, width } = useWindowDimensions();
  const compact = height < 480 && width > height;
  const { triggerHaptic } = useBookkeeping();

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
          <TouchableOpacity style={[styles.itemWrapper, compact && { marginBottom: 8 }]} activeOpacity={0.7}
            onPress={() => { triggerHaptic('selection'); onOpenSettings(); }}
            accessibilityRole="button" accessibilityLabel="分类列表设置" testID="category-grid-settings">
            <View style={[styles.iconCircle, compact && styles.compactCircle, styles.settingsCircle]}>
              <Ionicons name="settings-outline" size={24} color="#8B6B11" />
            </View>
            <Text style={[styles.nameLabel, styles.settingsLabel]}>分类设置</Text>
          </TouchableOpacity>
        </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#FFFFFF',
  },
  scrollable: { flex: 1 },
  expanded: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  contentContainer: {
    paddingVertical: 16,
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
  compactCircle: { width: 36, height: 36, borderRadius: 18, marginBottom: 3 },
  settingsCircle: { backgroundColor: '#FFF7D8', borderWidth: 1, borderColor: '#F0D778' },
  settingsLabel: { color: '#8B6B11', fontWeight: '600' },
  nameLabel: {
    fontSize: 12,
    color: '#666666',
    fontWeight: '500',
  },
  nameLabelActive: {
    color: Colors.textDark,
    fontWeight: '700',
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
    fontWeight: '600',
    color: Colors.textRegular,
  },
  emptySubtitle: {
    marginTop: 4,
    fontSize: 12,
    color: Colors.textMuted,
  },
});
