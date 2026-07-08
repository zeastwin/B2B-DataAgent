import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import * as echarts from 'echarts';
import ReactMarkdown from 'react-markdown';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BrainCircuit,
  Crosshair,
  Gauge,
  Minus,
  Ruler,
  Target,
  type LucideIcon
} from 'lucide-react';
import './overall-trend.css';

type AnyRecord = Record<string, any>;

const chartTooltipStyle = {
  backgroundColor: 'rgba(15, 23, 42, 0.9)',
  borderColor: 'rgba(148, 163, 184, 0.24)',
  borderWidth: 1,
  textStyle: { color: '#f8fafc' },
  extraCssText: 'border-radius:8px;box-shadow:0 18px 42px rgba(15,23,42,.24);backdrop-filter:blur(10px);'
};

const chartAxisLabel = { color: '#64748b', fontSize: 11 };

function asArray<T = AnyRecord>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function text(value: unknown, fallback = '') {
  return typeof value === 'string' && value.trim() ? value : fallback;
}

function num(value: unknown, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function percentFromText(value: unknown) {
  const match = text(value).match(/-?\d+(\.\d+)?/);
  return match ? Number(match[0]) : 0;
}

function percentOrNull(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const match = text(value).match(/-?\d+(\.\d+)?/);
  return match ? Number(match[0]) : null;
}

function clampPercent(value: unknown) {
  return Math.max(0, Math.min(100, num(value, percentFromText(value))));
}

function formatNumber(value: number) {
  if (!Number.isFinite(value)) return '0';
  if (Math.abs(value) >= 1000) return value.toLocaleString('en-US', { maximumFractionDigits: 0 });
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function severityAccent(value: unknown) {
  const label = text(value);
  if (label.includes('高')) return '#dc2626';
  if (label.includes('中')) return '#d97706';
  if (label.includes('低')) return '#0f766e';
  return '#2563eb';
}

function numberOrNull(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const normalized = text(value).replace(/,/g, '');
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function metricIcon(value: unknown): LucideIcon {
  const label = text(value).toLowerCase();
  if (label.includes('hsg') || label.includes('定位') || label.includes('补偿')) return Crosshair;
  if (label.includes('高') || label.includes('height') || label.includes('fcm')) return Ruler;
  if (label.includes('峰') || label.includes('压力') || label.includes('peak')) return Gauge;
  if (label.includes('扣') || label.includes('b2b')) return Target;
  return Activity;
}

function inferMetricCategory(value: unknown) {
  const label = text(value);
  if (label.includes('补偿') || label.includes('定位')) return '定位补偿';
  if (label.includes('测高') || label.includes('高度')) return '高度测量';
  if (label.includes('峰') || label.includes('压力') || label.includes('扣')) return '扣合压力';
  return '过程指标';
}

function metricPriority(item: AnyRecord, index: number) {
  const score = clampPercent(item.percentValue);
  if (index === 0 || score >= 78) return { label: '优先展开', tone: 'critical' };
  if (score >= 52) return { label: '持续观察', tone: 'watch' };
  return { label: '保留跟踪', tone: 'stable' };
}

function metricDeltaState(item: AnyRecord) {
  const delta = numberOrNull(item.medianDeltaValue) ?? percentOrNull(item.deltaText) ?? 0;
  if (Math.abs(delta) < 0.0001) return { label: '中心稳定', tone: 'flat', Icon: Minus };
  if (delta > 0) return { label: '中位上偏', tone: 'up', Icon: ArrowUpRight };
  return { label: '中位下偏', tone: 'down', Icon: ArrowDownRight };
}

function metricValueLabel(value: unknown) {
  const parsed = numberOrNull(value);
  if (parsed === null) return '--';
  if (Math.abs(parsed) >= 1000) return parsed.toLocaleString('en-US', { maximumFractionDigits: 0 });
  if (Math.abs(parsed) >= 100) return parsed.toFixed(1);
  if (Math.abs(parsed) >= 10) return parsed.toFixed(2);
  return parsed.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
}

function metricOutlierSummary(item: AnyRecord) {
  const outlierCount = num(item.outlierCount);
  const sampleCount = num(item.sampleCount);
  if (outlierCount <= 0 || sampleCount <= 0) return '未形成带外样本';
  const rate = numberOrNull(item.outlierRateValue);
  const rateText = rate === null ? '' : `，${formatNumber(rate)}%`;
  const side = text(item.outlierSideText, '带外分布');
  return `带外 ${formatNumber(outlierCount)}/${formatNumber(sampleCount)}${rateText} · ${side}`;
}

function metricMedianConclusion(item: AnyRecord) {
  const median = numberOrNull(item.medianValue);
  const rangeMin = numberOrNull(item.rangeMin);
  const rangeMax = numberOrNull(item.rangeMax);
  if (median === null || rangeMin === null || rangeMax === null) return '典型值位置待确认';
  if (median < rangeMin) return `典型值低于多数样本带 ${metricValueLabel(rangeMin - median)}`;
  if (median > rangeMax) return `典型值高于多数样本带 ${metricValueLabel(median - rangeMax)}`;
  return '典型值在多数样本带内';
}

function metricCustomerConclusion(item: AnyRecord) {
  const outlierCount = num(item.outlierCount);
  const sampleCount = num(item.sampleCount);
  const medianText = metricMedianConclusion(item);
  if (outlierCount <= 0 || sampleCount <= 0) return `${medianText}，未见明显带外集中。`;
  const side = text(item.outlierSideText, '带外样本');
  const rate = numberOrNull(item.outlierRateValue);
  const rateText = rate === null ? '' : `，${formatNumber(rate)}%`;
  return `${medianText}；带外 ${formatNumber(outlierCount)}/${formatNumber(sampleCount)}${rateText}，${side}。`;
}

function metricOutlierLocation(item: AnyRecord) {
  const side = text(item.outlierSideText, '带外分布');
  const range = text(item.outlierRangeText);
  if (!range) return side;
  return `${side} ${range}`;
}

function metricOutlierAxisLabel(item: AnyRecord, valueLabel: string) {
  const side = text(item.outlierSideText);
  if (side.includes('高')) return `高侧带外 ${valueLabel}`;
  if (side.includes('低')) return `低侧带外 ${valueLabel}`;
  if (side.includes('双')) return `带外代表 ${valueLabel}`;
  return `带外 ${valueLabel}`;
}

function axisLabelAlignClass(percent: number) {
  if (percent <= 14) return 'align-left';
  if (percent >= 86) return 'align-right';
  return 'align-center';
}

function metricScale(item: AnyRecord) {
  const rangeMin = numberOrNull(item.rangeMin);
  const rangeMax = numberOrNull(item.rangeMax);
  const median = numberOrNull(item.medianValue);
  const outlierCount = num(item.outlierCount);
  const outlierCenter = outlierCount > 0 ? numberOrNull(item.outlierCenterValue) : null;
  const outlierMin = outlierCount > 0 ? numberOrNull(item.outlierMinValue) : null;
  const outlierMax = outlierCount > 0 ? numberOrNull(item.outlierMaxValue) : null;
  const candidates = [
    numberOrNull(item.minValue),
    numberOrNull(item.maxValue),
    rangeMin,
    rangeMax,
    median,
    outlierMin,
    outlierMax,
    outlierCenter
  ].filter((value): value is number => value !== null && Number.isFinite(value));
  const fallback = median ?? rangeMin ?? rangeMax ?? 0;
  let minValue = candidates.length > 0 ? Math.min(...candidates) : fallback - 1;
  let maxValue = candidates.length > 0 ? Math.max(...candidates) : fallback + 1;
  if (Math.abs(maxValue - minValue) < 0.000001) {
    const pad = Math.max(1, Math.abs(fallback) * 0.06);
    minValue -= pad;
    maxValue += pad;
  } else {
    const pad = (maxValue - minValue) * 0.08;
    minValue -= pad;
    maxValue += pad;
  }
  const toPercent = (value: number | null) => {
    if (value === null) return 50;
    return Math.max(0, Math.min(100, ((value - minValue) / (maxValue - minValue)) * 100));
  };
  const normalStart = toPercent(rangeMin);
  const normalEnd = toPercent(rangeMax);
  const normalMinPercent = Math.min(normalStart, normalEnd);
  const normalMaxPercent = Math.max(normalStart, normalEnd);
  const lowTailStart = toPercent(outlierMin);
  const lowTailEnd = toPercent(rangeMin);
  const highTailStart = toPercent(rangeMax);
  const highTailEnd = toPercent(outlierMax);
  const hasLowOutlierTail = num(item.lowOutlierCount) > 0
    && outlierMin !== null
    && rangeMin !== null
    && outlierMin < rangeMin;
  const hasHighOutlierTail = num(item.highOutlierCount) > 0
    && outlierMax !== null
    && rangeMax !== null
    && outlierMax > rangeMax;
  const medianPercent = toPercent(median);
  const outlierPercent = toPercent(outlierCenter);
  const hasOutlier = outlierCount > 0 && outlierCenter !== null;
  const normalLabelGap = 9;
  const showNormalMinLabel = Math.abs(medianPercent - normalMinPercent) >= normalLabelGap
    && (!hasOutlier || Math.abs(outlierPercent - normalMinPercent) >= normalLabelGap);
  const showNormalMaxLabel = Math.abs(medianPercent - normalMaxPercent) >= normalLabelGap
    && (!hasOutlier || Math.abs(outlierPercent - normalMaxPercent) >= normalLabelGap);
  return {
    minLabel: metricValueLabel(minValue),
    maxLabel: metricValueLabel(maxValue),
    normalStart: normalMinPercent,
    normalWidth: Math.max(2, Math.abs(normalEnd - normalStart)),
    normalMinLabel: metricValueLabel(rangeMin),
    normalMaxLabel: metricValueLabel(rangeMax),
    normalMinAlign: axisLabelAlignClass(normalMinPercent),
    normalMaxAlign: axisLabelAlignClass(normalMaxPercent),
    showNormalMinLabel,
    showNormalMaxLabel,
    lowTailStart: Math.min(lowTailStart, lowTailEnd),
    lowTailWidth: Math.max(2, Math.abs(lowTailEnd - lowTailStart)),
    highTailStart: Math.min(highTailStart, highTailEnd),
    highTailWidth: Math.max(2, Math.abs(highTailEnd - highTailStart)),
    medianPercent,
    outlierPercent,
    medianAlign: axisLabelAlignClass(medianPercent),
    outlierAlign: axisLabelAlignClass(outlierPercent),
    hasOutlier,
    hasLowOutlierTail,
    hasHighOutlierTail,
    medianLabel: metricValueLabel(median),
    outlierLabel: metricValueLabel(outlierCenter)
  };
}

function chartWithoutAnimation(option: AnyRecord) {
  const series = Array.isArray(option?.series)
    ? option.series.map((item: AnyRecord) => ({
      ...item,
      animation: false,
      animationDuration: 0,
      animationDurationUpdate: 0
    }))
    : option?.series;
  return {
    ...option,
    animation: false,
    animationDuration: 0,
    animationDurationUpdate: 0,
    series
  };
}

function isChartInViewport(element: HTMLElement) {
  const rect = element.getBoundingClientRect();
  const viewHeight = window.innerHeight || document.documentElement.clientHeight;
  const viewWidth = window.innerWidth || document.documentElement.clientWidth;
  return rect.width > 0
    && rect.height > 0
    && rect.bottom >= 0
    && rect.right >= 0
    && rect.top <= viewHeight
    && rect.left <= viewWidth;
}

function Chart({ option, height, onceKey, enabled = true }: { option: AnyRecord; height: number; onceKey?: string; enabled?: boolean }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<any>(null);
  const optionRef = useRef(option);
  const inViewportRef = useRef(false);
  const hasRenderedRef = useRef(false);
  const lastAnimatedKeyRef = useRef('');
  const animationLockUntilRef = useRef(0);
  const animationKey = onceKey || 'overall-chart';
  const animationKeyRef = useRef(animationKey);
  const enabledRef = useRef(enabled);
  animationKeyRef.current = animationKey;
  enabledRef.current = enabled;

  const renderChart = (mode: 'reset' | 'update' | 'none') => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.resize();
    if (mode === 'reset') {
      chart.clear();
      animationLockUntilRef.current = Date.now() + 1875;
      chart.setOption(optionRef.current, true);
      return;
    }
    if (mode === 'update') {
      animationLockUntilRef.current = Date.now() + 1425;
      chart.setOption(optionRef.current, false);
      return;
    }
    chart.setOption(chartWithoutAnimation(optionRef.current), true);
  };

  const playOnEnter = () => {
    inViewportRef.current = true;
    hasRenderedRef.current = true;
    lastAnimatedKeyRef.current = animationKeyRef.current;
    renderChart('reset');
  };

  useEffect(() => {
    if (!ref.current) return;
    const chart = echarts.init(ref.current);
    chartRef.current = chart;

    let observer: IntersectionObserver | null = null;
    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            if (enabledRef.current && !inViewportRef.current) {
              playOnEnter();
            }
          } else {
            inViewportRef.current = false;
          }
        });
      }, { threshold: 0.18 });
      observer.observe(ref.current);
    }

    window.requestAnimationFrame(() => {
      if (enabledRef.current && ref.current && isChartInViewport(ref.current) && !inViewportRef.current) {
        playOnEnter();
      }
    });

    const resize = () => chart.resize();
    window.addEventListener('resize', resize);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', resize);
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    optionRef.current = option;
    if (!chartRef.current) return;

    if (!enabled) {
      renderChart('none');
      inViewportRef.current = false;
      hasRenderedRef.current = false;
      lastAnimatedKeyRef.current = '';
      return;
    }

    if (!inViewportRef.current && ref.current && isChartInViewport(ref.current)) {
      playOnEnter();
      return;
    }

    if (inViewportRef.current) {
      const keyChanged = lastAnimatedKeyRef.current !== animationKey;
      const shouldAnimate = !hasRenderedRef.current || keyChanged;
      if (!shouldAnimate && Date.now() < animationLockUntilRef.current) {
        return;
      }
      renderChart(shouldAnimate ? (keyChanged && hasRenderedRef.current ? 'update' : 'reset') : 'none');
      hasRenderedRef.current = true;
      if (shouldAnimate) {
        lastAnimatedKeyRef.current = animationKey;
      }
      return;
    }

    if (hasRenderedRef.current) {
      renderChart('none');
    }
  }, [option, animationKey, enabled]);

  return <div className="chart" ref={ref} style={{ height }} />;
}

export function OverallTrendPage({
  dashboard,
  hasData,
  isBusy,
  trendItems,
  jumpItems,
  metricItems,
  baselinePercent,
  animationReady = true,
  onDetail
}: {
  dashboard: AnyRecord;
  hasData: boolean;
  isBusy: boolean;
  trendItems: AnyRecord[];
  jumpItems: AnyRecord[];
  metricItems: AnyRecord[];
  baselinePercent: number;
  animationReady?: boolean;
  onDetail: (detailId: string) => void;
}) {
  const overall = dashboard.overall ?? {};
  const overallTrendItems = useMemo(
    () => mergeRecentWindowFlags(
      asArray(overall.trendItems).length > 0 ? asArray(overall.trendItems) : trendItems,
      trendItems
    ),
    [overall.trendItems, trendItems]
  );
  const overallMetricItems = asArray(overall.topMetricItems).length > 0 ? asArray(overall.topMetricItems) : metricItems;
  const anomalyGroups = sortAnomalyGroupsByVolume(asArray(overall.periodAnomalyGroups));
  const topAnomalyGroups = anomalyGroups.slice(0, 3);
  const totalAnomalyCount = anomalyGroups.reduce((sum, group) => sum + num(group.hitCount), 0);
  const periodConcernPercent = clampPercent(overall.periodConcernRateText || dashboard.periodConcernRateText);
  const recentRows = overallTrendItems.filter((item) => item.isRecentWindow);
  const concernTrendOption = useMemo(
    () => buildOverallConcernTrendOption(overallTrendItems, baselinePercent),
    [overallTrendItems, baselinePercent]
  );

  if (!hasData && !isBusy) {
    return (
      <section className="main-stage overall-stage">
        <section className="empty-visual-state">
          <strong>生成看板后展示时间段总体趋势</strong>
        </section>
      </section>
    );
  }

  return (
    <section className="main-stage overall-stage">
      <section className="overall-board">
        <OverallPanel
          className="overall-trend-card overall-concern-card"
          kicker="关注率趋势"
          title="总体关注率趋势"
          summary="压力曲线与关注率走势对照"
          statusText={recentRows.length > 0 ? `近期窗口 ${recentRows.length} 天` : `全周期 ${formatNumber(periodConcernPercent)}%`}
          statusActive={recentRows.length > 0 || periodConcernPercent > 0}
          actionLabel="可信样本"
          onAction={() => onDetail('card:sample_coverage')}
        >
          <Chart option={concernTrendOption} height={300} onceKey="overall:concern-trend" enabled={animationReady} />
        </OverallPanel>

        <OverallPanel
          className="overall-anomaly-workspace"
          kicker="异常趋势"
          title="异常总量与 TOP3 变化"
          summary={buildAnomalyTrendHeadline(topAnomalyGroups, totalAnomalyCount)}
          statusText={totalAnomalyCount > 0 ? `累计 ${formatNumber(totalAnomalyCount)} 条异常记录` : '暂无异常'}
          statusActive={totalAnomalyCount > 0}
        >
          <AnomalyTrendWorkspace groups={topAnomalyGroups} animationReady={animationReady} onDetail={onDetail} />
        </OverallPanel>

        <OverallPanel
          className="overall-metric-deep-card"
          kicker="过程指标"
          title="波动靠前指标详细说明"
          summary={buildMetricSummary(overallMetricItems)}
          actionLabel="详情"
          onAction={() => onDetail('card:metric_volatility')}
        >
          <div className="overall-metric-layout">
            <OverallMetricDetailList items={overallMetricItems} animationReady={animationReady} onDetail={onDetail} />
          </div>
        </OverallPanel>
      </section>
    </section>
  );
}

function OverallPanel({
  kicker,
  title,
  summary,
  statusText,
  statusActive,
  actionLabel,
  onAction,
  children,
  className
}: {
  kicker: string;
  title: string;
  summary?: string;
  statusText?: string;
  statusActive?: boolean;
  actionLabel?: string;
  onAction?: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`overall-panel ${className ?? ''}`}>
      <div className="overall-panel-head">
        <div>
          <span>{kicker}</span>
          <h3>{title}</h3>
          {summary && <p>{summary}</p>}
        </div>
        <div className="overall-panel-actions">
          {statusText && <b className={statusActive ? 'window-on' : ''}>{statusText}</b>}
          {actionLabel && onAction && <button onClick={onAction}>{actionLabel}</button>}
        </div>
      </div>
      {children}
    </section>
  );
}

function AnomalyTrendWorkspace({
  groups,
  animationReady,
  onDetail
}: {
  groups: AnyRecord[];
  animationReady: boolean;
  onDetail: (detailId: string) => void;
}) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const selectedGroup = groups[selectedIndex] ?? groups[0] ?? {};
  const selectedOption = useMemo(() => buildSingleAnomalyTrendOption(selectedGroup), [selectedGroup]);

  useEffect(() => {
    if (selectedIndex >= groups.length) {
      setSelectedIndex(0);
    }
  }, [selectedIndex, groups.length]);

  return (
    <div className="overall-anomaly-layout">
      <OverallAnomalySelector
        groups={groups}
        selectedIndex={selectedIndex}
        onSelect={setSelectedIndex}
      />
      <div className="overall-anomaly-detail">
        <div className="overall-selected-chart">
          <Chart
            option={selectedOption}
            height={260}
            onceKey={`overall:anomaly:${text(selectedGroup.detailId, String(selectedIndex))}`}
            enabled={animationReady}
          />
        </div>
        <div className="overall-ai-analysis">
          <div className="overall-ai-analysis-head">
            <span>AI分析</span>
            {selectedGroup.detailId && <button onClick={() => onDetail(text(selectedGroup.detailId))}>异常详情</button>}
          </div>
          <AiMarkdown value={buildSingleAnomalyAiAnalysis(selectedGroup)} />
        </div>
      </div>
    </div>
  );
}

function OverallAnomalySelector({
  groups,
  selectedIndex,
  onSelect
}: {
  groups: AnyRecord[];
  selectedIndex: number;
  onSelect: (index: number) => void;
}) {
  if (groups.length === 0) {
    return <div className="quiet-empty overall-empty">时间段内未形成聚合异常。</div>;
  }

  const maxHit = Math.max(1, ...groups.map((group) => num(group.hitCount)));
  return (
    <div className="overall-anomaly-selector">
      {groups.map((group, index) => {
        const color = severityAccent(group.severity);
        const width = `${Math.max(8, Math.min(100, (num(group.hitCount) / maxHit) * 100))}%`;
        const isActive = index === selectedIndex;
        return (
          <button
            key={group.detailId || `${group.issue}-${index}`}
            className={isActive ? 'active' : ''}
            onClick={() => onSelect(index)}
            style={{ '--overall-accent': color } as CSSProperties}
          >
            <div className="overall-anomaly-selector-head">
              <span>TOP {index + 1}</span>
              <b>{text(group.severity, '关注')}</b>
            </div>
            <strong>{text(group.issue, text(group.dimension, '异常项'))}</strong>
            <i><em style={{ width }} /></i>
            <small>{buildAnomalyCardMeta(group)}</small>
          </button>
        );
      })}
    </div>
  );
}

function useMetricAxisAnimation(animationKey: string, enabled: boolean) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [isActive, setIsActive] = useState(false);
  const visibleRef = useRef(false);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled) {
      visibleRef.current = false;
      setIsActive(false);
      return undefined;
    }

    const element = ref.current;
    if (!element) return undefined;

    let mounted = true;
    let initialFrame: number | null = null;
    visibleRef.current = false;

    const cancelFrames = () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };

    const activate = () => {
      if (!mounted || visibleRef.current) return;
      visibleRef.current = true;
      cancelFrames();
      setIsActive(false);
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = window.requestAnimationFrame(() => {
          if (mounted) setIsActive(true);
          rafRef.current = null;
        });
      });
    };

    const deactivate = () => {
      if (!mounted) return;
      visibleRef.current = false;
      cancelFrames();
      setIsActive(false);
    };

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) activate();
        else deactivate();
      });
    }, { threshold: 0.24 });
    observer.observe(element);

    initialFrame = window.requestAnimationFrame(() => {
      if (isChartInViewport(element)) activate();
    });

    return () => {
      mounted = false;
      visibleRef.current = false;
      if (initialFrame !== null) window.cancelAnimationFrame(initialFrame);
      observer.disconnect();
      cancelFrames();
    };
  }, [animationKey, enabled]);

  return { ref, isActive };
}

function OverallMetricDetailList({
  items,
  animationReady,
  onDetail
}: {
  items: AnyRecord[];
  animationReady: boolean;
  onDetail: (detailId: string) => void;
}) {
  const visibleItems = items.slice(0, 6);
  const replayKey = visibleItems.map((item, index) => text(item.detailId || item.metric, String(index))).join('|');
  const axisAnimation = useMetricAxisAnimation(replayKey, animationReady);

  if (items.length === 0) {
    return <div className="quiet-empty overall-empty">当前时间段未形成可展开的过程指标波动。</div>;
  }

  return (
    <div
      ref={axisAnimation.ref}
      className={`overall-metric-detail-list ${axisAnimation.isActive ? 'is-axis-active' : ''}`}
      style={{ '--metric-count': visibleItems.length } as CSSProperties}
    >
      {visibleItems.map((item, index) => {
        const Icon = metricIcon(item.metric);
        const priority = metricPriority(item, index);
        const delta = metricDeltaState(item);
        const scale = metricScale(item);
        return (
          <button
            key={item.detailId || `${item.metric}-${index}`}
            className={`overall-metric-detail-card ${index === 0 ? 'is-leader' : ''}`}
            onClick={() => onDetail(text(item.detailId, 'card:metric_volatility'))}
            style={{
              '--metric-accent': text(item.barColor, '#f59e0b'),
              '--normal-start': `${scale.normalStart}%`,
              '--normal-width': `${scale.normalWidth}%`,
              '--low-tail-start': `${scale.lowTailStart}%`,
              '--low-tail-width': `${scale.lowTailWidth}%`,
              '--high-tail-start': `${scale.highTailStart}%`,
              '--high-tail-width': `${scale.highTailWidth}%`,
              '--median-left': `${scale.medianPercent}%`,
              '--outlier-left': `${scale.outlierPercent}%`,
              '--metric-delay': `${index * 70}ms`
            } as CSSProperties}
          >
            <div className="overall-metric-detail-head">
              <span className="metric-rank">{String(index + 1).padStart(2, '0')}</span>
              <span className="metric-icon"><Icon size={16} strokeWidth={2.1} /></span>
              <strong>{text(item.metric, '过程指标')}</strong>
              <b className={`metric-priority ${priority.tone}`}>{priority.label}</b>
            </div>
            <p className="metric-customer-verdict">{metricCustomerConclusion(item)}</p>
            <div className="metric-normal-rail">
              <i className="normal-band" />
              {scale.hasLowOutlierTail && <i className="outlier-band low-tail" />}
              {scale.hasHighOutlierTail && <i className="outlier-band high-tail" />}
              {scale.showNormalMinLabel && <span className={`axis-value normal-min ${scale.normalMinAlign}`}>P10 {scale.normalMinLabel}</span>}
              {scale.showNormalMaxLabel && <span className={`axis-value normal-max ${scale.normalMaxAlign}`}>P90 {scale.normalMaxLabel}</span>}
              <span className={`axis-value median-value ${scale.medianAlign}`}>典型 {scale.medianLabel}</span>
              <em className="median-marker" />
              {scale.hasOutlier && <span className={`axis-value outlier-value ${scale.outlierAlign}`}>{metricOutlierAxisLabel(item, scale.outlierLabel)}</span>}
              {scale.hasOutlier && <em className="outlier-marker" />}
            </div>
            <div className="metric-axis-labels">
              <span>低侧</span>
              <strong>多数样本区间</strong>
              <span>高侧</span>
            </div>
            <div className="metric-data-strip">
              <span><i className="normal-dot" />正常带 {text(item.rangeText, '--')}</span>
              <span><i className="median-dot" />典型 {scale.medianLabel}</span>
              {scale.hasOutlier && <span><i className="outlier-dot" />带外 {scale.outlierLabel}</span>}
              <i><delta.Icon size={12} />{text(item.deltaText, delta.label)}</i>
              <i><Target size={12} />{metricOutlierLocation(item)}</i>
            </div>
            <MetricAiSummary aiState={item.cardAi ?? {}} tone={priority.tone} />
          </button>
        );
      })}
    </div>
  );
}

function MetricAiSummary({ aiState, tone }: { aiState: AnyRecord; tone: string }) {
  const isBusy = Boolean(aiState?.isBusy);
  const content = compactAiMarkdown(text(aiState?.text));
  const rawStatusText = text(aiState?.statusText, isBusy ? 'AI分析中' : 'AI结论待生成');
  const statusText = rawStatusText.includes('失败') ? 'AI结论暂不可用' : rawStatusText;
  const Icon = isBusy ? Activity : BrainCircuit;

  return (
    <div className={`metric-ai-summary ${tone} ${isBusy ? 'is-busy' : ''}`}>
      <span><Icon size={15} />AI结论</span>
      {content ? <AiMarkdown value={content} /> : <strong>{statusText}</strong>}
    </div>
  );
}

function AiMarkdown({ value }: { value: string }) {
  return (
    <div className="overall-ai-markdown">
      <ReactMarkdown>{compactAiMarkdown(value) || '暂无内容。'}</ReactMarkdown>
    </div>
  );
}

function compactAiMarkdown(value: string) {
  const raw = text(value).trim();
  if (!raw || raw === '{}' || raw === '[]' || raw.toLowerCase() === 'null') return '';

  const lines = text(value)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length <= 1) return text(value);

  const cleaned = lines
    .map((line) => line.replace(/^#{1,6}\s+/, '').replace(/^[-*+]\s+/, '').replace(/^\d+[.)、]\s+/, '').trim())
    .filter((line) => line && !/^(整体判断|数据概况|结论|AI结论)$/i.test(line))
    .slice(0, 3);
  const joined = cleaned.join('；');
  return joined.length > 220 ? `${joined.slice(0, 218)}…` : joined;
}

function mergeRecentWindowFlags(items: AnyRecord[], sourceItems: AnyRecord[]) {
  if (items.some((item) => item.isRecentWindow)) return items;
  const recentDates = new Set(sourceItems
    .filter((item) => item.isRecentWindow)
    .map((item) => text(item.dateText)));
  if (recentDates.size === 0) return items;
  return items.map((item) => ({
    ...item,
    isRecentWindow: recentDates.has(text(item.dateText))
  }));
}

function sortAnomalyGroupsByVolume(groups: AnyRecord[]) {
  return groups.slice().sort((left, right) => {
    const hitDelta = num(right.hitCount) - num(left.hitCount);
    if (hitDelta !== 0) return hitDelta;
    const dateDelta = num(right.affectedDateCount) - num(left.affectedDateCount);
    if (dateDelta !== 0) return dateDelta;
    return severityRank(right.severity) - severityRank(left.severity);
  });
}

function severityRank(value: unknown) {
  const label = text(value);
  if (label.includes('高')) return 3;
  if (label.includes('中')) return 2;
  if (label.includes('低')) return 1;
  return 0;
}

function readDailyCounts(group: AnyRecord) {
  const rawDailyCounts = asArray(group.dailyCounts);
  const hasDailySampleEvidence = rawDailyCounts.some((item) => num(item.sampleEvidenceCount) > 0);
  const useSampleEvidence = hasDailySampleEvidence || (rawDailyCounts.length === 0 && num(group.sampleEvidenceCount) > 0);
  const dailyCounts = rawDailyCounts
    .map((item) => {
      const anomalyCount = num(item.count);
      const cumulativeAnomalyCount = num(item.cumulativeCount);
      const sampleEvidenceCount = num(item.sampleEvidenceCount);
      const cumulativeSampleEvidenceCount = num(item.cumulativeSampleEvidenceCount);
      return {
        dateText: text(item.dateText, '--'),
        count: useSampleEvidence ? sampleEvidenceCount : anomalyCount,
        cumulativeCount: useSampleEvidence ? cumulativeSampleEvidenceCount : cumulativeAnomalyCount,
        anomalyCount,
        cumulativeAnomalyCount,
        sampleEvidenceCount,
        cumulativeSampleEvidenceCount,
        valueKind: useSampleEvidence ? 'sampleEvidence' : 'anomalyRecord'
      };
    })
    .filter((item) => item.dateText && item.dateText !== '--');

  if (dailyCounts.length > 0) return dailyCounts;
  const fallbackCount = useSampleEvidence ? num(group.sampleEvidenceCount) : num(group.hitCount);
  return fallbackCount > 0 ? [{
    dateText: '累计',
    count: fallbackCount,
    cumulativeCount: fallbackCount,
    anomalyCount: num(group.hitCount),
    cumulativeAnomalyCount: num(group.hitCount),
    sampleEvidenceCount: num(group.sampleEvidenceCount),
    cumulativeSampleEvidenceCount: num(group.sampleEvidenceCount),
    valueKind: useSampleEvidence ? 'sampleEvidence' : 'anomalyRecord'
  }] : [];
}

function buildAnomalyTrendHeadline(groups: AnyRecord[], totalCount: number) {
  if (groups.length === 0 || totalCount <= 0) return '当前时间段未形成可聚合异常。';
  const top = groups[0];
  const issue = text(top.issue, text(top.dimension, 'TOP1异常'));
  return `周期内识别 ${formatNumber(totalCount)} 条异常记录，TOP1 为「${issue}」，${buildAnomalyCardMeta(top)}。`;
}

function buildAnomalyCardMeta(group: AnyRecord) {
  const hitCount = Math.max(0, num(group.hitCount));
  const affectedDateCount = Math.max(0, num(group.affectedDateCount));
  const evidenceCount = Math.max(0, num(group.sampleEvidenceCount));
  const parts = [`${formatNumber(hitCount)} 条异常记录`];

  if (affectedDateCount > 1) {
    parts.push(`覆盖 ${formatNumber(affectedDateCount)} 个有效生产日`);
  } else if (affectedDateCount === 1) {
    parts.push('集中在 1 个有效生产日');
  } else {
    parts.push('日期待确认');
  }

  if (evidenceCount > 0) {
    parts.push(`${formatNumber(evidenceCount)} 条样本证据`);
    if (affectedDateCount > 0) {
      parts.push(`证据日均 ${formatNumber(evidenceCount / affectedDateCount)} 条/日`);
    }
  } else if (hitCount > 0 && affectedDateCount > 0) {
    const average = hitCount / affectedDateCount;
    parts.push(`异常日均 ${formatNumber(average)} 条/日`);
  }

  return parts.join(' · ');
}

function buildMetricSummary(items: AnyRecord[]) {
  if (items.length === 0) return '当前时间段未形成明显过程指标波动。';
  const top = items[0] ?? {};
  const outlier = metricOutlierSummary(top);
  return `TOP 指标 ${text(top.metric, '过程指标')}，多数样本正常带 ${text(top.rangeText, '待确认')}；${outlier}。`;
}

function shortDate(value: unknown) {
  const label = text(value, '--');
  return label.length > 5 ? label.slice(5) : label;
}

function buildOverallConcernTrendOption(items: AnyRecord[], baselinePercent: number) {
  const list = items.length > 0 ? items : [{ dateText: '--', concernPercentValue: 0, pressureCurveCount: 0 }];
  const recentStart = list.findIndex((item) => item.isRecentWindow);
  const recentEnd = list.length - 1;
  const maxRate = Math.max(0, ...list.map((item) => clampPercent(item.concernPercentValue)));
  const maxPressure = Math.max(0, ...list.map((item) => num(item.pressureCurveCount)));
  return {
    tooltip: {
      ...chartTooltipStyle,
      trigger: 'axis',
      formatter: (params: any[]) => {
        const index = params?.[0]?.dataIndex ?? 0;
        const item = list[index] ?? {};
        const pressure = num(item.pressureCurveCount);
        const concern = num(item.concernCurveCount);
        const rate = text(item.concernRateText, `${formatNumber(clampPercent(item.concernPercentValue))}%`);
        return [
          text(item.dateText, '--'),
          `压力曲线总量 ${formatNumber(pressure)} 条`,
          `关注曲线 ${formatNumber(concern)} 条`,
          `关注率 ${rate}`,
          pressure > 0 ? `计算口径 ${formatNumber(concern)} / ${formatNumber(pressure)}` : '计算口径待确认'
        ].join('<br/>');
      }
    },
    legend: {
      left: 8,
      top: 2,
      textStyle: { color: '#475569', fontSize: 12 },
      itemWidth: 14,
      itemHeight: 8
    },
    grid: { left: 58, right: 68, top: 58, bottom: 44 },
    xAxis: {
      type: 'category',
      data: list.map((item) => shortDate(item.dateText)),
      axisLabel: chartAxisLabel,
      axisTick: { show: false },
      axisLine: { lineStyle: { color: 'rgba(148, 163, 184, 0.34)' } }
    },
    yAxis: [
      {
        type: 'value',
        axisLabel: chartAxisLabel,
        splitLine: { lineStyle: { color: 'rgba(148, 163, 184, 0.16)', type: 'dashed' } }
      },
      {
        type: 'value',
        max: 100,
        axisLabel: { ...chartAxisLabel, formatter: '{value}%' },
        splitLine: { show: false }
      }
    ],
    series: [
      {
        name: '压力曲线',
        type: 'bar',
        yAxisIndex: 0,
        data: list.map((item) => num(item.pressureCurveCount)),
        barMaxWidth: 24,
        barGap: '-100%',
        z: 2,
        itemStyle: {
          borderRadius: [6, 6, 0, 0],
          color: (params: any) => list[params.dataIndex]?.isRecentWindow
            ? new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: '#2563eb' },
              { offset: 1, color: 'rgba(37, 99, 235, 0.42)' }
            ])
            : 'rgba(37, 99, 235, 0.34)'
        },
        label: {
          show: true,
          position: 'top',
          color: '#1d4ed8',
          fontSize: 10,
          fontWeight: 800,
          textBorderColor: 'rgba(255,255,255,0.92)',
          textBorderWidth: 2,
          textShadowColor: 'rgba(15,23,42,0.2)',
          textShadowBlur: 5,
          formatter: (params: any) => maxPressure > 0 && params.value >= maxPressure * 0.72 ? formatNumber(params.value) : ''
        }
      },
      {
        name: '关注曲线',
        type: 'bar',
        yAxisIndex: 0,
        data: list.map((item) => num(item.concernCurveCount)),
        barMaxWidth: 24,
        z: 3,
        itemStyle: {
          borderRadius: [6, 6, 0, 0],
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: '#f97316' },
            { offset: 1, color: 'rgba(249, 115, 22, 0.58)' }
          ]),
          shadowBlur: 8,
          shadowColor: 'rgba(249, 115, 22, 0.18)'
        },
        label: {
          show: true,
          position: 'top',
          distance: 2,
          color: '#c2410c',
          fontSize: 10,
          fontWeight: 850,
          textBorderColor: 'rgba(255,255,255,0.94)',
          textBorderWidth: 2,
          textShadowColor: 'rgba(15,23,42,0.2)',
          textShadowBlur: 5,
          formatter: (params: any) => params.value >= Math.max(40, maxPressure * 0.08) ? formatNumber(params.value) : ''
        }
      },
      {
        name: '关注率',
        type: 'line',
        yAxisIndex: 1,
        smooth: true,
        data: list.map((item) => clampPercent(item.concernPercentValue)),
        symbolSize: 7,
        z: 4,
        lineStyle: { width: 3, color: '#0f766e' },
        itemStyle: { color: '#0f766e', borderColor: '#ffffff', borderWidth: 2 },
        areaStyle: { color: 'rgba(20, 184, 166, 0.08)' },
        label: {
          show: true,
          position: 'top',
          color: '#0f766e',
          fontSize: 11,
          fontWeight: 850,
          backgroundColor: 'rgba(236,253,245,0.9)',
          borderColor: 'rgba(15,118,110,0.2)',
          borderWidth: 1,
          borderRadius: 8,
          padding: [2, 5],
          formatter: (params: any) => {
            const value = Number(params.value);
            if (!Number.isFinite(value)) return '';
            return value > 0 && value < maxRate && (value >= baselinePercent || value >= maxRate * 0.8)
              ? `${formatNumber(value)}%`
              : '';
          }
        },
        markLine: {
          symbol: 'none',
          label: {
            formatter: `关注率基线 ${formatNumber(baselinePercent)}%`,
            position: 'insideEndTop',
            distance: 8,
            color: '#475569',
            fontWeight: 800,
            backgroundColor: 'rgba(255,255,255,0.82)',
            borderRadius: 4,
            padding: [2, 4],
            textShadowColor: 'rgba(255,255,255,0.95)',
            textShadowBlur: 4
          },
          lineStyle: { color: '#64748b', type: 'dashed', width: 1.5 },
          data: [{ yAxis: baselinePercent }]
        },
        markPoint: maxRate > 0 ? {
          symbol: 'circle',
          symbolSize: 11,
          label: {
            formatter: `峰值 ${formatNumber(maxRate)}%`,
            position: 'top',
            distance: 12,
            color: '#ffffff',
            fontSize: 10,
            fontWeight: 850,
            backgroundColor: maxRate >= 20 ? '#ef4444' : '#0f766e',
            borderRadius: 12,
            padding: [4, 8],
            shadowColor: 'rgba(15,23,42,0.18)',
            shadowBlur: 8,
            shadowOffsetY: 3
          },
          itemStyle: {
            color: maxRate >= 20 ? '#ef4444' : '#0f766e',
            borderColor: 'rgba(255,255,255,0.88)',
            borderWidth: 1,
            shadowBlur: 8,
            shadowColor: 'rgba(239,68,68,0.2)'
          },
          data: [{ type: 'max', name: '关注率峰值' }]
        } : undefined,
        markArea: recentStart < 0 ? undefined : {
          label: { show: false },
          itemStyle: { color: 'rgba(20, 184, 166, 0.075)' },
          data: [[
            { xAxis: shortDate(list[recentStart]?.dateText) },
            { xAxis: shortDate(list[recentEnd]?.dateText) }
          ]]
        }
      }
    ]
  };
}

function buildSingleAnomalyTrendOption(group: AnyRecord) {
  const rows = readDailyCounts(group);
  const list = rows.length > 0 ? rows : [{
    dateText: '--',
    count: 0,
    cumulativeCount: 0,
    anomalyCount: 0,
    cumulativeAnomalyCount: 0,
    sampleEvidenceCount: 0,
    cumulativeSampleEvidenceCount: 0,
    valueKind: 'anomalyRecord'
  }];
  const accent = severityAccent(group.severity);
  const usesSampleEvidence = list.some((item) => text(item.valueKind) === 'sampleEvidence');
  const unitLabel = usesSampleEvidence ? '样本证据' : '异常记录';
  const maxDailyCount = Math.max(0, ...list.map((item) => num(item.count)));
  const maxCumulativeCount = Math.max(0, ...list.map((item) => num(item.cumulativeCount)));
  const lastCumulative = list[list.length - 1];
  const lastCumulativeValue = num(lastCumulative?.cumulativeCount);
  return {
    tooltip: {
      ...chartTooltipStyle,
      trigger: 'axis',
      formatter: (params: any[]) => {
        const index = params?.[0]?.dataIndex ?? 0;
        const item = list[index] ?? {};
        const lines = [
          text(item.dateText, '--'),
          `新增${unitLabel} ${formatNumber(num(item.count))} 条`,
          `累计${unitLabel} ${formatNumber(num(item.cumulativeCount))} 条`
        ];
        if (usesSampleEvidence) {
          lines.push(`对应异常记录 ${formatNumber(num(item.anomalyCount))} 条`);
          lines.push(`累计异常记录 ${formatNumber(num(item.cumulativeAnomalyCount))} 条`);
        }
        lines.push(`覆盖节奏 ${list.length > 1 ? '多日持续' : '单日集中'}`);
        lines.push(`等级 ${text(group.severity, '关注')}`);
        return lines.join('<br/>');
      }
    },
    legend: {
      left: 8,
      top: 2,
      textStyle: { color: '#475569', fontSize: 12 },
      itemWidth: 14,
      itemHeight: 8
    },
    grid: { left: 56, right: 92, top: 66, bottom: 42 },
    xAxis: {
      type: 'category',
      data: list.map((item) => shortDate(item.dateText)),
      axisLabel: chartAxisLabel,
      axisTick: { show: false },
      axisLine: { lineStyle: { color: 'rgba(148, 163, 184, 0.34)' } }
    },
    yAxis: {
      type: 'value',
      minInterval: 1,
      axisLabel: chartAxisLabel,
      splitLine: { lineStyle: { color: 'rgba(148, 163, 184, 0.16)', type: 'dashed' } }
    },
    series: [
      {
        name: `新增${unitLabel}`,
        type: 'bar',
        data: list.map((item) => item.count),
        barMaxWidth: 28,
        z: 4,
        itemStyle: {
          borderRadius: [7, 7, 0, 0],
          color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
            { offset: 0, color: accent },
            { offset: 1, color: 'rgba(148, 163, 184, 0.2)' }
          ])
        },
        label: {
          show: true,
          position: 'insideTop',
          distance: 3,
          color: '#ffffff',
          fontSize: 11,
          fontWeight: 850,
          textBorderColor: 'rgba(127,29,29,0.2)',
          textBorderWidth: 2,
          textShadowColor: 'rgba(15,23,42,0.22)',
          textShadowBlur: 4,
          formatter: (params: any) => params.value > 0 ? `+${formatNumber(params.value)}` : ''
        },
        labelLayout: { hideOverlap: true },
        markPoint: maxDailyCount > 0 ? {
          symbol: 'circle',
          symbolSize: 10,
          symbolOffset: [0, -14],
          label: {
            formatter: '单日峰值',
            position: 'top',
            distance: 12,
            color: '#ffffff',
            fontSize: 10,
            fontWeight: 850,
            backgroundColor: accent,
            borderRadius: 12,
            padding: [4, 8],
            shadowColor: 'rgba(15,23,42,0.18)',
            shadowBlur: 8,
            shadowOffsetY: 3
          },
          itemStyle: {
            color: accent,
            borderColor: 'rgba(255,255,255,0.88)',
            borderWidth: 1,
            shadowBlur: 10,
            shadowColor: 'rgba(239,68,68,0.2)'
          },
          data: [{ type: 'max', name: '单日峰值' }]
        } : undefined
      },
      {
        name: '平均节奏',
        type: 'line',
        data: list.map(() => list.length > 0 ? maxCumulativeCount / list.length : 0),
        symbol: 'none',
        lineStyle: { color: 'rgba(100, 116, 139, 0.46)', type: 'dashed', width: 1.4 },
        tooltip: { show: false },
        label: { show: false },
        z: 1
      },
      {
        name: `累计${unitLabel}`,
        type: 'line',
        step: 'middle',
        smooth: false,
        showSymbol: false,
        symbolSize: 0,
        data: list.map((item) => item.cumulativeCount),
        z: 2,
        lineStyle: {
          width: 2.6,
          color: '#0f766e',
          shadowBlur: 6,
          shadowColor: 'rgba(15,118,110,0.14)'
        },
        itemStyle: { color: '#0f766e', borderColor: '#ffffff', borderWidth: 2 },
        areaStyle: { color: 'rgba(20, 184, 166, 0.08)' },
        label: {
          show: false
        },
        markPoint: lastCumulativeValue > 0 ? {
          symbol: 'circle',
          symbolSize: 8,
          label: {
            formatter: `累计 ${formatNumber(lastCumulativeValue)}`,
            position: 'right',
            distance: 8,
            color: '#0f766e',
            fontSize: 11,
            fontWeight: 850,
            backgroundColor: 'rgba(236,253,245,0.94)',
            borderColor: 'rgba(15,118,110,0.26)',
            borderWidth: 1,
            borderRadius: 10,
            padding: [3, 7],
            shadowColor: 'rgba(15,23,42,0.08)',
            shadowBlur: 8,
            shadowOffsetY: 2
          },
          itemStyle: {
            color: '#0f766e',
            borderColor: '#ffffff',
            borderWidth: 2
          },
          data: [{
            name: `累计${unitLabel}`,
            coord: [shortDate(lastCumulative?.dateText), lastCumulativeValue]
          }]
        } : undefined,
        labelLayout: { hideOverlap: true }
      },
    ]
  };
}

function buildSingleAnomalyAiAnalysis(group: AnyRecord) {
  const aiText = text(group.aiAnalysisText);
  if (aiText) return aiText;

  const issue = text(group.issue, text(group.dimension, '当前异常'));
  if (group.isAiBusy) return issue ? `${issue} 的独立 AI 分析正在生成。` : '独立 AI 分析正在生成。';
  const statusText = text(group.aiStatusText);
  if (statusText) return issue ? `${issue}：${statusText}` : statusText;
  return issue ? `${issue} 的独立 AI 分析尚未生成。` : '独立 AI 分析尚未生成。';
}
