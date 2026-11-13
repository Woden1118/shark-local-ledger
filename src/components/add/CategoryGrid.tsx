import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useEntryDimensions } from '../../hooks/useEntryDimensions';
import {
  Animated,
  GestureResponderEvent,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Category } from '../../types';
import { Colors, Typography } from '../../constants/theme';
import { useBookkeeping } from '../../context/BookkeepingContext';
import { Alert } from '../common/AppDialog';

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

const COLUMNS = 4;
const SCROLL_EDGE = 48;

interface CategoryDrag {
  category: Category;
  originalIndex: number;
  originalOrder: Category[];
  order: Category[];
  startX: number;
  startY: number;
  pageX: number;
  pageY: number;
  startScroll: number;
}

export const CategoryGrid: React.FC<CategoryGridProps> = ({
  categories,
  selectedCategoryId,
  onSelectCategory,
  onOpenSettings,
  searching = false,
  scrollEnabled = true,
  settingsLabel = '设置',
  settingsAccessibilityLabel = '分类列表设置',
  settingsIcon = 'settings-outline',
}) => {
  const { height, width } = useEntryDimensions();
  const compact = height < 480 && width > height;
  const rowHeight = compact ? 70 : 100;
  const verticalPadding = compact ? 6 : 20;
  const { triggerHaptic, reorderCategories, preferences } = useBookkeeping();
  const scrollRef = useRef<ScrollView>(null);
  const viewportRef = useRef<View>(null);
  const viewport = useRef({ top: 0, height: 0 });
  const scrollOffset = useRef(0);
  const drag = useRef<CategoryDrag | null>(null);
  const captured = useRef(false);
  const suppressPress = useRef(false);
  const [translation] = useState(() => new Animated.ValueXY());
  const [gridWidth, setGridWidth] = useState(0);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [previewOrder, setPreviewOrder] = useState<Category[] | null>(null);

  const moveDrag = useCallback((pageX: number, pageY: number) => {
    const current = drag.current;
    if (!current || !gridWidth) return;
    current.pageX = pageX;
    current.pageY = pageY;
    const dx = pageX - current.startX;
    const dy = pageY - current.startY + scrollOffset.current - current.startScroll;
    translation.setValue({ x: dx, y: dy });

    const columnWidth = gridWidth / COLUMNS;
    const column = Math.max(0, Math.min(COLUMNS - 1,
      Math.floor(((current.originalIndex % COLUMNS) + 0.5) + dx / columnWidth)));
    const row = Math.max(0, Math.min(Math.ceil(current.order.length / COLUMNS) - 1,
      Math.floor(Math.floor(current.originalIndex / COLUMNS) + 0.5 + dy / rowHeight)));
    const target = Math.min(current.order.length - 1, row * COLUMNS + column);
    const previous = current.order.findIndex((category) => category.id === current.category.id);
    if (target !== previous) {
      const next = [...current.order];
      next.splice(previous, 1);
      next.splice(target, 0, current.category);
      current.order = next;
      setPreviewOrder(next);
      triggerHaptic('selection');
    }
  }, [gridWidth, translation, triggerHaptic, rowHeight]);

  const finishDrag = (save: boolean) => {
    const current = drag.current;
    if (!current) return;
    drag.current = null;
    captured.current = false;
    setDraggedId(null);
    setPreviewOrder(null);
    translation.setValue({ x: 0, y: 0 });
    if (save && current.order.some((category, index) => category.id !== current.originalOrder[index].id)) {
      try {
        reorderCategories(current.category.type, current.order.map((category) => category.id));
        triggerHaptic('success');
      } catch (error) {
        Alert.alert('排序未保存', error instanceof Error ? error.message : '请稍后重试。');
      }
    }
  };

  const startDrag = (category: Category, index: number, event: GestureResponderEvent) => {
    if (!gridWidth || categories.length < 2) return;
    const { pageX, pageY } = event.nativeEvent;
    suppressPress.current = true;
    captured.current = false;
    drag.current = {
      category, originalIndex: index, originalOrder: categories, order: [...categories],
      startX: pageX, startY: pageY, pageX, pageY, startScroll: scrollOffset.current,
    };
    viewportRef.current?.measureInWindow((_x, y, _width, height) => {
      viewport.current = { top: y, height };
    });
    setDraggedId(category.id);
    setPreviewOrder(categories);
    triggerHaptic('impact');
  };

  // Continue scrolling even while the finger pauses near an edge.
  useEffect(() => {
    if (!draggedId) return;
    const timer = setInterval(() => {
      const current = drag.current;
      const { top, height } = viewport.current;
      if (!current || !height || !captured.current) return;
      const relativeY = current.pageY - top;
      const step = relativeY < SCROLL_EDGE ? -10 : relativeY > height - SCROLL_EDGE ? 10 : 0;
      const maximum = Math.max(0, Math.ceil((current.order.length + 1) / COLUMNS) * rowHeight + verticalPadding * 2 - height);
      const nextOffset = Math.max(0, Math.min(maximum, scrollOffset.current + step));
      if (step && nextOffset !== scrollOffset.current) {
        scrollOffset.current = nextOffset;
        scrollRef.current?.scrollTo({ y: nextOffset, animated: false });
        moveDrag(current.pageX, current.pageY);
      }
    }, 32);
    return () => clearInterval(timer);
  }, [draggedId, moveDrag, rowHeight, verticalPadding]);

  const handlePress = (cat: Category) => {
    if (suppressPress.current) return;
    triggerHaptic('selection');
    onSelectCategory(cat);
  };

  return (
    <View style={[styles.container, !scrollEnabled && styles.expanded]}>
      {categories.length > 1 ? (
        <Text style={styles.sortHint} accessibilityLiveRegion="polite">
          {draggedId ? '拖动到目标位置，松手保存' : '长按图标可拖动排序'}
        </Text>
      ) : null}
      <View
        ref={viewportRef}
        style={styles.viewport}
        onMoveShouldSetResponderCapture={() => {
          if (!drag.current) return false;
          captured.current = true;
          return true;
        }}
        onResponderMove={(event) => {
          if (event.nativeEvent.touches.length > 1) {
            finishDrag(false);
            return;
          }
          moveDrag(event.nativeEvent.pageX, event.nativeEvent.pageY);
        }}
        onResponderGrant={(event) => moveDrag(event.nativeEvent.pageX, event.nativeEvent.pageY)}
        onResponderRelease={() => finishDrag(true)}
        onResponderTerminate={() => finishDrag(false)}
        onResponderTerminationRequest={() => false}
      >
        <ScrollView
          ref={scrollRef}
          style={styles.container}
          contentContainerStyle={[styles.contentContainer, { paddingVertical: verticalPadding }]}
          showsVerticalScrollIndicator={false}
          scrollEnabled={scrollEnabled && !draggedId}
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={16}
          onScroll={(event) => { scrollOffset.current = event.nativeEvent.contentOffset.y; }}
        >
          {categories.length === 0 ? (
            <View style={styles.emptyState}>
              <Ionicons name="folder-open-outline" size={28} color={Colors.textMuted} />
              <Text style={styles.emptyTitle}>{searching ? '没有匹配的分类' : '暂无可用分类'}</Text>
              <Text style={styles.emptySubtitle}>点击分类设置添加分类</Text>
              <TouchableOpacity onPress={onOpenSettings} accessibilityRole="button" accessibilityLabel={settingsAccessibilityLabel} testID="category-grid-settings">
                <Text style={styles.nameLabel}>{settingsLabel}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View
              style={[styles.grid, { height: Math.ceil((categories.length + 1) / COLUMNS) * rowHeight }]}
              onLayout={(event) => {
                const width = event.nativeEvent.layout.width;
                if (width !== gridWidth) {
                  finishDrag(false);
                  setGridWidth(width);
                }
              }}
            >
              {categories.map((cat, index) => {
                const isSelected = cat.id === selectedCategoryId;
                const isDragging = cat.id === draggedId;
                const position = isDragging ? index : (previewOrder || categories).findIndex((item) => item.id === cat.id);
                return (
                  <Animated.View
                    key={cat.id}
                    style={[
                      styles.itemWrapper,
                      { height: rowHeight },
                      {
                        left: `${(position % COLUMNS) * 25}%`,
                        top: Math.floor(position / COLUMNS) * rowHeight,
                      },
                      isDragging && { zIndex: 1, transform: translation.getTranslateTransform() },
                    ]}
                  >
                    <TouchableOpacity
                      style={[styles.item, isDragging && styles.itemDragging]}
                      activeOpacity={0.7}
                      delayLongPress={350}
                      onPressIn={() => { suppressPress.current = false; }}
                      onLongPress={(event) => startDrag(cat, index, event)}
                      onPressOut={() => { if (!captured.current) finishDrag(true); }}
                      onPress={() => handlePress(cat)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSelected }}
                      accessibilityLabel={`分类 ${cat.name}`}
                      accessibilityHint="长按后拖动可调整分类顺序"
                    >
                      <View
                        style={[
                          styles.iconCircle,
                          compact && styles.compactCircle,
                          isSelected && { backgroundColor: preferences.accent },
                        ]}
                      >
                        <Ionicons
                          name={(cat.icon || 'pricetag-outline') as any}
                          size={28}
                          color={isSelected ? Colors.textDark : Colors.textRegular}
                        />
                      </View>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.nameLabel,
                          isSelected && styles.nameLabelActive,
                        ]}
                      >
                        {cat.name}
                      </Text>
                    </TouchableOpacity>
                  </Animated.View>
                );
              })}
              <TouchableOpacity
                style={[styles.itemWrapper, styles.item, { height: rowHeight, left: `${(categories.length % COLUMNS) * 25}%`, top: Math.floor(categories.length / COLUMNS) * rowHeight }]}
                onPress={() => { triggerHaptic('selection'); onOpenSettings(); }}
                accessibilityRole="button" accessibilityLabel={settingsAccessibilityLabel} testID="category-grid-settings">
                <View style={[styles.iconCircle, compact && styles.compactCircle]}>
                  <Ionicons name={settingsIcon} size={28} color={Colors.textRegular} />
                </View>
                <Text style={styles.nameLabel}>{settingsLabel}</Text>
              </TouchableOpacity>
            </View>
          )}
        </ScrollView>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  contentContainer: {
    paddingVertical: 16,
    paddingHorizontal: 12,
    flexGrow: 1,
  },
  grid: {
    position: 'relative',
  },
  itemWrapper: {
    position: 'absolute',
    width: '25%',
  },
  item: {
    alignItems: 'center',
    paddingBottom: 16,
    userSelect: 'none',
  },
  expanded: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  itemDragging: {
    transform: [{ scale: 1.12 }],
    opacity: 0.9,
  },
  viewport: {
    flex: 1,
    overflow: 'hidden',
  },
  sortHint: {
    paddingTop: 8,
    textAlign: 'center',
    fontSize: 11,
    color: Colors.textMuted,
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
    fontWeight: '600',
    color: Colors.textRegular,
  },
  emptySubtitle: {
    marginTop: 4,
    fontSize: 12,
    color: Colors.textMuted,
  },
});
