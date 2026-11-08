import { useBookkeeping } from '../../context/BookkeepingContext';
import React, { useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Line, Path, Circle, Text as SvgText, Defs, LinearGradient, Stop } from 'react-native-svg';
import { TrendPoint } from '../../types';
import { Colors, Typography, Layout } from '../../constants/theme';
import { chartLabelIndices } from '../../utils/ledger';

interface TrendLineChartProps {
  points: TrendPoint[];
  total: number;
  avg: number;
  type: 'expense' | 'income';
  averageLabel?: string;
}

export const TrendLineChart: React.FC<TrendLineChartProps> = ({
  points,
  total,
  avg,
  type,
  averageLabel = '日均',
}) => {
  const { money } = useBookkeeping();
  const [chartWidth, setChartWidth] = useState(280);
  const chartHeight = 160;
  const paddingHorizontal = 24;
  const paddingTop = 28;
  const paddingBottom = 28;

  const innerWidth = Math.max(1, chartWidth - paddingHorizontal * 2);
  const labelIndices = chartLabelIndices(points.length, chartWidth);
  const innerHeight = chartHeight - paddingTop - paddingBottom;

  const maxVal = Math.max(...points.map((p) => p.amount), 10);

  // Compute point positions
  const count = points.length;
  const stepX = count > 1 ? innerWidth / (count - 1) : innerWidth;

  const coords = points.map((p, i) => {
    const x = paddingHorizontal + i * stepX;
    const y = paddingTop + innerHeight - (p.amount / maxVal) * innerHeight;
    return { x, y, amount: p.amount, label: p.dateLabel };
  });

  // Construct path string
  let pathD = '';
  let fillD = '';
  if (coords.length > 0) {
    pathD = `M ${coords[0].x} ${coords[0].y}`;
    coords.slice(1).forEach((pt) => {
      pathD += ` L ${pt.x} ${pt.y}`;
    });

    fillD = `${pathD} L ${coords[coords.length - 1].x} ${paddingTop + innerHeight} L ${coords[0].x} ${paddingTop + innerHeight} Z`;
  }

  return (
    <View style={styles.container}>
      {/* Summary Header matching Screenshot 2 */}
      <View style={styles.summaryHeader}>
        <View>
          <Text style={styles.summaryText}>
            {type === 'expense' ? '总支出' : '总收入'}: {money(total)}
          </Text>
          <Text style={styles.summarySubText}>
            {averageLabel}: {money(avg)}
          </Text>
        </View>
        <Text style={styles.maxIndicatorText}>{money(maxVal)}</Text>
      </View>

      {/* SVG Canvas */}
      <View style={styles.svgWrapper} onLayout={event => setChartWidth(Math.max(1, event.nativeEvent.layout.width))}>
        <Svg width={chartWidth} height={chartHeight}>
          <Defs>
            <LinearGradient id="lineGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor={Colors.primaryYellow} stopOpacity="0.35" />
              <Stop offset="100%" stopColor={Colors.primaryYellow} stopOpacity="0.0" />
            </LinearGradient>
          </Defs>

          {/* Reference baseline and top line */}
          <Line
            x1={paddingHorizontal}
            y1={paddingTop}
            x2={chartWidth - paddingHorizontal}
            y2={paddingTop}
            stroke={Colors.borderLight}
            strokeWidth="1"
            strokeDasharray="4, 4"
          />
          <Line
            x1={paddingHorizontal}
            y1={paddingTop + innerHeight}
            x2={chartWidth - paddingHorizontal}
            y2={paddingTop + innerHeight}
            stroke={Colors.borderRegular}
            strokeWidth="1"
          />

          {/* Area Fill */}
          {fillD ? <Path d={fillD} fill="url(#lineGrad)" /> : null}

          {/* Line Path */}
          {pathD ? (
            <Path
              d={pathD}
              fill="none"
              stroke={Colors.textRegular}
              strokeWidth="1.5"
            />
          ) : null}

          {/* Points & Labels */}
          {coords.map((pt, i) => {
            const hasValue = pt.amount > 0;
            return (
              <React.Fragment key={i}>
                {/* Node Circle */}
                {(count <= 12 || hasValue) ? <Circle
                  cx={pt.x}
                  cy={pt.y}
                  r={hasValue ? 4 : 3}
                  fill={hasValue ? Colors.primaryYellow : Colors.cardBackground}
                  stroke={hasValue ? Colors.primaryYellowDark : Colors.textPlaceholder}
                  strokeWidth={hasValue ? 1.5 : 1}
                /> : null}

                {/* Date Label on X Axis */}
                {labelIndices.has(i) ? <SvgText fontFamily="sans-serif"
                  x={pt.x}
                  y={chartHeight - 8}
                  fontSize={Typography.caption.fontSize}
                  fill={Colors.textSecondary}
                  textAnchor="middle"
                >
                  {pt.label}
                </SvgText> : null}
              </React.Fragment>
            );
          })}
        </Svg>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: Colors.cardBackground,
    borderRadius: Layout.cardRadius,
    marginHorizontal: Layout.page,
    marginTop: 12,
    paddingTop: 16,
    paddingBottom: 8,
  },
  summaryHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingHorizontal: Layout.page,
    marginBottom: 4,
  },
  summaryText: {
    ...Typography.body,
    fontWeight: '500',
    color: Colors.textDark,
  },
  summarySubText: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  maxIndicatorText: {
    ...Typography.caption,
    color: Colors.textMuted,
  },
  svgWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
