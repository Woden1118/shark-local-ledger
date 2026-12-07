import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Svg, { G, Circle, Text as SvgText } from 'react-native-svg';
import { ChartSlice } from './ChartSlice';
import { CategoryStat } from '../../types';
import { Colors, Typography, Layout } from '../../constants/theme';
import { useBookkeeping } from '../../context/BookkeepingContext';

interface DonutPieChartProps {
  data: CategoryStat[];
  totalAmount: number;
  type: 'expense' | 'income';
}

export const DonutPieChart: React.FC<DonutPieChartProps> = ({
  data,
  totalAmount,
  type,
}) => {
  const { triggerHaptic, money } = useBookkeeping();
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const selectedIdx = data.findIndex((stat) => stat.categoryId === selectedCategoryId);

  const size = 260;
  const center = size / 2;
  const outerRadius = 100;
  const innerRadius = 60;

  if (!data || data.length === 0 || totalAmount <= 0) {
    return (
      <View style={styles.emptyContainer}>
        <Svg width={size} height={size}>
          <Circle
            cx={center}
            cy={center}
            r={outerRadius}
            fill="none"
            stroke={Colors.borderLight}
            strokeWidth={35}
          />
          <SvgText fontFamily="sans-serif"
            x={center}
            y={center}
            fontSize={Typography.body.fontSize}
            fill={Colors.textMuted}
            textAnchor="middle"
            alignmentBaseline="middle"
          >
            暂无记账数据
          </SvgText>
        </Svg>
      </View>
    );
  }

  // Generate pie slices
  // Angles in radians: 0 to 2*PI, starting from top (-PI/2)
  let currentAngle = -Math.PI / 2;
  const slices: {
    path: string;
    color: string;
    stat: CategoryStat;
    index: number;
  }[] = [];

  data.forEach((stat, idx) => {
    const sliceAngle = (stat.amount / totalAmount) * 2 * Math.PI;
    const startAngle = currentAngle;
    const endAngle = currentAngle + sliceAngle;
    currentAngle = endAngle;

    const isSelected = selectedIdx === idx;
    const rOut = isSelected ? outerRadius + 8 : outerRadius;
    const rIn = isSelected ? innerRadius - 4 : innerRadius;

    // Svg Arc path
    const x1 = center + rOut * Math.cos(startAngle);
    const y1 = center + rOut * Math.sin(startAngle);
    const x2 = center + rOut * Math.cos(endAngle);
    const y2 = center + rOut * Math.sin(endAngle);

    const x3 = center + rIn * Math.cos(endAngle);
    const y3 = center + rIn * Math.sin(endAngle);
    const x4 = center + rIn * Math.cos(startAngle);
    const y4 = center + rIn * Math.sin(startAngle);

    const middleAngle = (startAngle + endAngle) / 2;
    const outerMiddleX = center + rOut * Math.cos(middleAngle);
    const outerMiddleY = center + rOut * Math.sin(middleAngle);
    const innerMiddleX = center + rIn * Math.cos(middleAngle);
    const innerMiddleY = center + rIn * Math.sin(middleAngle);

    const pathData = [
      `M ${x1} ${y1}`,
      // Two arcs also draw a full circle when one category occupies 100%.
      `A ${rOut} ${rOut} 0 0 1 ${outerMiddleX} ${outerMiddleY}`,
      `A ${rOut} ${rOut} 0 0 1 ${x2} ${y2}`,
      `L ${x3} ${y3}`,
      `A ${rIn} ${rIn} 0 0 0 ${innerMiddleX} ${innerMiddleY}`,
      `A ${rIn} ${rIn} 0 0 0 ${x4} ${y4}`,
      'Z',
    ].join(' ');

    const color = Colors.chartPalette[idx % Colors.chartPalette.length];

    slices.push({
      path: pathData,
      color,
      stat,
      index: idx,
    });
  });

  const activeStat = selectedIdx >= 0 ? data[selectedIdx] : null;
  const amountText = `¥${money(activeStat?.amount ?? totalAmount)}`;
  // Leave padding inside the circle and fit all numeric characters on one line.
  const maxAmountSize = activeStat ? Typography.body.fontSize : Typography.stat.fontSize;
  const fontSize = Math.min(maxAmountSize, Math.floor((innerRadius * 2 - 16) / (amountText.length * 0.72)));
  const amountStyle = { fontSize, lineHeight: Math.ceil(fontSize * 1.25) };

  const handleSlicePress = (idx: number) => {
    triggerHaptic('selection');
    if (selectedIdx === idx) {
      setSelectedCategoryId(null);
    } else {
      setSelectedCategoryId(data[idx].categoryId);
    }
  };

  return (
    <View style={styles.chartCard}>
      <View style={styles.svgWrapper}>
        <Svg width={size} height={size}>
          <G>
            {slices.map((slice) => (
              <ChartSlice
                key={slice.index}
                d={slice.path}
                fill={slice.color}
                label={`饼图分类 ${slice.stat.categoryName}`}
                onPress={() => handleSlicePress(slice.index)}
              />
            ))}
          </G>
        </Svg>

        {/* Center Text overlay */}
        <TouchableOpacity
          style={[styles.centerOverlay, { width: innerRadius * 2, height: innerRadius * 2 }]}
          activeOpacity={0.9}
          onPress={() => setSelectedCategoryId(null)}
          accessibilityRole="button"
          accessibilityLabel="显示统计总额"
        >
          {activeStat ? (
            <>
              <Text style={styles.centerCategoryName} numberOfLines={1}>
                {activeStat.categoryName}
              </Text>
              <Text style={styles.centerPercentage}>
                {activeStat.percentage.toFixed(1)}%
              </Text>
              <Text style={[styles.centerAmount, amountStyle]} allowFontScaling={false}>
                {amountText}
              </Text>
            </>
          ) : (
            <>
              <Text style={styles.centerLabel}>
                {type === 'expense' ? '总支出' : '总收入'}
              </Text>
              <Text style={[styles.centerTotalAmount, amountStyle]} allowFontScaling={false}>
                {amountText}
              </Text>
              <Text style={styles.centerHint}>点击查看</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {/* Quick Legend Chips */}
      <View style={styles.legendRow}>
        {data.slice(0, 5).map((stat, idx) => {
          const color = Colors.chartPalette[idx % Colors.chartPalette.length];
          const isSelected = selectedIdx === idx;
          return (
            <TouchableOpacity
              key={stat.categoryId}
              style={[styles.legendChip, isSelected && styles.legendChipSelected]}
              onPress={() => handleSlicePress(idx)}
              accessibilityRole="button"
              accessibilityLabel={`查看分类统计 ${stat.categoryName}`}
              accessibilityState={{ selected: isSelected }}
            >
              <View style={[styles.legendDot, { backgroundColor: color }]} />
              <Text style={styles.legendText}>{stat.categoryName}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  chartCard: {
    backgroundColor: Colors.cardBackground,
    borderRadius: Layout.cardRadius,
    paddingVertical: 16,
    paddingHorizontal: 12,
    alignItems: 'center',
    marginHorizontal: Layout.page,
    marginTop: 12,
  },
  svgWrapper: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerOverlay: {
    position: 'absolute',
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  centerLabel: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  centerTotalAmount: {
    ...Typography.stat,
    color: Colors.textDark,
    marginTop: 2,
  },
  centerHint: {
    ...Typography.caption,
    color: Colors.textMuted,
    marginTop: 2,
  },
  centerCategoryName: {
    ...Typography.body,
    fontWeight: '500',
    color: Colors.textDark,
  },
  centerPercentage: {
    ...Typography.stat,
    color: Colors.primaryYellowDark,
    marginVertical: 1,
  },
  centerAmount: {
    ...Typography.body,
    color: Colors.textRegular,
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 16,
    paddingHorizontal: 8,
  },
  legendChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: Layout.controlRadius,
    backgroundColor: Colors.background,
  },
  legendChipSelected: {
    backgroundColor: Colors.primaryYellowLight,
    borderWidth: 1,
    borderColor: Colors.primaryYellow,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 6,
  },
  legendText: {
    ...Typography.caption,
    color: Colors.textDark,
  },
  emptyContainer: {
    backgroundColor: Colors.cardBackground,
    marginHorizontal: Layout.page,
    borderRadius: Layout.cardRadius,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 32,
  },
});
