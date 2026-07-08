import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import * as echarts from 'echarts';
import ReactMarkdown from 'react-markdown';
import { OverallTrendPage } from './OverallTrendPage';
import {
  Activity,
  BrainCircuit,
  ClipboardCopy,
  Database,
  Factory,
  FileDown,
  FileText,
  FolderCog,
  Gauge,
  RefreshCcw,
  Settings2,
  SlidersHorizontal,
  Table2,
  X
} from 'lucide-react';

type AnyRecord = Record<string, any>;

declare global {
  interface Window {
    chrome?: {
      webview?: {
        postMessage: (message: unknown) => void;
        addEventListener: (event: 'message', handler: (event: { data: HostEnvelope }) => void) => void;
        removeEventListener: (event: 'message', handler: (event: { data: HostEnvelope }) => void) => void;
      };
    };
  }
}

interface HostEnvelope {
  type: string;
  payload?: AnyRecord;
}

interface WorkspaceState {
  schemaVersion?: string;
  task?: AnyRecord;
  commands?: AnyRecord;
  busy?: AnyRecord;
  dashboard?: AnyRecord;
  fullReport?: AnyRecord;
  detailIndex?: AnyRecord;
}

interface DetailPayload {
  detailId?: string;
  detailKind?: string;
  depth?: number;
  accentColor?: string;
  primaryEvidenceKind?: string;
  label?: string;
  title?: string;
  summary?: string;
  metrics?: AnyRecord[];
  sections?: AnyRecord[];
  evidenceItems?: AnyRecord[];
  table?: AnyRecord | null;
  aiState?: AnyRecord;
}

const emptyState: WorkspaceState = {
  task: {
    processName: 'B2B 扣合',
    analysisMode: '单机分析',
    analysisRange: '参数待配置',
    statusText: '等待 B2B 单机工作区初始化。'
  },
  commands: {},
  busy: {},
  dashboard: { hasData: false, signals: [], trendItems: [], anomalyItems: [] },
  fullReport: {}
};

function postToHost(action: string, payload: AnyRecord = {}) {
  window.chrome?.webview?.postMessage({ action, ...payload });
}

function asArray<T = AnyRecord>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

function text(value: unknown, fallback = '') {
  return typeof value === 'string' && value.trim() ? value : fallback;
}

function processLabel(value: unknown) {
  const label = text(value, 'B2B 扣合');
  return label.trim().toUpperCase() === 'B2B' ? 'B2B 扣合' : label;
}

function num(value: unknown, fallback = 0) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function numberOrNull(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const normalized = text(value).replace(/,/g, '');
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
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

function buildPercentEvaluation(valueText: unknown, reference: unknown) {
  const value = percentOrNull(valueText);
  const baseline = percentOrNull(reference);
  if (value === null) return null;

  if (baseline === null) {
    if (value >= 20) return { label: '关注率偏高', tone: 'high' };
    if (value >= 10) return { label: '进入关注区', tone: 'warn' };
    return { label: '低关注率', tone: 'stable' };
  }

  const delta = value - baseline;
  const deltaText = `${delta >= 0 ? '+' : ''}${delta.toFixed(1)}pct`;
  if (value >= 20 || delta >= 8) return { label: `明显偏高 ${deltaText}`, tone: 'high' };
  if (value >= 10 || delta >= 2.5) return { label: `进入关注区 ${deltaText}`, tone: 'warn' };
  if (delta <= -8) return { label: `明显偏低 ${deltaText}`, tone: 'low' };
  if (delta <= -2.5) return { label: `略低于基线 ${deltaText}`, tone: 'low' };
  return { label: `低位接近基线 ${deltaText}`, tone: 'stable' };
}

function buildCountEvaluation(count: number, hasEvidence = count > 0) {
  if (!hasEvidence || count <= 0) return { label: '观察项', tone: 'neutral' };
  if (count >= 3) return { label: '信号集中', tone: 'high' };
  if (count >= 2) return { label: '多组信号', tone: 'warn' };
  return { label: '单组信号', tone: 'stable' };
}

function buildShareEvaluation(value: unknown) {
  const percent = percentOrNull(value);
  if (percent === null) return null;
  if (percent >= 50) return { label: '占比集中', tone: 'high' };
  if (percent >= 20) return { label: '占比明显', tone: 'warn' };
  if (percent > 0) return { label: '少量出现', tone: 'stable' };
  return { label: '未出现', tone: 'neutral' };
}

function buildStrengthEvaluation(value: unknown) {
  const percent = clampPercent(value);
  if (percent >= 75) return { label: '波动靠前', tone: 'high' };
  if (percent >= 45) return { label: '波动明显', tone: 'warn' };
  if (percent > 0) return { label: '轻微波动', tone: 'stable' };
  return { label: '无明显波动', tone: 'neutral' };
}

function riskColor(value: number) {
  if (value >= 20) return '#ef4444';
  if (value >= 10) return '#f59e0b';
  return '#10b981';
}

const chartTooltipStyle = {
  backgroundColor: 'rgba(15, 23, 42, 0.9)',
  borderColor: 'rgba(148, 163, 184, 0.24)',
  borderWidth: 1,
  textStyle: { color: '#f8fafc' },
  extraCssText: 'border-radius:8px;box-shadow:0 18px 42px rgba(15,23,42,.24);backdrop-filter:blur(10px);'
};

const chartAxisLabel = { color: '#64748b', fontSize: 11 };

function App() {
  const [state, setState] = useState<WorkspaceState>(emptyState);
  const [detail, setDetail] = useState<DetailPayload | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [detailClosing, setDetailClosing] = useState(false);
  const [reportClosing, setReportClosing] = useState(false);
  const [lastError, setLastError] = useState('');

  useEffect(() => {
    const handler = (event: { data: HostEnvelope }) => {
      const message = event.data;
      if (!message || typeof message.type !== 'string') return;

      if (message.type === 'state') {
        setState((message.payload ?? emptyState) as WorkspaceState);
      } else if (message.type === 'detail') {
        setDetail((message.payload ?? null) as DetailPayload | null);
      } else if (message.type === 'commandResult') {
        setLastError('');
      } else if (message.type === 'error') {
        setLastError(text(message.payload?.message, '宿主消息处理失败。'));
      }
    };

    window.chrome?.webview?.addEventListener('message', handler);
    postToHost('ready');
    return () => window.chrome?.webview?.removeEventListener('message', handler);
  }, []);

  const task = state.task ?? {};
  const commands = state.commands ?? {};
  const busy = state.busy ?? {};
  const dashboard = state.dashboard ?? {};
  const fullReport = state.fullReport ?? {};
  const hasData = Boolean(dashboard.hasData);
  const isBusy = Boolean(busy.isLoadingProcessData || busy.isGeneratingDashboard || busy.isGeneratingSmallAi);
  const signals = asArray(dashboard.signals);
  const trendItems = asArray(dashboard.trendItems);
  const jumpItems = asArray(dashboard.jumpItems);
  const metricItems = asArray(dashboard.metricItems);
  const keyFactorItems = asArray(dashboard.keyFactorFocusItems);
  const recentTrend = trendItems.find((item) => item.isRecentWindow) ?? trendItems[trendItems.length - 1] ?? {};
  const concernPercent = clampPercent(dashboard.recentConcernRateText || recentTrend.concernPercentValue);
  const periodBaselinePercent = clampPercent(dashboard.periodConcernRateText);

  function openDetail(detailId: string) {
    if (!detailId) return;
    setDetailClosing(false);
    postToHost('requestDetail', { detailId });
  }

  function handleFullReport() {
    if (fullReport.hasReport) {
      setReportClosing(false);
      setReportOpen(true);
      return;
    }
    postToHost('generateFullReport');
  }

  function closeDetail() {
    setDetailClosing(true);
    window.setTimeout(() => {
      setDetail(null);
      setDetailClosing(false);
    }, 190);
  }

  function closeReport() {
    setReportClosing(true);
    window.setTimeout(() => {
      setReportOpen(false);
      setReportClosing(false);
    }, 190);
  }

  return (
    <div className="workspace executive-workspace">
      {lastError && (
        <div className="toast error">
          {lastError}
          <button onClick={() => setLastError('')}><X size={14} /></button>
        </div>
      )}

      <header className="executive-topbar">
        <div className="brand-block">
          <span className="brand-icon"><Factory /></span>
          <div>
            <p>{text(task.analysisRange, 'B2B 单机')}</p>
            <h1>{processLabel(task.processName)} 工艺</h1>
          </div>
        </div>
        <div className="scope-chips">
          <span>{text(task.analysisMode, '单机分析')}</span>
          <span>{text(task.rangeText, '--')}</span>
          <span>{text(task.variantCode, 'B2B')}</span>
        </div>
        <HeaderDataEntries commands={commands} />
        <CommandDock commands={commands} />
      </header>

      <main className="executive-grid single-column">
        <DiagnosisWorkspacePage
          task={task}
          dashboard={dashboard}
          signals={signals}
          hasData={hasData}
          isBusy={isBusy}
          busy={busy}
          concernPercent={concernPercent}
          periodBaselinePercent={periodBaselinePercent}
          keyFactorItems={keyFactorItems}
          trendItems={trendItems}
          jumpItems={jumpItems}
          metricItems={metricItems}
          onDetail={openDetail}
          fullReport={fullReport}
          commands={commands}
          onFullReport={handleFullReport}
          onOpenReport={() => {
            setReportClosing(false);
            setReportOpen(true);
          }}
        />
      </main>

      {detail && (
        <B2BDetailModal
          detail={detail}
          closing={detailClosing}
          onClose={closeDetail}
          onDrilldown={(next) => setDetail(next)}
        />
      )}
      {reportOpen && <ReportModal text={text(fullReport.text)} closing={reportClosing} onClose={closeReport} />}
    </div>
  );
}

function DiagnosisWorkspacePage({
  task,
  dashboard,
  signals,
  hasData,
  isBusy,
  busy,
  concernPercent,
  periodBaselinePercent,
  keyFactorItems,
  trendItems,
  jumpItems,
  metricItems,
  onDetail,
  fullReport,
  commands,
  onFullReport,
  onOpenReport
}: {
  task: AnyRecord;
  dashboard: AnyRecord;
  signals: AnyRecord[];
  hasData: boolean;
  isBusy: boolean;
  busy: AnyRecord;
  concernPercent: number;
  periodBaselinePercent: number;
  keyFactorItems: AnyRecord[];
  trendItems: AnyRecord[];
  jumpItems: AnyRecord[];
  metricItems: AnyRecord[];
  onDetail: (detailId: string) => void;
  fullReport: AnyRecord;
  commands: AnyRecord;
  onFullReport: () => void;
  onOpenReport: () => void;
}) {
  const analysisReveal = useAnalysisRevealState(isBusy, hasData);
  const showDashboardCards = !isBusy;
  const revealWaiting = showDashboardCards && hasData && !analysisReveal.animationReady && !analysisReveal.isRevealing;

  return (
    <section className={`main-stage ${isBusy ? 'analysis-running' : ''} ${revealWaiting ? 'analysis-reveal-waiting' : ''} ${analysisReveal.isRevealing ? 'analysis-reveal-running' : ''}`}>
      <section className="hero-composition">
        <ProcessVisualCard
          task={task}
          signals={signals}
          hasData={hasData}
          isBusy={isBusy}
          busy={busy}
          onDetail={onDetail}
        />
        {showDashboardCards && (
          <>
            <HealthGaugeCard
              concernPercent={concernPercent}
              baselinePercent={periodBaselinePercent}
              dashboard={dashboard}
              isBusy={isBusy}
              animationReady={analysisReveal.animationReady}
              onDetail={onDetail}
            />
            <ReportOutputCard
              busy={busy}
              fullReport={fullReport}
              commands={commands}
              onFullReport={onFullReport}
              onOpenReport={onOpenReport}
            />
          </>
        )}
      </section>

      {hasData && showDashboardCards ? (
        <>
          <FactorBoard
            items={keyFactorItems}
            animationReady={analysisReveal.animationReady}
            onDetail={onDetail}
          />

          <OverallTrendPage
            dashboard={dashboard}
            hasData={hasData}
            isBusy={isBusy}
            trendItems={trendItems}
            jumpItems={jumpItems}
            metricItems={metricItems}
            baselinePercent={periodBaselinePercent}
            animationReady={analysisReveal.animationReady}
            onDetail={onDetail}
          />
        </>
      ) : !isBusy ? (
        <EmptyVisualState isBusy={isBusy} busyText={text(busy.centralText, '正在读取本地样本、对齐 SN 并生成图表看板')} />
      ) : null}
    </section>
  );
}

function CommandDock({ commands }: { commands: AnyRecord }) {
  return (
    <div className="command-dock">
      <IconButton label="任务" icon={<FolderCog />} onClick={() => postToHost('openTaskSetup')} />
      <IconButton label="数据" icon={<SlidersHorizontal />} onClick={() => postToHost('openDataConfirm')} />
      <IconButton
        label={text(commands.generateDashboardText, '生成')}
        icon={<RefreshCcw />}
        intent="primary"
        disabled={!commands.canGenerateDashboard}
        onClick={() => postToHost('generateDashboard')}
      />
    </div>
  );
}

function HeaderDataEntries({ commands }: { commands: AnyRecord }) {
  return (
    <div className="topbar-data-actions" aria-label="本地数据入口">
      <button disabled={!commands.canOpenDataEntries} onClick={() => postToHost('openSnData')}><Database size={15} />SN</button>
      <button disabled={!commands.canOpenDataEntries} onClick={() => postToHost('openFixedParameters')}><Settings2 size={15} />参数</button>
      <button disabled={!commands.canOpenDataEntries} onClick={() => postToHost('openMetricStatistics')}><Table2 size={15} />统计</button>
    </div>
  );
}

function useAnalysisRevealState(isBusy: boolean, hasData: boolean) {
  const [isRevealing, setIsRevealing] = useState(false);
  const [animationReady, setAnimationReady] = useState(true);
  const wasBusyRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    timersRef.current.forEach((timer) => window.clearTimeout(timer));
    timersRef.current = [];

    if (isBusy) {
      wasBusyRef.current = true;
      setIsRevealing(false);
      setAnimationReady(false);
      return undefined;
    }

    if (wasBusyRef.current && hasData) {
      wasBusyRef.current = false;
      setIsRevealing(true);
      setAnimationReady(false);
      timersRef.current = [
        window.setTimeout(() => setAnimationReady(true), 1770),
        window.setTimeout(() => setIsRevealing(false), 3900)
      ];
      return () => {
        timersRef.current.forEach((timer) => window.clearTimeout(timer));
        timersRef.current = [];
      };
    }

    if (!hasData) {
      setIsRevealing(false);
    }
    setAnimationReady(true);
    return undefined;
  }, [isBusy, hasData]);

  return { isRevealing, animationReady };
}

function buildAnalysisStreamCandidates(busy: AnyRecord, task: AnyRecord) {
  const direct = [
    busy.centralText,
    busy.inlineStatusText,
    busy.statusText,
    busy.stageText,
    busy.currentStepText,
    busy.progressText
  ]
    .map((value) => text(value))
    .filter(Boolean);
  const processName = processLabel(task.processName);
  const rangeText = text(task.rangeText, text(task.scopeText, '日期范围'));
  return [
    ...direct,
    `正在建模 ${processName} / ${rangeText} 数据并生成图表...`,
    '读取 SN、固定参数、压力曲线与过程指标...',
    '对齐生产日期、对象分组和有效样本窗口...',
    '计算关注率、压力曲线异常与样本证据...',
    '聚合 TOP 异常、关键因子和波动指标...',
    '生成 BOSS 看板结构与卡片结论...'
  ].filter((value, index, array) => value && array.indexOf(value) === index);
}

function AnalysisInfoStream({
  isBusy,
  hasData,
  busy,
  task
}: {
  isBusy: boolean;
  hasData: boolean;
  busy: AnyRecord;
  task: AnyRecord;
}) {
  const [lines, setLines] = useState<Array<{ id: number; text: string }>>([]);
  const [visible, setVisible] = useState(false);
  const [isSettling, setIsSettling] = useState(false);
  const idRef = useRef(0);
  const indexRef = useRef(0);
  const wasBusyRef = useRef(false);
  const candidates = useMemo(() => buildAnalysisStreamCandidates(busy, task), [busy, task]);

  useEffect(() => {
    const appendLine = (value: string) => {
      const next = text(value);
      if (!next) return;
      idRef.current += 1;
      setLines((current) => {
        if (current[0]?.text === next) return current;
        return [{ id: idRef.current, text: next }, ...current].slice(0, 5);
      });
    };

    if (isBusy) {
      wasBusyRef.current = true;
      setVisible(true);
      setIsSettling(false);
      appendLine(candidates[indexRef.current % Math.max(1, candidates.length)] ?? '正在生成分析任务...');
      const interval = window.setInterval(() => {
        indexRef.current += 1;
        appendLine(candidates[indexRef.current % Math.max(1, candidates.length)] ?? '正在生成分析任务...');
      }, 1725);
      return () => window.clearInterval(interval);
    }

    if (wasBusyRef.current) {
      wasBusyRef.current = false;
      setVisible(true);
      setIsSettling(false);
      appendLine(hasData ? '分析完成，正在展开看板卡片...' : '分析流程已结束，等待结果确认...');
      const settleTimer = window.setTimeout(() => setIsSettling(true), 3900);
      const hideTimer = window.setTimeout(() => {
        setVisible(false);
        setLines([]);
        setIsSettling(false);
      }, 6300);
      return () => {
        window.clearTimeout(settleTimer);
        window.clearTimeout(hideTimer);
      };
    }

    return undefined;
  }, [isBusy, hasData, candidates]);

  if (!visible || lines.length === 0) return null;

  return (
    <div className={`analysis-info-stream ${isSettling ? 'is-settling' : ''}`} aria-live="polite">
      <ul>
        {lines.map((line) => <li key={line.id}>{line.text}</li>)}
      </ul>
    </div>
  );
}

function ProcessVisualCard({
  task,
  signals,
  hasData,
  isBusy,
  busy,
  onDetail
}: {
  task: AnyRecord;
  signals: AnyRecord[];
  hasData: boolean;
  isBusy: boolean;
  busy: AnyRecord;
  onDetail: (detailId: string) => void;
}) {
  return (
    <section className="process-visual-card">
      <AnalysisInfoStream isBusy={isBusy} hasData={hasData} busy={busy} task={task} />
      <ProcessSchematic />
      <div className="visual-content">
        <div className="visual-metrics">
          {signals.slice(0, 3).map((item) => (
            <button
              key={item.detailId || item.title}
              onClick={(event) => {
                event.stopPropagation();
                onDetail(text(item.detailId));
              }}
            >
              <span>{text(item.title)}</span>
              <strong>{text(item.value, '--')}</strong>
            </button>
          ))}
          {signals.length === 0 && (
            <>
              <button><span>有效样本</span><strong>--</strong></button>
              <button><span>关注率</span><strong>--</strong></button>
              <button><span>生产日</span><strong>--</strong></button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function ProcessSchematic({ compact }: { compact?: boolean }) {
  const pinXs = Array.from({ length: 18 }, (_, index) => 104 + index * 8);
  const fixturePins = Array.from({ length: 24 }, (_, index) => 206 + index * 10);
  const springXs = Array.from({ length: 20 }, (_, index) => 228 + index * 10);
  const holeXs = Array.from({ length: 16 }, (_, index) => 400 + index * 15);

  return (
    <div className={`process-schematic ${compact ? 'compact' : ''}`} aria-hidden="true">
      <svg className="assembly-svg" viewBox="0 0 760 390" role="img">
        <defs>
          <linearGradient id="part-magenta" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#f472d0" />
            <stop offset="1" stopColor="#c026d3" />
          </linearGradient>
          <linearGradient id="fixture-blue" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#93c5fd" />
            <stop offset="0.45" stopColor="#5b78c7" />
            <stop offset="1" stopColor="#1d4ed8" />
          </linearGradient>
          <linearGradient id="fixture-surface" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#e8eefb" />
            <stop offset="1" stopColor="#9fb2de" />
          </linearGradient>
          <linearGradient id="clamp-gold" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#fde68a" />
            <stop offset="1" stopColor="#b7791f" />
          </linearGradient>
          <filter id="soft-shadow" x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow dx="0" dy="18" stdDeviation="14" floodColor="#0f172a" floodOpacity="0.22" />
          </filter>
        </defs>

        <ellipse className="assembly-shadow left" cx="190" cy="276" rx="142" ry="35" />
        <ellipse className="assembly-shadow right" cx="518" cy="284" rx="214" ry="43" />

        <g className="part-group magenta-part" transform="rotate(-23 168 180)">
          <path
            className="part-body"
            d="M76 122 Q76 104 94 104 L230 104 Q247 104 247 121 L247 145 Q265 151 265 168 L265 237 Q265 256 246 256 L89 256 Q70 256 70 237 L70 177 Q70 160 84 154 Z"
            filter="url(#soft-shadow)"
          />
          <rect className="part-cavity" x="100" y="142" width="132" height="76" rx="12" />
          <rect className="part-rail" x="113" y="153" width="106" height="10" rx="5" />
          <rect className="part-rail" x="113" y="197" width="106" height="10" rx="5" />
          {pinXs.map((x) => (
            <g key={`part-pin-${x}`} className="part-pin">
              <rect x={x} y="166" width="4" height="22" rx="2" />
              <rect x={x} y="132" width="4" height="14" rx="2" />
              <rect x={x} y="214" width="4" height="14" rx="2" />
            </g>
          ))}
          <rect className="part-endcap" x="91" y="154" width="20" height="54" rx="7" />
          <rect className="part-endcap" x="222" y="154" width="20" height="54" rx="7" />
          <path className="part-lock-face" d="M98 138 L236 138 L244 178 L236 218 L98 218 L90 178 Z" />
        </g>

        <g className="fixture-group" transform="rotate(-14 526 173)">
          <path
            className="fixture-body"
            d="M356 104 Q356 83 379 83 L673 83 Q696 83 696 106 L696 239 Q696 262 673 262 L379 262 Q356 262 356 239 Z"
            filter="url(#soft-shadow)"
          />
          <path className="fixture-surface" d="M386 119 L667 119 L667 230 L386 230 Z" />
          <g className="buckle-seat">
            <rect className="seat-pocket" x="414" y="140" width="226" height="74" rx="16" />
            <rect className="contact-bed" x="440" y="154" width="174" height="46" rx="10" />
            <rect className="lock-bar upper" x="430" y="130" width="194" height="8" rx="4" />
            <rect className="lock-bar lower" x="430" y="216" width="194" height="8" rx="4" />
          </g>
          <g className="snap-energy">
            <circle className="snap-core" cx="526" cy="177" r="10" />
            <circle className="snap-ring ring-one" cx="526" cy="177" r="28" />
            <circle className="snap-ring ring-two" cx="526" cy="177" r="50" />
          </g>
          <path className="fixture-slot" d="M418 138 L636 138 L636 158 L418 158 Z" />
          <path className="fixture-slot lower" d="M418 190 L636 190 L636 210 L418 210 Z" />
          {holeXs.map((x) => (
            <g key={`hole-${x}`} className="fixture-holes">
              <circle cx={x} cy="124" r="2.8" />
              <circle cx={x} cy="236" r="2.8" />
            </g>
          ))}
          {fixturePins.map((x) => (
            <g key={`fixture-pin-${x}`} className="fixture-pin">
              <circle cx={x + 210} cy="166" r="2.7" />
              <circle cx={x + 210} cy="182" r="2.7" />
            </g>
          ))}
          {springXs.map((x) => (
            <path key={`spring-${x}`} className="spring" d={`M${x + 206} 137 l5 8 l-5 8 l5 8 l-5 8 l5 8 l-5 8 l5 8 l-5 8`} />
          ))}
          <g className="clamp left-clamp">
            <rect x="384" y="134" width="43" height="78" rx="8" />
            <path d="M391 145 L420 145 L420 201 L391 201 Z" />
          </g>
          <g className="clamp right-clamp">
            <rect x="626" y="134" width="43" height="78" rx="8" />
            <path d="M633 145 L662 145 L662 201 L633 201 Z" />
          </g>
          <g className="snap-hooks">
            <path className="hook top-left" d="M404 144 q18 -12 36 2 l-8 14 q-15 -8 -30 2 Z" />
            <path className="hook bottom-left" d="M404 210 q18 12 36 -2 l-8 -14 q-15 8 -30 -2 Z" />
            <path className="hook top-right" d="M650 144 q-18 -12 -36 2 l8 14 q15 -8 30 2 Z" />
            <path className="hook bottom-right" d="M650 210 q-18 12 -36 -2 l8 -14 q15 8 30 -2 Z" />
          </g>
          <rect className="blue-rail top" x="378" y="100" width="304" height="18" rx="8" />
          <rect className="blue-rail bottom" x="378" y="230" width="304" height="18" rx="8" />
          <g className="buckle-press-head">
            <rect x="444" y="76" width="164" height="28" rx="8" />
            <rect x="470" y="103" width="112" height="18" rx="6" />
          </g>
        </g>
      </svg>
    </div>
  );
}

function HealthGaugeCard({
  concernPercent,
  baselinePercent,
  dashboard,
  isBusy,
  animationReady,
  onDetail
}: {
  concernPercent: number;
  baselinePercent: number;
  dashboard: AnyRecord;
  isBusy: boolean;
  animationReady: boolean;
  onDetail: (detailId: string) => void;
}) {
  const cardRef = useRef<HTMLElement | null>(null);
  const visibleRef = useRef(false);
  const frameRef = useRef<number | null>(null);
  const runIdRef = useRef(0);
  const [displayPercent, setDisplayPercent] = useState(0);
  const evaluation = buildPercentEvaluation(concernPercent, baselinePercent);
  const displayGaugeOption = useMemo(() => buildGaugeOption(displayPercent), [displayPercent]);

  useEffect(() => {
    const element = cardRef.current;
    if (!element) return;
    visibleRef.current = false;

    const stopFrame = () => {
      if (frameRef.current !== null) {
        window.cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
    };

    if (!animationReady) {
      stopFrame();
      setDisplayPercent(0);
      return undefined;
    }

    const play = () => {
      const target = Number(concernPercent.toFixed(1));
      runIdRef.current += 1;
      const runId = runIdRef.current;
      const start = performance.now();
      const duration = 2175;
      stopFrame();
      setDisplayPercent(0);

      const tick = (now: number) => {
        if (runIdRef.current !== runId) return;
        const progress = Math.min(1, Math.max(0, (now - start) / duration));
        const eased = 1 - Math.pow(1 - progress, 3);
        setDisplayPercent(Number((target * eased).toFixed(1)));
        if (progress < 1) {
          frameRef.current = window.requestAnimationFrame(tick);
        } else {
          setDisplayPercent(target);
          frameRef.current = null;
        }
      };

      frameRef.current = window.requestAnimationFrame(tick);
    };

    const enter = () => {
      if (visibleRef.current) return;
      visibleRef.current = true;
      play();
    };

    let observer: IntersectionObserver | null = null;
    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            enter();
          } else {
            visibleRef.current = false;
            stopFrame();
          }
        });
      }, { threshold: 0.18 });
      observer.observe(element);
    }

    window.requestAnimationFrame(() => {
      if (isChartInViewport(element)) {
        enter();
      }
    });

    return () => {
      observer?.disconnect();
      stopFrame();
    };
  }, [concernPercent, animationReady]);

  return (
    <section ref={cardRef} className="health-card" onClick={() => onDetail('card:recent_status')}>
      <div className="panel-heading">
        <span><Gauge /></span>
        <div>
          <h3>工艺健康</h3>
          <p>{text(dashboard.recentStatusText, '近期关注率')}</p>
        </div>
      </div>
      <Chart option={displayGaugeOption} height={238} onceKey="main:health-gauge" />
      <div className="health-footer">
        <strong style={{ color: riskColor(concernPercent) }}>{text(dashboard.recentConcernRateText, `${concernPercent.toFixed(0)}%`)}</strong>
        <span>
          {evaluation && <b className={`main-evaluation ${evaluation.tone}`}>{evaluation.label}</b>}
          {isBusy ? 'AI 更新中' : ''}
        </span>
      </div>
    </section>
  );
}

function factorHasEvidence(item: AnyRecord) {
  return Boolean(item.hasCurrentEvidence)
    || num(item.evidenceCount) > 0
    || Boolean(text(item.evidenceText))
    || Boolean(text(item.dataSummaryText));
}

function factorEvidenceCount(item: AnyRecord) {
  return Math.max(0, num(item.evidenceCount));
}

function factorToneInfo(item: AnyRecord, hasEvidence = factorHasEvidence(item)) {
  const heatText = text(item.heatText);
  const color = text(item.heatColor).toLowerCase();
  const evidenceCount = factorEvidenceCount(item);
  const isHigh = heatText.includes('高') || heatText.includes('异常') || color.includes('dc2626') || evidenceCount >= 3;
  if (isHigh) return { label: text(item.heatText, '高关注'), tone: 'high', color: '#dc2626' };
  if (!hasEvidence) return { label: '无强信号', tone: 'neutral', color: '#94a3b8' };
  if (heatText.includes('关注') || heatText.includes('波动')) return { label: text(item.heatText, '关注'), tone: 'warn', color: '#b45309' };
  return { label: text(item.heatText, '稳定'), tone: 'stable', color: '#0f766e' };
}

function factorEvidenceRows(item: AnyRecord) {
  return asArray(item.evidenceItems)
    .filter((row) => text(row.name) || text(row.value) || text(row.detail) || text(row.source))
    .slice(0, 5);
}

function factorEvidenceMagnitude(row: AnyRecord) {
  const raw = [row.value, row.detail]
    .map((value) => text(value))
    .filter(Boolean)
    .join(' ');
  if (!raw) return null;

  const normalized = raw.replace(/,/g, '');
  const percentMatch = normalized.match(/-?\d+(?:\.\d+)?\s*%/);
  if (percentMatch) {
    return { value: Math.abs(Number(percentMatch[0].replace('%', ''))), isPercent: true };
  }

  const numberMatch = normalized.match(/-?\d+(?:\.\d+)?/);
  if (!numberMatch) return null;

  return { value: Math.abs(Number(numberMatch[0])), isPercent: false };
}

function factorEvidenceRowText(row: AnyRecord) {
  return [row.name, row.value, row.detail, row.source]
    .map((value) => text(value))
    .filter(Boolean)
    .join(' ');
}

function factorEvidenceUnit(row: AnyRecord | null, cardKind: string) {
  const raw = row ? factorEvidenceRowText(row) : '';
  if (raw.includes('曲线')) return '条曲线';
  if (raw.includes('指标')) return '项指标';
  if (raw.includes('样本')) return '个样本';
  if (raw.includes('SN')) return '个 SN';
  if (cardKind === 'metric') return '项指标';
  return '项';
}

function factorRowIsAbnormal(row: AnyRecord) {
  const raw = factorEvidenceRowText(row);
  if (raw.includes('正常')) return false;
  return /异常|偏移|超限|过高|过低|不稳|压差|终点位置/.test(raw);
}

function factorRowSignalPriority(row: AnyRecord) {
  const name = text(row.name);
  if (/异常|偏移|超限|压差|终点|过高|过低/.test(name)) return 0;
  if (/异常|偏移|超限|压差|终点|过高|过低/.test(factorEvidenceRowText(row))) return 1;
  return 2;
}

function readFactorEvidenceNumber(raw: string, pattern: RegExp) {
  const match = (raw ?? '').replace(/,/g, '').match(pattern);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) ? value : null;
}

function factorEvidenceSummaryLine(row: AnyRecord) {
  const raw = factorEvidenceRowText(row);
  const metricCount = readFactorEvidenceNumber(raw, /([\d.]+)\s*项指标/);
  if (metricCount !== null) {
    const sampleCount = readFactorEvidenceNumber(raw, /样本\s*([\d.]+)/);
    const rangeMatch = raw.replace(/,/g, '').match(/多数样本范围\s*([-+]?\d+(?:\.\d+)?)\s*[~～]\s*([-+]?\d+(?:\.\d+)?)/);
    const parts = [];
    if (sampleCount !== null) parts.push(`样本 ${formatNumber(sampleCount)}`);
    if (rangeMatch) parts.push(`多数样本 ${formatFactorNumber(Number(rangeMatch[1]))} ~ ${formatFactorNumber(Number(rangeMatch[2]))}`);
    return parts.length > 0 ? parts.join(' · ') : `${formatNumber(metricCount)} 项指标`;
  }

  const value = text(row.value);
  const detail = text(row.detail);
  if (value && detail) return `${value}；${detail}`;
  return value || detail || text(row.source, '当前数据');
}

function factorEvidenceCardTitle(row: AnyRecord, index: number) {
  const source = text(row.source);
  const name = text(row.name, `关键数据 ${index + 1}`);
  return source ? `${source} · ${name}` : name;
}

function formatFactorNumber(value: number) {
  if (!Number.isFinite(value)) return '--';
  if (Math.abs(value) < 0.0005) return '0';
  if (Math.abs(value) < 1) return value.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
  if (Math.abs(value) < 10) return value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  return formatNumber(value);
}

function formatSignedFactorNumber(value: number) {
  if (!Number.isFinite(value)) return '--';
  const formatted = formatFactorNumber(Math.abs(value));
  return `${value >= 0 ? '+' : '-'}${formatted}`;
}

function directionalShiftText(value: number | null, positiveLabel: string, negativeLabel: string, stableLabel = '基本不偏') {
  if (value === null || !Number.isFinite(value)) return '--';
  const magnitude = formatFactorNumber(Math.abs(value));
  if (Math.abs(value) < 0.0005) return stableLabel;
  return value > 0 ? `${positiveLabel} ${magnitude}` : `${negativeLabel} ${magnitude}`;
}

function readRangeEvidenceFacts(row: AnyRecord) {
  const raw = factorEvidenceRowText(row).replace(/,/g, '');
  const median = readFactorEvidenceNumber(raw, /中位\s*([-+]?\d+(?:\.\d+)?)/);
  const rangeMatch = raw.match(/多数样本范围\s*([-+]?\d+(?:\.\d+)?)\s*[~～]\s*([-+]?\d+(?:\.\d+)?)/);
  if (!rangeMatch) return null;

  const min = Number(rangeMatch[1]);
  const max = Number(rangeMatch[2]);
  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;

  const low = Math.min(min, max);
  const high = Math.max(min, max);
  return {
    row,
    raw,
    median,
    min: low,
    max: high,
    width: high - low,
    center: (low + high) / 2
  };
}

function buildRangeComparison(rows: AnyRecord[], fallbackName: string) {
  const rangeRows = rows
    .map((row) => readRangeEvidenceFacts(row))
    .filter((item): item is NonNullable<ReturnType<typeof readRangeEvidenceFacts>> => Boolean(item));
  const normal = rangeRows.find((item) => /正常/.test(item.raw));
  const abnormal = rangeRows.find((item) => /异常/.test(item.raw)) ?? rangeRows.find((item) => item !== normal);

  if (normal && abnormal && normal.median !== null && abnormal.median !== null) {
    const delta = abnormal.median - normal.median;
    const rangeMin = Math.min(normal.min, abnormal.min, normal.median, abnormal.median);
    const rangeMax = Math.max(normal.max, abnormal.max, normal.median, abnormal.median);
    return {
      objectText: text(abnormal.row.name, fallbackName),
      normalText: formatFactorNumber(normal.median),
      abnormalText: formatFactorNumber(abnormal.median),
      deltaText: formatSignedFactorNumber(delta),
      deltaTone: Math.abs(delta) >= 0.1 ? 'high' : Math.abs(delta) >= 0.03 ? 'warn' : 'stable',
      deltaValue: delta,
      normalValue: normal.median,
      abnormalValue: abnormal.median,
      rangeMin,
      rangeMax,
      conclusion: `${text(abnormal.row.name, fallbackName)}：异常中位比正常 ${formatSignedFactorNumber(delta)}`
    };
  }

  const primary = abnormal ?? normal ?? rangeRows[0];
  if (primary) {
    return {
      objectText: text(primary.row.name, fallbackName),
      normalText: '--',
      abnormalText: primary.median !== null ? formatFactorNumber(primary.median) : '--',
      deltaText: '缺正常对照',
      deltaTone: 'warn',
      deltaValue: null,
      normalValue: null,
      abnormalValue: primary.median,
      rangeMin: primary.min,
      rangeMax: primary.max,
      conclusion: `${text(primary.row.name, fallbackName)}：多数范围 ${formatFactorNumber(primary.min)} ~ ${formatFactorNumber(primary.max)}`
    };
  }

  return {
    objectText: fallbackName,
    normalText: '--',
    abnormalText: '--',
    deltaText: '--',
    deltaTone: 'neutral',
    deltaValue: null,
    normalValue: null,
    abnormalValue: null,
    rangeMin: null,
    rangeMax: null,
    conclusion: `${fallbackName}：等待可量化证据`
  };
}

function factorMetricNames(raw: string, metricCount: number | null) {
  const normalized = raw.replace(/\s+/g, ' ').trim();
  const metricPartMatch = normalized.match(/项指标[；;:：,，\s]*(.*?)(?:[；;]\s*样本|[；;]\s*多数样本范围|$)/);
  const metricPart = metricPartMatch ? metricPartMatch[1] : '';
  const names = metricPart
    .split(/[、,，/]/)
    .map((item) => item.trim())
    .filter((item) => item && !/^样本/.test(item) && !/^多数样本范围/.test(item));
  return names;
}

function structuredMetricNames(row: AnyRecord, raw: string, metricCount: number | null) {
  const fromField = text(row.metricNames)
    .split(/[、,，/]/)
    .map((item) => item.trim())
    .filter(Boolean);
  return fromField.length > 0 ? fromField : factorMetricNames(raw, metricCount);
}

function factorEvidenceVisual(row: AnyRecord) {
  const raw = factorEvidenceRowText(row);
  const metricCount = numberOrNull(row.metricCount) ?? readFactorEvidenceNumber(raw, /([\d.]+)\s*项指标/);
  const metricSample = numberOrNull(row.sampleCount) ?? readFactorEvidenceNumber(raw, /样本\s*([\d.]+)/);
  const metricRangeMatch = raw.replace(/,/g, '').match(/多数样本范围\s*([-+]?\d+(?:\.\d+)?)\s*[~～]\s*([-+]?\d+(?:\.\d+)?)/);
  if (metricCount !== null) {
    const structuredMin = numberOrNull(row.rangeMin);
    const structuredMax = numberOrNull(row.rangeMax);
    return {
      type: 'metricSet',
      metrics: structuredMetricNames(row, raw, metricCount),
      metricCount,
      sample: metricSample,
      rangeMin: structuredMin ?? (metricRangeMatch ? Number(metricRangeMatch[1]) : null),
      rangeMax: structuredMax ?? (metricRangeMatch ? Number(metricRangeMatch[2]) : null),
      rangeWidth: numberOrNull(row.rangeWidth),
      rangeCenter: numberOrNull(row.rangeCenter),
      medianValue: numberOrNull(row.medianValue),
      medianDeltaValue: numberOrNull(row.medianDeltaValue),
      benchmarkType: text(row.benchmarkType),
      benchmarkText: text(row.benchmarkText),
      deltaText: text(row.deltaText),
      riskLevel: text(row.riskLevel),
      riskText: text(row.riskText),
      bossConclusion: text(row.bossConclusion),
      actionHint: text(row.actionHint)
    };
  }

  const normal = readFactorEvidenceNumber(raw, /正常\s*([\d.]+)/);
  const abnormal = readFactorEvidenceNumber(raw, /异常\s*([\d.]+)/);
  const missing = readFactorEvidenceNumber(raw, /未跳变\s*([\d.]+)/);
  if (normal !== null || abnormal !== null || missing !== null) {
    const values = [
      { key: 'normal', label: '正常', value: normal ?? 0 },
      { key: 'abnormal', label: '异常', value: abnormal ?? 0 },
      { key: 'missing', label: '未跳变', value: missing ?? 0 }
    ].filter((item) => item.value > 0);
    const total = values.reduce((sum, item) => sum + item.value, 0);
    if (total > 0) return { type: 'segments', values, total };
  }

  const median = readFactorEvidenceNumber(raw, /中位\s*([-+]?\d+(?:\.\d+)?)/);
  const rangeMatch = raw.replace(/,/g, '').match(/多数样本范围\s*([-+]?\d+(?:\.\d+)?)\s*[~～]\s*([-+]?\d+(?:\.\d+)?)/);
  if (median !== null && rangeMatch) {
    const min = Number(rangeMatch[1]);
    const max = Number(rangeMatch[2]);
    if (Number.isFinite(min) && Number.isFinite(max) && max !== min) {
      const medianPercent = Math.max(0, Math.min(100, ((median - min) / (max - min)) * 100));
      return { type: 'range', min, max, median, medianPercent };
    }
  }

  const sample = readFactorEvidenceNumber(raw, /样本\s*([\d.]+)/);
  const curves = readFactorEvidenceNumber(raw, /([\d.]+)\s*条曲线/);
  const metrics = readFactorEvidenceNumber(raw, /([\d.]+)\s*项指标/);
  const value = sample ?? curves ?? metrics;
  if (value !== null) {
    const label = sample !== null ? '样本' : curves !== null ? '曲线' : '指标';
    return { type: 'quantity', label, value };
  }

  return { type: 'text' };
}

function FactorEvidenceMiniVisual({ row }: { row: AnyRecord }) {
  const visual = factorEvidenceVisual(row);
  if (visual.type === 'segments') {
    const values = asArray(visual.values) as Array<{ key: string; label: string; value: number }>;
    const total = Math.max(1, num(visual.total));
    return (
      <div className="signal-mini-visual segments" aria-hidden="true">
        <div className="signal-segment-bar">
          {values.map((item) => (
            <i
              key={item.key}
              className={item.key}
              style={{ width: `${Math.max(3, (item.value / total) * 100)}%` }}
            />
          ))}
        </div>
        <div className="signal-segment-legend">
          {values.map((item) => (
            <span key={item.key} className={item.key}>
              <i />
              {item.label} {formatNumber(item.value)}
            </span>
          ))}
        </div>
      </div>
    );
  }

  if (visual.type === 'range') {
    return (
      <div className="signal-mini-visual range" aria-hidden="true">
        <div className="signal-range-line">
          <i style={{ left: `${num(visual.medianPercent)}%` }} />
        </div>
        <div className="signal-range-labels">
          <span>{formatFactorNumber(num(visual.min))}</span>
          <b>中位 {formatFactorNumber(num(visual.median))}</b>
          <span>{formatFactorNumber(num(visual.max))}</span>
        </div>
      </div>
    );
  }

  if (visual.type === 'quantity') {
    const value = Math.max(0, num(visual.value));
    const width = Math.max(18, Math.min(100, 28 + Math.log10(value + 1) * 18));
    return (
      <div className="signal-mini-visual quantity" aria-hidden="true">
        <div><i style={{ width: `${width}%` }} /></div>
        <span>{text(visual.label)} {formatNumber(value)}</span>
      </div>
    );
  }

  return null;
}

function factorMetricDecisionView(item: AnyRecord, rows: AnyRecord[]) {
  const metricRow = rows.find((row) => factorEvidenceVisual(row).type === 'metricSet') ?? rows[0] ?? null;
  const visual = metricRow ? factorEvidenceVisual(metricRow) : { type: 'text' };
  const rawMetricCount = visual.type === 'metricSet'
    ? num(visual.metricCount)
    : readFactorEvidenceNumber(factorEvidenceRowText(metricRow ?? {}), /([\d.]+)\s*项指标/);
  const metricCount = Math.max(0, rawMetricCount ?? factorEvidenceCount(item));
  const points = visual.type === 'metricSet'
    ? asArray(visual.metrics).map((value) => text(value)).filter(Boolean)
    : [];
  const shownCount = points.length;
  const hiddenCount = Math.max(0, metricCount - shownCount);
  const sample = visual.type === 'metricSet' ? num(visual.sample) : 0;
  const hasRange = visual.type === 'metricSet'
    && typeof visual.rangeMin === 'number'
    && typeof visual.rangeMax === 'number';
  const rangeText = hasRange
    ? `${formatFactorNumber(num(visual.rangeMin))} ~ ${formatFactorNumber(num(visual.rangeMax))}`
    : '';
  const rangeWidth = visual.type === 'metricSet'
    ? numberOrNull(visual.rangeWidth) ?? (hasRange ? Math.abs(num(visual.rangeMax) - num(visual.rangeMin)) : null)
    : null;
  const rangeCenter = visual.type === 'metricSet'
    ? numberOrNull(visual.rangeCenter) ?? (hasRange ? (num(visual.rangeMax) + num(visual.rangeMin)) / 2 : null)
    : null;
  const medianDelta = visual.type === 'metricSet' ? numberOrNull(visual.medianDeltaValue) : null;
  const rangeWidthText = rangeWidth !== null ? formatFactorNumber(rangeWidth) : '--';
  const rangeCenterText = rangeCenter !== null ? formatFactorNumber(rangeCenter) : '--';
  const deltaText = visual.type === 'metricSet'
    ? text(visual.deltaText, medianDelta !== null ? formatSignedFactorNumber(medianDelta) : '--')
    : '--';
  const benchmarkText = visual.type === 'metricSet'
    ? text(visual.benchmarkText, hasRange ? '本轮P10/P90统计基准' : '统计基准')
    : '统计基准';
  const riskLevel = visual.type === 'metricSet' ? text(visual.riskLevel, 'watch') : 'watch';
  const riskText = visual.type === 'metricSet' ? text(visual.riskText, '看波动带宽') : '看波动带宽';
  const actionHint = visual.type === 'metricSet'
    ? text(visual.actionHint, '按批次和工位复核该指标')
    : '按批次和工位复核该指标';
  const bossConclusion = visual.type === 'metricSet'
    ? text(visual.bossConclusion)
    : '';
  const quantifiedText = hasRange
    ? `${benchmarkText}：带宽 ${rangeWidthText}，中位偏 ${deltaText}`
    : '缺少多数范围，暂不能量化';
  const centerShiftText = directionalShiftText(medianDelta, '偏高', '偏低', '中心稳定');
  const plainConclusion = metricCount > 0
    ? '高度点批次波动变宽'
    : '高度点波动待确认';
  const abnormalConclusion = metricCount > 0
    ? '高度点位批次分布异常'
    : '高度点分布待确认';

  return {
    metricCount,
    points,
    shownCount,
    hiddenCount,
    sample,
    rangeText,
    rangeWidthText,
    rangeCenterText,
    deltaText,
    benchmarkText,
    riskLevel,
    riskText,
    actionHint,
    quantifiedText,
    centerShiftText,
    abnormalConclusion,
    subject: text(metricRow?.name, text(item.factor, '高度点指标')),
    conclusion: text(bossConclusion, plainConclusion),
    plainConclusion
  };
}

function metricRiskMeter(view: ReturnType<typeof factorMetricDecisionView>) {
  const width = numberOrNull(view.rangeWidthText) ?? 0;
  if (view.riskLevel === 'high' || width >= 0.2 || view.metricCount >= 5) {
    return { grade: `${formatNumber(view.metricCount)}项`, label: '异常指标', fill: 82 };
  }
  if (view.riskLevel === 'warn' || view.riskLevel === 'watch' || width >= 0.08 || view.metricCount >= 2) {
    return { grade: `${formatNumber(view.metricCount)}项`, label: '异常指标', fill: 62 };
  }
  return { grade: view.metricCount > 0 ? `${formatNumber(view.metricCount)}项` : '--', label: '异常指标', fill: 38 };
}

function FactorMetricDecisionBody({ item, rows }: { item: AnyRecord; rows: AnyRecord[] }) {
  const view = factorMetricDecisionView(item, rows);
  const hasPoints = view.points.length > 0;
  const visiblePoints = view.points.slice(0, 3);
  const hiddenPointCount = Math.max(0, view.points.length - visiblePoints.length + view.hiddenCount);
  const rangeWidthValue = numberOrNull(view.rangeWidthText);
  const rangePercent = rangeWidthValue !== null
    ? Math.max(16, Math.min(88, (rangeWidthValue / 0.35) * 100))
    : Math.max(16, Math.min(88, view.metricCount * 12));
  const rangeStateText = rangeWidthValue === null
    ? '待量化'
    : rangeWidthValue >= 0.2 ? '分散偏大' : rangeWidthValue >= 0.08 ? '轻微分散' : '相对集中';

  return (
    <>
      <div className="metric-visual-stage">
        <div className="metric-count-panel">
          <span>异常指标</span>
          <strong>{view.metricCount > 0 ? formatNumber(view.metricCount) : '--'}<em>项</em></strong>
        </div>
        <div className="metric-visual-copy">
          <span className={`boss-risk-pill tone-${view.riskLevel}`}>影响高度一致性</span>
          <b>{view.plainConclusion}</b>
          <div className="metric-range-graphic" aria-label={view.quantifiedText}>
            <div className="chart-caption">
              <span>高度分散程度</span>
              <b>{rangeStateText}</b>
            </div>
            <div className="metric-range-track">
              <i style={{ width: `${rangePercent}%` }} />
              <em style={{ left: `${rangePercent}%` }}><b>{view.rangeWidthText}</b></em>
            </div>
            <div className="chart-axis-labels">
              <span>集中</span>
              <span>分散</span>
            </div>
          </div>
        </div>
      </div>

      <div className="metric-kpi-strip">
        <span>
          <em>异常指标</em>
          <b>{view.metricCount > 0 ? `${formatNumber(view.metricCount)} 项` : '--'}</b>
        </span>
        <span>
          <em>最大波动</em>
          <b>{view.rangeWidthText}</b>
        </span>
        <span>
          <em>覆盖样本</em>
          <b>{view.sample > 0 ? formatNumber(view.sample) : '--'}</b>
        </span>
        <span>
          <em>批次中心</em>
          <b>{view.centerShiftText}</b>
        </span>
      </div>

      <div className="metric-action-ribbon">
        <span>{view.abnormalConclusion}</span>
        <b>结论</b>
      </div>

      <div className="metric-point-dots" aria-label={hasPoints ? `已定位 ${formatNumber(view.shownCount)} 个点位` : '暂无点位名称'}>
        {hasPoints ? (
          <>
            {visiblePoints.map((point, pointIndex) => (
              <span key={`${point}-${pointIndex}`}>
                <i />
                {point}
              </span>
            ))}
            {hiddenPointCount > 0 && <span className="more">+{formatNumber(hiddenPointCount)}</span>}
          </>
        ) : (
          <span className="more">待展开</span>
        )}
      </div>

      <FactorAiSummary
        tone={view.riskLevel}
        aiState={item.cardAi ?? {}}
      />
    </>
  );
}

function readAnomalyRatioFacts(item: AnyRecord, rows: AnyRecord[], evidenceCount: number, cardKind: string) {
  const numericRows = rows
    .map((row) => ({ row, magnitude: factorEvidenceMagnitude(row) }))
    .filter((entry): entry is { row: AnyRecord; magnitude: { value: number; isPercent: boolean } } => Boolean(entry.magnitude && entry.magnitude.value > 0));
  const abnormalRows = rows
    .filter(factorRowIsAbnormal)
    .slice()
    .sort((a, b) => factorRowSignalPriority(a) - factorRowSignalPriority(b));
  const primaryAbnormal = abnormalRows[0] ?? rows[0] ?? null;
  const totalEntry = numericRows.reduce<{ row: AnyRecord | null; value: number }>(
    (best, entry) => entry.magnitude.value > best.value ? { row: entry.row, value: entry.magnitude.value } : best,
    { row: null, value: 0 }
  );
  const detailAbnormal = rows
    .map((row) => readFactorEvidenceNumber(factorEvidenceRowText(row), /异常\s*([\d.]+)/))
    .find((value) => value !== null);
  const primaryMagnitude = primaryAbnormal ? factorEvidenceMagnitude(primaryAbnormal) : null;
  const fallbackAbnormal = evidenceCount > 0 ? evidenceCount : (primaryAbnormal ? 1 : 0);
  const abnormalCount = detailAbnormal ?? (primaryMagnitude?.value ?? fallbackAbnormal);
  const totalCount = totalEntry.value > abnormalCount ? totalEntry.value : Math.max(totalEntry.value, abnormalCount);
  const share = totalCount > 0 ? Math.max(1, Math.min(100, (abnormalCount / totalCount) * 100)) : 0;
  const unit = factorEvidenceUnit(totalEntry.row ?? primaryAbnormal, cardKind);
  const anomalyName = text(
    primaryAbnormal?.name,
    text(item.abnormalReading, text(item.factor, '异常数据'))
  );
  const denominatorText = totalCount > 0
    ? `${formatNumber(abnormalCount)} / ${formatNumber(totalCount)} ${unit}`
    : `${formatNumber(abnormalCount)} ${unit}`;
  const compactDenominatorText = totalCount > 0
    ? `${formatNumber(abnormalCount)}/${formatNumber(totalCount)}`
    : `${formatNumber(abnormalCount)}`;
  const scopeText = totalCount > 0
    ? `总量 ${formatNumber(totalCount)} ${unit}`
    : text(item.evidenceText, text(item.dataSummaryText, '按当前工艺数据计算'));

  return {
    name: anomalyName,
    abnormalCount,
    totalCount,
    unit,
    countText: denominatorText,
    compactCountText: compactDenominatorText,
    abnormalText: `${formatNumber(abnormalCount)} ${unit}`,
    totalText: totalCount > 0 ? `${formatNumber(totalCount)} ${unit}` : '--',
    subjectLabel: '异常数据',
    summaryText: `异常 ${formatNumber(abnormalCount)} ${unit} / 总量 ${totalCount > 0 ? `${formatNumber(totalCount)} ${unit}` : '--'}`,
    sharePercent: share,
    shareText: share > 0 ? `${share >= 10 ? share.toFixed(0) : share.toFixed(1)}%` : '--',
    gaugeText: share > 0 ? `${share >= 10 ? share.toFixed(0) : share.toFixed(1)}%` : '--',
    gaugeLabel: '异常占比',
    scopeText
  };
}

function buildAnomalyShareSegments(rows: AnyRecord[], facts: ReturnType<typeof readAnomalyRatioFacts>) {
  const segmentVisual = rows
    .map((row) => factorEvidenceVisual(row))
    .find((visual) => visual.type === 'segments') as { type: 'segments'; values?: unknown; total?: unknown } | undefined;
  const values = segmentVisual
    ? (asArray(segmentVisual.values) as Array<{ key: string; label: string; value: number }>)
    : [];
  const total = Math.max(
    1,
    num(segmentVisual?.total),
    num(facts.totalCount),
    num(facts.abnormalCount)
  );

  if (values.length > 0) {
    return values.map((item) => ({
      key: item.key,
      label: item.label,
      value: num(item.value),
      percent: Math.max(3, Math.min(100, (num(item.value) / total) * 100))
    }));
  }

  const abnormal = Math.max(0, num(facts.abnormalCount));
  const other = Math.max(0, total - abnormal);
  return [
    { key: 'abnormal', label: '异常曲线', value: abnormal, percent: Math.max(3, Math.min(100, (abnormal / total) * 100)) },
    { key: 'other', label: '其余曲线', value: other, percent: Math.max(3, Math.min(100, (other / total) * 100)) }
  ].filter((item) => item.value > 0);
}

function normalizeRangeMarker(value: number | null, min: number | null, max: number | null, fallback: number) {
  if (value === null || min === null || max === null || !Number.isFinite(value) || !Number.isFinite(min) || !Number.isFinite(max) || max === min) {
    return fallback;
  }
  return Math.max(4, Math.min(96, ((value - min) / (max - min)) * 100));
}

function anomalyBossView(
  facts: ReturnType<typeof readAnomalyRatioFacts>,
  comparison: ReturnType<typeof buildRangeComparison>,
  mode: 'pressure' | 'position'
) {
  const share = Math.max(0, Math.min(100, facts.sharePercent));
  const deltaAbs = Math.abs(numberOrNull(comparison.deltaValue) ?? 0);
  const isHigh = mode === 'pressure'
    ? share >= 10 || deltaAbs >= 0.1
    : share >= 12 || deltaAbs >= 0.15;
  const isWarn = mode === 'pressure'
    ? share >= 5 || deltaAbs >= 0.03
    : share >= 5 || deltaAbs >= 0.05;
  const grade = isHigh ? '高' : isWarn ? '中' : '低';
  const fill = isHigh ? 84 : isWarn ? 62 : 36;
  const tone = isHigh ? 'high' : isWarn ? 'warn' : 'stable';
  if (mode === 'pressure') {
    const shiftText = directionalShiftText(comparison.deltaValue, '抬高', '降低');
    return {
      grade,
      fill,
      tone,
      ringText: '不稳',
      ringLabel: '压力异常',
      title: '平台段压力不稳',
      badge: '影响扣合一致性',
      conclusion: '平台段压力分布异常',
      countLabel: '影响范围',
      shiftLabel: '压差变化',
      shiftText,
      compareLabel: '正常→异常'
    };
  }

  const shiftText = directionalShiftText(comparison.deltaValue, '后移', '提前');
  const deltaValue = numberOrNull(comparison.deltaValue);
  const directionText = deltaValue === null || Math.abs(deltaValue) < 0.0005
    ? '偏移'
    : deltaValue < 0 ? '提前' : '后移';
  return {
    grade,
    fill,
    tone,
    ringText: directionText,
    ringLabel: '位置异常',
    title: '扣合终点位置偏移',
    badge: '定位有偏移',
    conclusion: `扣合终点位置${directionText}异常`,
    countLabel: '影响范围',
    shiftLabel: '终点变化',
    shiftText,
    compareLabel: '正常→异常'
  };
}

function AnomalySignalBody({
  facts,
  comparison,
  mode,
  rows,
  aiState
}: {
  facts: ReturnType<typeof readAnomalyRatioFacts>;
  comparison: ReturnType<typeof buildRangeComparison>;
  mode: 'pressure' | 'position';
  rows: AnyRecord[];
  aiState: AnyRecord;
}) {
  const share = Math.max(0, Math.min(100, facts.sharePercent));
  const shareSegments = buildAnomalyShareSegments(rows, facts);
  const normalPercent = normalizeRangeMarker(comparison.normalValue, comparison.rangeMin, comparison.rangeMax, 42);
  const abnormalPercent = normalizeRangeMarker(comparison.abnormalValue, comparison.rangeMin, comparison.rangeMax, comparison.normalValue === null ? 58 : 62);
  const positionDeltaStart = Math.min(normalPercent, abnormalPercent);
  const positionDeltaWidth = Math.max(2, Math.abs(normalPercent - abnormalPercent));
  const boss = anomalyBossView(facts, comparison, mode);
  const shareText = facts.shareText === '--' ? '--' : facts.shareText;
  return (
    <>
      <div className={`anomaly-visual-stage mode-${mode}`}>
        <div className={`anomaly-count-core tone-${boss.tone}`} style={{ '--risk-fill': `${share}%` } as CSSProperties}>
          <i aria-hidden="true" />
          <strong className="ring-grade">{shareText}</strong>
          <span>异常占比</span>
        </div>
        <div className="anomaly-visual-copy">
          <span className={`boss-risk-pill tone-${boss.tone}`}>{boss.badge}</span>
          <b>{boss.title}</b>
          {mode === 'pressure' ? (
            <div className="anomaly-share-chart" aria-label={facts.summaryText}>
              <div className="chart-caption">
                <span>曲线分布</span>
                <b>{facts.countText}</b>
              </div>
              <div className="anomaly-share-track">
                {shareSegments.map((segment) => (
                  <i
                    key={segment.key}
                    className={segment.key}
                    style={{ '--segment-width': `${segment.percent}%` } as CSSProperties}
                    title={`${segment.label} ${formatNumber(segment.value)}`}
                  />
                ))}
              </div>
              <div className="anomaly-share-labels">
                {shareSegments.map((segment) => (
                  <span key={segment.key} className={segment.key}>
                    <i />
                    {segment.label}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <div className="position-delta-chart" aria-label={comparison.conclusion}>
              <div className="chart-caption">
                <span>终点位置对照</span>
              </div>
              <div className="position-delta-rail single">
                <span
                  className="position-delta-band"
                  style={{ left: `${positionDeltaStart}%`, width: `${positionDeltaWidth}%` }}
                />
                <span className="position-marker normal" style={{ left: `${normalPercent}%` }} aria-label={`正常 ${comparison.normalText}`}>
                  <b>正常 {comparison.normalText}</b>
                </span>
                <span className="position-marker abnormal" style={{ left: `${abnormalPercent}%` }} aria-label={`异常 ${comparison.abnormalText}`}>
                  <b>异常 {comparison.abnormalText}</b>
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="anomaly-kpi-strip">
        <span>
          <em>异常占比</em>
          <b>{facts.shareText}</b>
        </span>
        <span>
          <em>{boss.countLabel}</em>
          <b>{facts.compactCountText}</b>
        </span>
        <span>
          <em>{boss.compareLabel}</em>
          <b>{comparison.normalText} → {comparison.abnormalText}</b>
        </span>
        <span>
          <em>{boss.shiftLabel}</em>
          <b>{boss.shiftText}</b>
        </span>
      </div>

      <div className="anomaly-action-ribbon">
        <span>{boss.conclusion}</span>
        <b>结论</b>
      </div>

      <FactorAiSummary
        tone={boss.tone}
        aiState={aiState}
      />
    </>
  );
}

function FactorAiSummary({
  tone,
  aiState
}: {
  tone: string;
  aiState: AnyRecord;
}) {
  const busy = Boolean(aiState?.isBusy);
  const content = text(aiState?.text);
  const statusText = text(aiState?.statusText, busy ? 'AI分析中' : 'AI结论待生成');
  return (
    <div className={`factor-ai-summary tone-${tone || 'watch'}`}>
      <div className="factor-ai-summary-badge">
        {busy ? <Activity size={15} /> : <BrainCircuit size={15} />}
        <span>AI分析</span>
      </div>
      {content ? (
        <div className="factor-ai-summary-text">
          <ReactMarkdown>{content}</ReactMarkdown>
        </div>
      ) : (
        <strong className="pending">{statusText}</strong>
      )}
    </div>
  );
}

function FactorCardFrame({
  item,
  index,
  cardKind,
  children,
  onDetail
}: {
  item: AnyRecord;
  index: number;
  cardKind: string;
  children: ReactNode;
  onDetail: (detailId: string) => void;
}) {
  const accentColor = factorCardAccent(cardKind);
  const rankLabel = `TOP ${String(index + 1).padStart(2, '0')}`;
  return (
    <button
      key={item.detailId || item.factor || index}
      className={`signal-factor-card kind-${cardKind}`}
      style={{
        '--factor-color': accentColor,
        '--factor-entry-delay': `${index * 90}ms`
      } as CSSProperties}
      onClick={() => onDetail(factorDetailId(item))}
    >
      <i className="signal-edge-light" aria-hidden="true" />
      <div className="signal-card-head">
        <div>
          <span className="signal-rank">{rankLabel}</span>
          <span className="signal-kind-chip">{factorCardKindLabel(cardKind)}</span>
        </div>
      </div>
      <strong>{text(item.factor, '关键因子')}</strong>
      {children}
    </button>
  );
}

function PressureCurveAnomalyCard({
  item,
  index,
  rows,
  evidenceCount,
  onDetail
}: {
  item: AnyRecord;
  index: number;
  rows: AnyRecord[];
  evidenceCount: number;
  onDetail: (detailId: string) => void;
}) {
  const facts = readAnomalyRatioFacts(item, rows, evidenceCount, 'pressure');
  const comparison = buildRangeComparison(rows, facts.name);
  return (
    <FactorCardFrame item={item} index={index} cardKind="pressure" onDetail={onDetail}>
      <AnomalySignalBody facts={facts} comparison={comparison} mode="pressure" rows={rows} aiState={item.cardAi ?? {}} />
    </FactorCardFrame>
  );
}

function PositionMonitorAnomalyCard({
  item,
  index,
  rows,
  evidenceCount,
  onDetail
}: {
  item: AnyRecord;
  index: number;
  rows: AnyRecord[];
  evidenceCount: number;
  onDetail: (detailId: string) => void;
}) {
  const facts = readAnomalyRatioFacts(item, rows, evidenceCount, 'position');
  const comparison = buildRangeComparison(rows, facts.name);
  return (
    <FactorCardFrame item={item} index={index} cardKind="position" onDetail={onDetail}>
      <AnomalySignalBody facts={facts} comparison={comparison} mode="position" rows={rows} aiState={item.cardAi ?? {}} />
    </FactorCardFrame>
  );
}

function UnsupportedFactorNoticeCard({
  item,
  index,
  onDetail
}: {
  item: AnyRecord;
  index: number;
  onDetail: (detailId: string) => void;
}) {
  return (
    <FactorCardFrame item={item} index={index} cardKind="unsupported" onDetail={onDetail}>
      <div className="unconfigured-factor-notice">
        <span>暂未配置专用展示</span>
        <b>{text(item.factor, '关键因子')}</b>
        <p>需要按该异常类型新增独立卡片模块后再展示数据。</p>
      </div>
    </FactorCardFrame>
  );
}

function factorDetailId(item: AnyRecord) {
  return text(item.detailId, 'card:key_factors');
}

function factorCardKind(item: AnyRecord) {
  const evidenceText = factorEvidenceRows(item)
    .map((row) => `${text(row.name)} ${text(row.source)} ${text(row.detail)}`)
    .join(' ');
  const value = `${text(item.factor)} ${text(item.evidenceText)} ${text(item.dataSummaryText)} ${evidenceText}`;

  if (value.includes('位置') || value.includes('模组') || value.includes('对位')) return 'position';
  if (value.includes('压力') || value.includes('曲线') || value.includes('跳变')) return 'pressure';
  if (value.includes('高度') || value.includes('水平') || value.includes('指标')) return 'metric';
  return 'unsupported';
}

function factorCardKindLabel(kind: string) {
  if (kind === 'pressure') return '曲线异常';
  if (kind === 'position') return '位置漂移';
  if (kind === 'metric') return '指标偏移';
  return '待配置';
}

function factorCardAccent(kind: string) {
  if (kind === 'pressure') return '#3b82f6';
  if (kind === 'position') return '#0f766e';
  if (kind === 'metric') return '#0891b2';
  return '#64748b';
}

function useSignalFactorBoardAnimation(animationKey: string, enabled: boolean) {
  const ref = useRef<HTMLElement | null>(null);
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
    }, { threshold: 0.2 });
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

function FactorBoard({
  items,
  animationReady,
  onDetail
}: {
  items: AnyRecord[];
  animationReady: boolean;
  onDetail: (detailId: string) => void;
}) {
  const factors = items.slice(0, 10);
  const evidenceFactors = factors.filter(factorHasEvidence);
  const primaryFactors = (evidenceFactors.length > 0 ? evidenceFactors : factors).slice(0, 3);
  const [matrixOpen, setMatrixOpen] = useState(false);
  const focusText = primaryFactors.length > 0
    ? `TOP ${primaryFactors.length} 关键因子进入关注序列`
    : '当前无关键因子进入关注序列';
  const replayKey = primaryFactors.map((item, index) => text(item.detailId || item.factor, String(index))).join('|');
  const signalAnimation = useSignalFactorBoardAnimation(`${replayKey}:${matrixOpen ? 'matrix-open' : 'matrix-closed'}`, animationReady);

  return (
    <section ref={signalAnimation.ref} className={`signal-factor-board ${signalAnimation.isActive ? 'is-signal-active' : ''}`}>
      <div className="signal-factor-head">
        <div>
          <span>工艺信号</span>
          <h2>{focusText}</h2>
        </div>
        <button className="signal-detail-button" onClick={() => onDetail('card:key_factors')}>打开因子详情</button>
      </div>

      <div className="signal-factor-grid">
        {primaryFactors.map((item, index) => {
          const evidenceCount = factorEvidenceCount(item);
          const cardKind = factorCardKind(item);
          const evidenceRows = factorEvidenceRows(item);
          const visualRows = evidenceRows.length > 0
            ? evidenceRows
            : [{ name: text(item.evidenceText, text(item.factor, '当前信号')), value: `${formatNumber(Math.max(1, evidenceCount))} 项`, detail: text(item.dataSummaryText) }];
          if (cardKind === 'metric') {
            return (
              <FactorCardFrame
                key={item.detailId || item.factor || index}
                item={item}
                index={index}
                cardKind="metric"
                onDetail={onDetail}
              >
                <FactorMetricDecisionBody item={item} rows={visualRows} />
              </FactorCardFrame>
            );
          }
          if (cardKind === 'pressure') {
            return (
              <PressureCurveAnomalyCard
                key={item.detailId || item.factor || index}
                item={item}
                index={index}
                rows={visualRows}
                evidenceCount={evidenceCount}
                onDetail={onDetail}
              />
            );
          }
          if (cardKind === 'position') {
            return (
              <PositionMonitorAnomalyCard
                key={item.detailId || item.factor || index}
                item={item}
                index={index}
                rows={visualRows}
                evidenceCount={evidenceCount}
                onDetail={onDetail}
              />
            );
          }
          return (
            <UnsupportedFactorNoticeCard
              key={item.detailId || item.factor || index}
              item={item}
              index={index}
              onDetail={onDetail}
            />
          );
        })}
      </div>

      <div className="signal-factor-matrix-shell">
        <button className="signal-factor-matrix-toggle" onClick={() => setMatrixOpen((value) => !value)}>
          <span>{matrixOpen ? '收起全部因子' : '展开全部因子'}</span>
          <b>{factors.length} 项</b>
        </button>
        {matrixOpen && (
          <div className="signal-factor-matrix">
            {factors.length === 0 ? (
              <div className="quiet-empty">暂无关键因子</div>
            ) : (
              factors.map((item, index) => {
                const hasEvidence = factorHasEvidence(item);
                const evidenceCount = factorEvidenceCount(item);
                const evidenceLabel = evidenceCount > 0 ? `${evidenceCount} 组信号` : '工艺口径';
                const tone = factorToneInfo(item, hasEvidence);
                const accentColor = text(item.heatColor, tone.color);
                return (
                  <button
                    key={item.detailId || item.factor || index}
                    className={`${hasEvidence ? 'has-evidence' : ''} tone-${tone.tone}`}
                    style={{ '--factor-color': accentColor } as CSSProperties}
                    onClick={() => onDetail(factorDetailId(item))}
                  >
                    <span style={{ background: accentColor }} />
                    <div>
                      <strong>{text(item.factor, '关键因子')}</strong>
                      <small>
                        {hasEvidence
                          ? `${evidenceLabel} · ${text(item.heatText, '关注')}`
                          : '当前无强信号'}
                      </small>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        )}
      </div>

    </section>
  );
}

function ReportOutputCard({
  busy,
  fullReport,
  commands,
  onFullReport,
  onOpenReport
}: {
  busy: AnyRecord;
  fullReport: AnyRecord;
  commands: AnyRecord;
  onFullReport: () => void;
  onOpenReport: () => void;
}) {
  const reportReady = Boolean(fullReport.hasReport);
  const reportStatus = reportReady ? '已生成' : text(busy.inlineStatusText, '未生成');

  return (
    <section className="rail-card report-rail">
      <div className="rail-card-head">
        <div>
          <span>报告输出</span>
          <h3>完整报告</h3>
        </div>
        <span className={reportReady ? 'ready' : busy.inlineStatusText ? 'busy' : ''}>{reportStatus}</span>
      </div>
      <p className="report-summary">
        {reportReady ? '已生成完整分析报告，可打开查看、复制或导出。' : '生成适合归档和跨班组沟通的完整报告。'}
      </p>
      <div className="report-actions compact-actions">
        <IconButton
          label={reportReady ? '打开' : text(commands.fullReportButtonText || fullReport.buttonText, '生成')}
          icon={<FileText />}
          disabled={!commands.canGenerateFullReport && !reportReady}
          onClick={reportReady ? onOpenReport : onFullReport}
          intent={reportReady ? undefined : 'primary'}
        />
        <IconButton label="复制" icon={<ClipboardCopy />} disabled={!commands.canExportFullReport} onClick={() => postToHost('copyFullReport')} />
        <IconButton label="TXT" icon={<FileDown />} disabled={!commands.canExportFullReport} onClick={() => postToHost('exportFullReportText')} />
        <IconButton label="PDF" icon={<FileDown />} disabled={!commands.canExportFullReport} onClick={() => postToHost('exportFullReportPdf')} />
      </div>
    </section>
  );
}

function EmptyVisualState({ isBusy, busyText }: { isBusy: boolean; busyText: string }) {
  return (
    <section className="empty-visual-state">
      <div>
        <ProcessSchematic compact />
      </div>
      <aside>
        <span className={isBusy ? 'pulse-dot active' : 'pulse-dot'} />
        <h2>{isBusy ? '工艺数据建模中' : '等待生成看板'}</h2>
        <p>{isBusy ? busyText : '确认数据路径和日期范围后，生成看板即可查看趋势、风险、关键因子和报告。'}</p>
        {isBusy && <div className="progress"><span /></div>}
        <div className="empty-actions">
          <button onClick={() => postToHost('openDataConfirm')}>确认数据</button>
          <button onClick={() => postToHost('generateDashboard')}>生成看板</button>
        </div>
      </aside>
    </section>
  );
}

function buildGaugeOption(value: number) {
  const color = riskColor(value);
  return {
    animation: true,
    animationDuration: 2325,
    animationEasing: 'elasticOut',
    animationDurationUpdate: 1875,
    animationEasingUpdate: 'elasticOut',
    tooltip: { show: false },
    series: [{
      type: 'gauge',
      animationDuration: 2325,
      animationEasing: 'elasticOut',
      animationDurationUpdate: 1875,
      animationEasingUpdate: 'elasticOut',
      startAngle: 90,
      endAngle: -270,
      radius: '88%',
      pointer: { show: false },
      progress: {
        show: true,
        width: 14,
        roundCap: true,
        itemStyle: {
          color,
          shadowBlur: 20,
          shadowColor: `${color}66`
        }
      },
      axisLine: {
        roundCap: true,
        lineStyle: { width: 14, color: [[1, '#e2e8f0']] }
      },
      axisTick: { show: false },
      splitLine: { show: false },
      axisLabel: { show: false },
      title: { show: false },
      detail: {
        valueAnimation: true,
        formatter: '{value}%',
        color,
        fontSize: 34,
        fontWeight: 700,
        offsetCenter: [0, 0],
        textShadowColor: `${color}33`,
        textShadowBlur: 12
      },
      data: [{ value: Number(value.toFixed(1)) }]
    }]
  };
}

function buildTrendOption(items: AnyRecord[], baselinePercent: number) {
  const list = items.length > 0 ? items : [{ dateText: '--', concernPercentValue: 0 }];
  return {
    grid: { left: 40, right: 24, top: 28, bottom: 34 },
    tooltip: {
      ...chartTooltipStyle,
      trigger: 'axis',
      axisPointer: { lineStyle: { color: 'rgba(37, 99, 235, 0.28)', width: 2 } }
    },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: list.map((item) => text(item.dateText, '--')),
      axisLabel: chartAxisLabel,
      axisLine: { lineStyle: { color: '#dbe3ef' } },
      axisTick: { show: false }
    },
    yAxis: {
      type: 'value',
      max: 100,
      axisLabel: { ...chartAxisLabel, formatter: '{value}%' },
      splitLine: { lineStyle: { color: '#e8edf5', type: 'dashed' } }
    },
    series: [{
      type: 'line',
      smooth: true,
      symbolSize: 7,
      data: list.map((item) => clampPercent(item.concernPercentValue)),
      lineStyle: {
        width: 3,
        color: '#2563eb',
        shadowBlur: 10,
        shadowColor: 'rgba(37, 99, 235, 0.28)'
      },
      itemStyle: { color: '#2563eb', borderColor: '#ffffff', borderWidth: 2 },
      areaStyle: {
        color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
          { offset: 0, color: 'rgba(37, 99, 235, 0.2)' },
          { offset: 1, color: 'rgba(37, 99, 235, 0.02)' }
        ])
      },
      emphasis: { focus: 'series' },
      markLine: {
        symbol: 'none',
        label: {
          formatter: `全周期基线 ${baselinePercent.toFixed(1)}%`,
          color: '#64748b',
          position: 'insideEndTop'
        },
        lineStyle: { color: '#0f766e', width: 2, type: 'dashed' },
        data: [{ yAxis: baselinePercent }]
      }
    }]
  };
}

function buildJumpOption(items: AnyRecord[]) {
  const list = (items.length > 0 ? items : [{ name: '--', percentValue: 0 }]).slice(0, 8).reverse();
  return {
    grid: { left: 112, right: 22, top: 16, bottom: 22 },
    tooltip: { ...chartTooltipStyle, trigger: 'axis', axisPointer: { type: 'shadow' } },
    xAxis: {
      type: 'value',
      max: 100,
      axisLabel: { ...chartAxisLabel, formatter: '{value}%' },
      splitLine: { lineStyle: { color: '#e8edf5', type: 'dashed' } }
    },
    yAxis: {
      type: 'category',
      data: list.map((item) => text(item.name, '--')),
      axisLabel: { color: '#334155', fontSize: 11 },
      axisLine: { show: false },
      axisTick: { show: false }
    },
    series: [{
      type: 'bar',
      barWidth: 12,
      showBackground: true,
      backgroundStyle: { color: 'rgba(226, 232, 240, 0.5)', borderRadius: [0, 8, 8, 0] },
      data: list.map((item) => ({
        value: clampPercent(item.percentValue),
        itemStyle: {
          color: text(item.barColor, '#0f766e'),
          borderRadius: [0, 8, 8, 0],
          shadowBlur: 8,
          shadowColor: 'rgba(15, 118, 110, 0.16)'
        }
      }))
    }]
  };
}

function buildMetricOption(items: AnyRecord[]) {
  const list = (items.length > 0 ? items : [{ metric: '--', percentValue: 0 }]).slice(0, 10);
  return {
    grid: { left: 32, right: 14, top: 18, bottom: 54 },
    tooltip: { ...chartTooltipStyle, trigger: 'axis', axisPointer: { type: 'shadow' } },
    xAxis: {
      type: 'category',
      data: list.map((item) => text(item.metric, '--')),
      axisLabel: { ...chartAxisLabel, rotate: 28, width: 72, overflow: 'truncate' },
      axisLine: { lineStyle: { color: '#dbe3ef' } },
      axisTick: { show: false }
    },
    yAxis: {
      type: 'value',
      max: 100,
      axisLabel: chartAxisLabel,
      splitLine: { lineStyle: { color: '#e8edf5', type: 'dashed' } }
    },
    series: [{
      type: 'bar',
      barWidth: 16,
      showBackground: true,
      backgroundStyle: { color: 'rgba(226, 232, 240, 0.46)', borderRadius: [8, 8, 0, 0] },
      data: list.map((item) => ({
        value: clampPercent(item.percentValue),
        itemStyle: {
          color: text(item.barColor, '#f59e0b'),
          borderRadius: [8, 8, 0, 0],
          shadowBlur: 8,
          shadowColor: 'rgba(245, 158, 11, 0.18)'
        }
      }))
    }]
  };
}

function IconButton(props: { label: string; icon: ReactNode; onClick: () => void; disabled?: boolean; intent?: 'primary' }) {
  return (
    <button className={`icon-button ${props.intent === 'primary' ? 'primary' : ''}`} onClick={props.onClick} disabled={props.disabled} title={props.label}>
      {props.icon}
      <span>{props.label}</span>
    </button>
  );
}

function MarkdownBlock({ value, busy, compact }: { value: string; busy?: boolean; compact?: boolean }) {
  return (
    <div className={`markdown ${compact ? 'compact' : ''}`}>
      {busy && <div className="inline-busy"><Activity size={15} />AI 分析中</div>}
      <ReactMarkdown>{value || '暂无内容。'}</ReactMarkdown>
    </div>
  );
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

function hasGaugeSeries(option: AnyRecord) {
  return Array.isArray(option?.series) && option.series.some((item: AnyRecord) => item?.type === 'gauge');
}

function gaugeStartOption(option: AnyRecord) {
  const series = Array.isArray(option?.series)
    ? option.series.map((item: AnyRecord) => {
      if (item?.type !== 'gauge') return item;
      return {
        ...item,
        animation: false,
        animationDuration: 0,
        animationDurationUpdate: 0,
        data: Array.isArray(item.data)
          ? item.data.map((dataItem: AnyRecord | number) => {
            if (typeof dataItem === 'number') return 0;
            if (dataItem && typeof dataItem === 'object') return { ...dataItem, value: 0 };
            return { value: 0 };
          })
          : item.data
      };
    })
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

function Chart({ option, height, onceKey }: { option: AnyRecord; height: number; onceKey?: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<any>(null);
  const optionRef = useRef(option);
  const inViewportRef = useRef(false);
  const hasRenderedRef = useRef(false);
  const lastAnimatedKeyRef = useRef('');
  const animationLockUntilRef = useRef(0);
  const resetTimerRef = useRef<number | null>(null);
  const animationKey = onceKey || 'chart';
  const animationKeyRef = useRef(animationKey);
  animationKeyRef.current = animationKey;

  const renderChart = (mode: 'reset' | 'update' | 'none') => {
    const chart = chartRef.current;
    if (!chart) return;
    chart.resize();
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
    if (mode === 'reset') {
      chart.clear();
      animationLockUntilRef.current = Date.now() + 2400;
      if (hasGaugeSeries(optionRef.current)) {
        chart.setOption(gaugeStartOption(optionRef.current), true);
        resetTimerRef.current = window.setTimeout(() => {
          if (chartRef.current !== chart) return;
          chart.resize();
          chart.setOption(optionRef.current, false);
          resetTimerRef.current = null;
        }, 90);
        return;
      }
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
            if (!inViewportRef.current) {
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
      if (ref.current && isChartInViewport(ref.current) && !inViewportRef.current) {
        playOnEnter();
      }
    });

    const resize = () => chart.resize();
    window.addEventListener('resize', resize);
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
        resetTimerRef.current = null;
      }
      observer?.disconnect();
      window.removeEventListener('resize', resize);
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    optionRef.current = option;
    if (!chartRef.current) return;

    if (inViewportRef.current) {
      const keyChanged = lastAnimatedKeyRef.current !== animationKey;
      const shouldAnimate = !hasRenderedRef.current || keyChanged;
      if (!shouldAnimate && Date.now() < animationLockUntilRef.current) {
        if (hasGaugeSeries(optionRef.current)) {
          chartRef.current.setOption(optionRef.current, false);
        }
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
  }, [option, animationKey]);

  return <div className="chart" ref={ref} style={{ height }} />;
}

function B2BDetailModal({
  detail,
  closing,
  onClose,
  onDrilldown
}: {
  detail: DetailPayload;
  closing: boolean;
  onClose: () => void;
  onDrilldown: (detail: DetailPayload) => void;
}) {
  const kind = text(detail.detailKind, 'generic');
  const riskFocusItems = useMemo(() => kind === 'riskFocus' ? getRiskFocusItems(detail) : [], [detail, kind]);
  const keyFactorItems = useMemo(() => kind === 'keyFactors' ? getKeyFactorItems(detail) : [], [detail, kind]);
  const [activeRiskIndex, setActiveRiskIndex] = useState(0);
  const [activeFactorIndex, setActiveFactorIndex] = useState(0);

  useEffect(() => {
    setActiveRiskIndex(0);
    setActiveFactorIndex(0);
  }, [detail]);

  const activeRiskItem = riskFocusItems[Math.min(activeRiskIndex, Math.max(0, riskFocusItems.length - 1))];
  const activeRiskDetail = activeRiskItem?.drilldown as DetailPayload | undefined;
  const activeFactorItem = keyFactorItems[Math.min(activeFactorIndex, Math.max(0, keyFactorItems.length - 1))];
  const activeFactorDetail = activeFactorItem?.drilldown as DetailPayload | undefined;
  const displayDetail = kind === 'riskFocus' && activeRiskDetail
    ? activeRiskDetail
    : kind === 'keyFactors' && activeFactorDetail
      ? activeFactorDetail
      : detail;
  const displayKind = text(displayDetail.detailKind, kind);
  const accentColor = text(displayDetail.accentColor || detail.accentColor, '#2563eb');
  return (
    <div className={`drawer-backdrop ${closing ? 'closing' : ''}`} onClick={onClose}>
      <aside
        className={`b2b-detail-modal detail-kind-${kind}`}
        style={{ '--detail-accent': accentColor } as CSSProperties}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="b2b-detail-head">
          <div className="detail-head-main">
            <span>{text(displayDetail.label || detail.label, 'B2B 扣合工艺')}</span>
            <h2>{text(displayDetail.title || detail.title, '详情')}</h2>
            <div className="detail-head-meta">
              <i>{kind === 'riskFocus' ? '风险关注' : detailKindLabel(displayKind)}</i>
              {displayDetail.primaryEvidenceKind && <i>{evidenceKindLabel(text(displayDetail.primaryEvidenceKind))}</i>}
              {num(displayDetail.depth) > 0 && <i>第 {num(displayDetail.depth) + 1} 层</i>}
            </div>
            <DetailPath kind={displayKind} />
          </div>
          <DetailHeadFacts detail={displayDetail} />
          <button onClick={onClose}><X /></button>
        </div>

        <DetailContentRouter
          detail={detail}
          onDrilldown={onDrilldown}
          riskFocusItems={riskFocusItems}
          activeRiskIndex={activeRiskIndex}
          onActiveRiskIndexChange={setActiveRiskIndex}
          keyFactorItems={keyFactorItems}
          activeFactorIndex={activeFactorIndex}
          onActiveFactorIndexChange={setActiveFactorIndex}
        />
      </aside>
    </div>
  );
}

function getRiskFocusItems(detail: DetailPayload) {
  const section = findSection(detail, ['具体风险项']);
  return asArray(section?.items).filter((item) => item?.drilldown);
}

function getKeyFactorItems(detail: DetailPayload) {
  const section = findSection(detail, ['关注项', '关键因子关注项']);
  return asArray(section?.items).filter((item) => item?.drilldown);
}

function DetailHeadFacts({ detail }: { detail: DetailPayload }) {
  const dataSection = findSection(detail, ['数据拆解']);
  const sourceFacts = asArray(dataSection?.items).map((item) => ({
    name: item.name,
    value: item.value,
    accentColor: item.accentColor
  })).filter((item) => text(item.name) || text(item.value));
  const metricFacts = asArray(detail.metrics).map((metric) => ({
    name: metric.name,
    value: metric.value,
    accentColor: metric.accentColor
  }));

  const readFact = (keywords: string[]) =>
    sourceFacts.find((item) => keywords.some((keyword) => text(item.name).includes(keyword)));
  const dateFact = readFact(['发生日期', '日期']);
  const riskFact = readFact(['风险等级', '等级']);
  const currentFact = readFact(['当前值']);
  const baselineFact = readFact(['全周期基线', '基线']);
  const fallbackFact = metricFacts
    .filter((item) => text(item.name) && !['异常项', '异常维度', '风险等级', '当前值', '全周期基线', '发生日期'].some((keyword) => text(item.name).includes(keyword)))
    .slice(0, 1)[0];
  const riskValue = text(riskFact?.value);
  const riskLabel = riskValue
    ? riskValue.includes('风险') ? riskValue : `${riskValue}风险`
    : '';
  const riskTone = riskValue.includes('高') ? 'high' : riskValue.includes('中') ? 'warn' : 'stable';
  const currentValue = text(currentFact?.value || fallbackFact?.value);
  const currentLabel = text(currentFact?.name).includes('关注') || currentValue.includes('%') ? '当前关注率' : text(currentFact?.name || fallbackFact?.name, '当前值');
  const baselineValue = text(baselineFact?.value);

  if (!dateFact && !riskFact && !currentValue && !baselineValue) return null;
  return (
    <div className="detail-head-diagnostics">
      {dateFact && (
        <div className="diagnostic-item diagnostic-date">
          <span>发生日期</span>
          <strong>{text(dateFact.value)}</strong>
        </div>
      )}
      {riskLabel && (
        <div className={`diagnostic-item diagnostic-risk ${riskTone}`}>
          <span>风险等级</span>
          <strong>{riskLabel}</strong>
        </div>
      )}
      {(currentValue || baselineValue) && (
        <div className="diagnostic-item diagnostic-reading">
          <strong>{text(currentValue || baselineValue, '--')}</strong>
          <span>{currentValue ? currentLabel : '基线'}</span>
          {currentValue && baselineValue && <small>基线 {baselineValue}</small>}
        </div>
      )}
    </div>
  );
}

function detailKindLabel(kind: string) {
  const labels: Record<string, string> = {
    recentStatus: '最近状态',
    riskFocus: '风险关注',
    sampleCoverage: '可信样本',
    keyFactors: '关键因子',
    factor: '因子详情',
    factorEvidence: '证据明细',
    periodAnomaly: '总体异常',
    recentTrend: '生产日趋势',
    recentAnomaly: '异常样本',
    jumpStructure: '曲线结构',
    jumpItem: '跳变类型',
    metricVolatility: '过程指标',
    metricItem: '指标详情',
    aiSignal: 'AI 信号',
    insight: '洞察项'
  };
  return labels[kind] ?? '详情';
}

function DetailPath({ kind }: { kind: string }) {
  if (!['keyFactors', 'factor', 'factorEvidence'].includes(kind)) return null;
  const steps = ['关键因子'];
  if (kind === 'factor' || kind === 'factorEvidence') steps.push('因子详情');
  if (kind === 'factorEvidence') steps.push('证据明细');
  return (
    <nav className="detail-path" aria-label="详情层级">
      {steps.map((step, index) => (
        <span className={index === steps.length - 1 ? 'active' : ''} key={step}>{step}</span>
      ))}
    </nav>
  );
}

function evidenceKindLabel(kind: string) {
  const labels: Record<string, string> = {
    pressure_anomaly_samples: '压力曲线样本',
    metric_samples: '过程指标样本',
    factor_evidence_rows: '证据明细清单',
    factor_single_evidence_bar: '证据读数拆解',
    factor_single_evidence_row: '原始证据文本',
    jump_item_context_bar: '跳变类型对比',
    metric_item_context_bar: '指标排序对比',
    key_factor_evidence_count_bar: '因子证据数量',
    key_factor_heat_bar: '因子关注等级',
    trend: '生产日趋势',
    recent_anomaly_rate_bar: '关注率趋势',
    recent_anomaly_distribution_bar: '异常分布',
    period_anomaly_group_rows: '总体命中证据',
    jump_structure_bar: '跳变结构分布',
    metric_volatility_bar: '过程指标波动'
  };
  return labels[kind] ?? kind;
}

function DetailContentRouter({
  detail,
  onDrilldown,
  riskFocusItems = [],
  activeRiskIndex = 0,
  onActiveRiskIndexChange,
  keyFactorItems = [],
  activeFactorIndex = 0,
  onActiveFactorIndexChange
}: {
  detail: DetailPayload;
  onDrilldown: (detail: DetailPayload) => void;
  riskFocusItems?: AnyRecord[];
  activeRiskIndex?: number;
  onActiveRiskIndexChange?: (index: number) => void;
  keyFactorItems?: AnyRecord[];
  activeFactorIndex?: number;
  onActiveFactorIndexChange?: (index: number) => void;
}) {
  const kind = text(detail.detailKind, 'generic');
  if (kind === 'riskFocus' && riskFocusItems.length > 0 && onActiveRiskIndexChange) {
    return (
      <RiskFocusMasterDetailTemplate
        detail={detail}
        riskItems={riskFocusItems}
        activeIndex={activeRiskIndex}
        onActiveIndexChange={onActiveRiskIndexChange}
      />
    );
  }
  if (kind === 'keyFactors' && keyFactorItems.length > 0 && onActiveFactorIndexChange) {
    return (
      <KeyFactorMasterDetailTemplate
        detail={detail}
        factorItems={keyFactorItems}
        activeIndex={activeFactorIndex}
        onActiveIndexChange={onActiveFactorIndexChange}
        onDrilldown={onDrilldown}
      />
    );
  }
  if (kind === 'factor' || kind === 'keyFactors') {
    return <FactorDetailTemplate detail={detail} onDrilldown={onDrilldown} />;
  }
  if (kind === 'factorEvidence') {
    return <EvidenceFocusedTemplate detail={detail} onDrilldown={onDrilldown} compactAside />;
  }
  if (kind === 'recentAnomaly' || kind === 'riskFocus') {
    return <EvidenceFocusedTemplate detail={detail} onDrilldown={onDrilldown} />;
  }
  if (kind === 'periodAnomaly') {
    return <EvidenceFocusedTemplate detail={detail} onDrilldown={onDrilldown} compactAside />;
  }
  if (kind === 'sampleCoverage') {
    return <SampleCoverageTemplate detail={detail} />;
  }
  if (kind === 'recentStatus' || kind === 'recentTrend') {
    return <SignalDashboardTemplate detail={detail} onDrilldown={onDrilldown} emphasis="trend" />;
  }
  if (kind === 'jumpStructure' || kind === 'jumpItem') {
    return <SignalDashboardTemplate detail={detail} onDrilldown={onDrilldown} emphasis="curve" />;
  }
  if (kind === 'metricVolatility' || kind === 'metricItem') {
    return <SignalDashboardTemplate detail={detail} onDrilldown={onDrilldown} emphasis="metric" />;
  }
  return <GenericDetailTemplate detail={detail} onDrilldown={onDrilldown} />;
}

function FactorDetailTemplate({
  detail,
  onDrilldown
}: {
  detail: DetailPayload;
  onDrilldown: (detail: DetailPayload) => void;
}) {
  const dataSection = findSection(detail, ['数据拆解']);
  const actionSection = findSection(detail, ['现场优先查']);
  const readingSection = findSection(detail, ['读数口径', '因子背景']);
  const evidenceSection = findSection(detail, ['证据清单']);
  const overviewSections = [dataSection].filter(Boolean) as AnyRecord[];
  const actionSections = [actionSection].filter(Boolean) as AnyRecord[];
  const readingSections = [readingSection].filter(Boolean) as AnyRecord[];
  const bodySections = remainingSections(detail, [dataSection, actionSection, readingSection, evidenceSection].filter(Boolean) as AnyRecord[]);
  return (
    <div className="detail-workbench factor-workbench">
      <DetailAside detail={detail} sections={actionSections} onDrilldown={onDrilldown} />
      <main className="detail-evidence-stage">
        <SectionStack sections={overviewSections} onDrilldown={onDrilldown} />
        <EvidenceStack evidenceItems={asArray(detail.evidenceItems)} />
        <SectionStack sections={[evidenceSection].filter(Boolean) as AnyRecord[]} onDrilldown={onDrilldown} />
        <SectionStack sections={readingSections} onDrilldown={onDrilldown} />
        <SectionStack sections={bodySections} onDrilldown={onDrilldown} />
        {detail.table && <DetailTable table={detail.table} title="关键因子明细" />}
      </main>
    </div>
  );
}

function EvidenceFocusedTemplate({
  detail,
  onDrilldown,
  compactAside
}: {
  detail: DetailPayload;
  onDrilldown: (detail: DetailPayload) => void;
  compactAside?: boolean;
}) {
  const dataSection = findSection(detail, ['数据拆解']);
  const sections = asArray(detail.sections);
  const backgroundSection = sections.find((section) => section !== dataSection && text(section.title).includes('因子背景'));
  const relatedSection = sections.find((section) => section !== dataSection && text(section.title).includes('关联'));
  const asideSection = backgroundSection ?? sections.find((section) => section !== dataSection && section !== relatedSection);
  const asideSections = asideSection ? [asideSection] : [];
  const usedSections = [dataSection, asideSection, relatedSection].filter(Boolean) as AnyRecord[];
  return (
    <div className={`detail-workbench evidence-workbench ${compactAside ? 'compact-aside' : ''}`}>
      <DetailAside detail={detail} sections={asideSections} onDrilldown={onDrilldown} />
      <main className="detail-evidence-stage">
        <EvidenceStack evidenceItems={asArray(detail.evidenceItems)} />
        <SectionStack sections={[dataSection].filter(Boolean) as AnyRecord[]} onDrilldown={onDrilldown} />
        <SectionStack sections={[relatedSection].filter(Boolean) as AnyRecord[]} onDrilldown={onDrilldown} />
        <SectionStack sections={remainingSections(detail, usedSections)} onDrilldown={onDrilldown} />
        {detail.table && <DetailTable table={detail.table} title="原始明细" />}
      </main>
    </div>
  );
}

function RiskFocusMasterDetailTemplate({
  detail,
  riskItems,
  activeIndex,
  onActiveIndexChange
}: {
  detail: DetailPayload;
  riskItems: AnyRecord[];
  activeIndex: number;
  onActiveIndexChange: (index: number) => void;
}) {
  const safeIndex = Math.min(activeIndex, Math.max(0, riskItems.length - 1));
  const activeItem = riskItems[safeIndex];
  const activeDetail = (activeItem?.drilldown ?? null) as DetailPayload | null;
  const dataSection = activeDetail ? findSection(activeDetail, ['数据拆解']) : null;
  const activeSections = activeDetail ? remainingSections(activeDetail, [dataSection].filter(Boolean) as AnyRecord[]) : [];

  return (
    <div className="detail-workbench risk-focus-workbench">
      <aside className="risk-focus-master">
        <div className="risk-focus-list-head">
          <span>具体风险项</span>
          <strong>{riskItems.length} 项</strong>
        </div>
        <div className="risk-focus-list" aria-label="具体风险项">
          {riskItems.map((item, index) => {
            const visual = parseRiskFocusVisualItem(item);
            const isActive = index === safeIndex;
            return (
              <button
                key={`${item.name}-${index}`}
                className={isActive ? 'active' : ''}
                onClick={() => onActiveIndexChange(index)}
                style={{ '--risk-color': text(item.accentColor, '#dc2626') } as CSSProperties}
              >
                <span className="risk-card-kicker">{String(index + 1).padStart(2, '0')} · {visual.title}</span>
                <div className="risk-card-line">
                  <strong>{visual.date || visual.dimension || '未标注日期'}</strong>
                  {visual.severity && <b className={`risk-badge ${visual.severityTone}`}>{visual.severity}风险</b>}
                </div>
                <div className="risk-mini-visual">
                  {visual.current !== null && (
                    <RiskMiniBar
                      label="当前"
                      valueText={visual.currentText}
                      percent={visual.current}
                      color="var(--risk-color)"
                      markerPercent={visual.baseline}
                      markerText={visual.baselineText ? `基线 ${visual.baselineText}` : ''}
                    />
                  )}
                  {visual.sampleCount !== null && visual.sampleTotal !== null && (
                    <RiskMiniBar
                      label="关注曲线"
                      valueText={`${visual.sampleCount} / ${visual.sampleTotal}`}
                      percent={visual.samplePercent}
                      color="#0f766e"
                    />
                  )}
                  {visual.objects.length > 0 && (
                    <div className="risk-object-bars">
                      {visual.objects.slice(0, 2).map((object) => (
                        <RiskMiniBar
                          key={object.label}
                          label={`对象 ${object.label}`}
                          valueText={`${object.count} 条`}
                          percent={object.percent}
                          color={object.label === 'A' ? '#2563eb' : '#14b8a6'}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </aside>
      <main className="detail-evidence-stage risk-focus-detail-stage">
        {activeDetail ? (
          <>
            <EvidenceStack evidenceItems={asArray(activeDetail.evidenceItems)} />
            <AiSignalBlock aiState={activeDetail.aiState} />
            <SectionStack sections={activeSections} onDrilldown={() => {}} />
            {activeDetail.table && <DetailTable table={activeDetail.table} title="原始明细" />}
          </>
        ) : (
          <>
            <EvidenceStack evidenceItems={asArray(detail.evidenceItems)} />
            <SectionStack sections={asArray(detail.sections)} onDrilldown={() => {}} />
          </>
        )}
      </main>
    </div>
  );
}

function KeyFactorMasterDetailTemplate({
  detail,
  factorItems,
  activeIndex,
  onActiveIndexChange,
  onDrilldown
}: {
  detail: DetailPayload;
  factorItems: AnyRecord[];
  activeIndex: number;
  onActiveIndexChange: (index: number) => void;
  onDrilldown: (detail: DetailPayload) => void;
}) {
  const safeIndex = Math.min(activeIndex, Math.max(0, factorItems.length - 1));
  const activeItem = factorItems[safeIndex];
  const activeDetail = (activeItem?.drilldown ?? null) as DetailPayload | null;
  const evidenceItems = activeDetail ? asArray(activeDetail.evidenceItems) : [];
  const activeDataSection = activeDetail ? findSection(activeDetail, ['数据拆解']) : null;
  const activeActionSection = activeDetail ? findSection(activeDetail, ['现场优先查']) : null;
  const activeReadingSection = activeDetail ? findSection(activeDetail, ['读数口径', '因子背景']) : null;
  const activeEvidenceSection = activeDetail ? findSection(activeDetail, ['证据清单']) : null;
  const activeOtherSections = activeDetail
    ? remainingSections(activeDetail, [activeDataSection, activeActionSection, activeReadingSection, activeEvidenceSection].filter(Boolean) as AnyRecord[])
    : [];

  return (
    <div className="detail-workbench key-factor-workbench">
      <aside className="key-factor-master">
        <div className="key-factor-list-head">
          <div>
            <span>关键因子</span>
            <strong>{factorItems.length} 项关注</strong>
          </div>
        </div>
        <div className="key-factor-list" aria-label="关键因子关注项">
          {factorItems.map((item, index) => {
            const visual = parseKeyFactorVisualItem(item);
            const isActive = index === safeIndex;
            return (
              <button
                key={`${item.name}-${index}`}
                className={`${isActive ? 'active' : ''} tone-${visual.tone}`}
                onClick={() => onActiveIndexChange(index)}
                style={{
                  '--factor-color': text(item.accentColor, visual.color),
                  '--factor-strength': `${visual.strength}%`
                } as CSSProperties}
              >
                <div className="key-factor-card-top">
                  <span>{String(index + 1).padStart(2, '0')} · {visual.toneLabel}</span>
                  <b>{visual.countText}</b>
                </div>
                <strong>{visual.title}</strong>
                <div className="factor-meter"><i /></div>
                <p>{visual.summary}</p>
              </button>
            );
          })}
        </div>
      </aside>
      <main className="detail-evidence-stage key-factor-detail-stage">
        {activeDetail ? (
          <>
            <SectionStack sections={[activeDataSection].filter(Boolean) as AnyRecord[]} onDrilldown={onDrilldown} />
            <EvidenceStack evidenceItems={evidenceItems} dense />
            <SectionStack sections={[activeEvidenceSection].filter(Boolean) as AnyRecord[]} onDrilldown={onDrilldown} />
            <SectionStack sections={[activeActionSection, activeReadingSection].filter(Boolean) as AnyRecord[]} onDrilldown={onDrilldown} />
            <SectionStack sections={activeOtherSections} onDrilldown={onDrilldown} />
          </>
        ) : (
          <>
            <EvidenceStack evidenceItems={asArray(detail.evidenceItems)} />
            <SectionStack sections={asArray(detail.sections)} onDrilldown={onDrilldown} />
          </>
        )}
      </main>
    </div>
  );
}

function SampleCoverageTemplate({ detail }: { detail: DetailPayload }) {
  const rows = parseSampleCoverageRows(detail);
  const latest = rows[rows.length - 1];
  const recentRows = rows.filter((row) => row.isRecent);
  const baseline = percentOrNull(metricValue(detail, ['全周期基线']));
  const recentRate = metricValue(detail, ['近期关注率']);
  const totalSamples = metricValue(detail, ['趋势样本合计', '可信样本']);
  const dateCount = metricValue(detail, ['趋势日期']);
  const sampleSection = findSection(detail, ['样本口径']);
  const stableSection = findSection(detail, ['稳定条件']);

  return (
    <div className="sample-coverage-workbench">
      <section className="sample-coverage-summary">
        <div className="sample-summary-main">
          <span>可信样本概览</span>
          <strong>{text(totalSamples, '--')}</strong>
          <p>{text(detail.summary, '只统计出站记录和压力曲线均可对齐的 SN。')}</p>
        </div>
        <div className="sample-summary-kpis">
          <div>
            <span>趋势日期</span>
            <strong>{text(dateCount, `${rows.length} 天`)}</strong>
          </div>
          <div>
            <span>近期关注率</span>
            <strong>{text(recentRate, latest ? latest.rateText : '--')}</strong>
          </div>
          <div>
            <span>全周期基线</span>
            <strong>{baseline === null ? '--' : `${formatNumber(baseline)}%`}</strong>
          </div>
        </div>
      </section>

      <section className="sample-coverage-chart-panel">
        <div className="sample-chart-head">
          <div>
            <span>生产日趋势</span>
            <h3>压力曲线与关注率</h3>
          </div>
          <b className={recentRows.length > 0 ? 'window-on' : ''}>
            {recentRows.length > 0 ? `近期窗口 ${recentRows.length} 天` : '暂无近期窗口'}
          </b>
        </div>
        <Chart option={buildSampleCoverageOption(rows, baseline)} height={340} onceKey="detail:sample-coverage" />
      </section>

      <div className="sample-coverage-lower">
        <section className="sample-window-strip">
          <div className="sample-strip-head">
            <span>窗口数据</span>
            <strong>{rows.length} 个有效生产日</strong>
          </div>
          <div className="sample-day-grid">
            {rows.slice(-10).map((row) => (
              <article key={row.date} className={row.isRecent ? 'recent' : ''}>
                <span>{row.date}</span>
                <strong>{row.rateText}</strong>
                <small>关注曲线 {row.concernCurveText} / {row.pressureCurveText}</small>
                <small>有效 SN {row.snText} · {row.windowText}</small>
              </article>
            ))}
          </div>
        </section>
        <section className="sample-coverage-notes">
          <span>判断口径</span>
          <p>{text(sampleSection?.summary, '只统计同时具备出站记录和压力曲线的 SN。')}</p>
          {stableSection?.summary && <p>{text(stableSection.summary)}</p>}
        </section>
      </div>

      {detail.table && <DetailTable table={detail.table} title="可信样本明细" />}
    </div>
  );
}

function metricValue(detail: DetailPayload, keywords: string[]) {
  const item = asArray(detail.metrics).find((metric) =>
    keywords.some((keyword) => text(metric.name).includes(keyword)));
  return text(item?.value);
}

function parseSampleCoverageRows(detail: DetailPayload) {
  const columns = asArray<string>(detail.table?.columns);
  const rows = asArray<string[]>(detail.table?.rows);
  const columnIndex = (keyword: string) => Math.max(0, columns.findIndex((column) => text(column).includes(keyword)));
  const dateIndex = columnIndex('日期');
  const snIndex = columnIndex('有效SN');
  const pressureCurveIndex = columnIndex('压力曲线');
  const concernCurveIndex = columnIndex('关注曲线');
  const rateIndex = columnIndex('关注率');
  const windowIndex = columnIndex('窗口');
  return rows.map((row) => {
    const snText = text(row[snIndex], '0');
    const pressureCurveText = text(row[pressureCurveIndex], '0');
    const concernCurveText = text(row[concernCurveIndex], '0');
    const rateText = text(row[rateIndex], '0%');
    const windowText = text(row[windowIndex], '历史对照');
    return {
      date: text(row[dateIndex], '--'),
      snText,
      snCount: readPlainNumber(snText) ?? 0,
      pressureCurveText,
      pressureCurveCount: readPlainNumber(pressureCurveText) ?? 0,
      concernCurveText,
      concernCurveCount: readPlainNumber(concernCurveText) ?? 0,
      rateText,
      rate: percentOrNull(rateText) ?? 0,
      windowText,
      isRecent: windowText.includes('近期')
    };
  });
}

function RiskMiniBar({
  label,
  valueText,
  percent,
  color,
  markerPercent,
  markerText
}: {
  label: string;
  valueText: string;
  percent: number | null;
  color: string;
  markerPercent?: number | null;
  markerText?: string;
}) {
  const width = `${Math.max(0, Math.min(100, percent ?? 0))}%`;
  const markerLeft = markerPercent === null || markerPercent === undefined
    ? ''
    : `${Math.max(0, Math.min(100, markerPercent))}%`;
  return (
    <div className="risk-mini-row" style={{ '--bar-color': color } as CSSProperties}>
      <div className="risk-mini-row-head">
        <span>{label}</span>
        <strong>{valueText}</strong>
      </div>
      <div className="risk-mini-track">
        <i style={{ width }} />
        {markerLeft && <em style={{ left: markerLeft }} title={markerText} />}
      </div>
      {markerText && <small>{markerText}</small>}
    </div>
  );
}

function parseRiskFocusVisualItem(item: AnyRecord) {
  const title = text(item.name, '风险项').replace(/^\d+[\s.、-]*/, '');
  const value = text(item.value);
  const lines = value.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const headerParts = text(lines[0]).split('·').map((part) => part.trim()).filter(Boolean);
  const date = headerParts.find((part) => /\d{4}-\d{2}-\d{2}/.test(part)) ?? '';
  const severity = headerParts.find((part) => /^(高|中|低)$/.test(part)) ?? '';
  const dimension = headerParts.find((part) => part !== date && part !== severity) ?? '';
  const current = readLabeledPercent(value, '当前');
  const baseline = readLabeledPercent(value, '基线');
  const sampleMatch = value.match(/关注曲线\s*([\d,]+)\s*\/\s*([\d,]+)/);
  const sampleCount = sampleMatch ? readPlainNumber(sampleMatch[1]) : null;
  const sampleTotal = sampleMatch ? readPlainNumber(sampleMatch[2]) : null;
  const objectMatches = Array.from(value.matchAll(/([A-Z])\s*([\d,]+)\s*条/g))
    .map((match) => ({ label: match[1], count: readPlainNumber(match[2]) }))
    .filter((object) => object.count !== null) as Array<{ label: string; count: number }>;
  const objectTotal = objectMatches.reduce((sum, object) => sum + object.count, 0);
  const severityTone = severity.includes('高') ? 'high' : severity.includes('中') ? 'warn' : 'stable';

  return {
    title,
    date,
    dimension,
    severity,
    severityTone,
    current,
    currentText: current === null ? '--' : `${formatNumber(current)}%`,
    baseline,
    baselineText: baseline === null ? '' : `${formatNumber(baseline)}%`,
    sampleCount,
    sampleTotal,
    samplePercent: sampleCount !== null && sampleTotal ? (sampleCount / sampleTotal) * 100 : null,
    objects: objectMatches.map((object) => ({
      ...object,
      percent: objectTotal > 0 ? (object.count / objectTotal) * 100 : 0
    }))
  };
}

function parseKeyFactorVisualItem(item: AnyRecord) {
  const title = text(item.name, '关键因子').replace(/^\d+[\s.、-]*/, '');
  const value = text(item.value);
  const lines = value.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const evidenceMatch = value.match(/([\d,]+)\s*(?:组|条|项)?\s*(?:证据|数据)/);
  const evidenceCount = evidenceMatch ? readPlainNumber(evidenceMatch[1]) : null;
  const directCount = value.match(/命中\s*([\d,]+)/);
  const count = evidenceCount ?? (directCount ? readPlainNumber(directCount[1]) : null);
  const toneLabel = value.includes('高关注') || value.includes('高')
    ? '高关注'
    : value.includes('稳定')
      ? '稳定'
      : value.includes('关注')
        ? '关注'
        : '待判读';
  const tone = toneLabel === '高关注'
    ? 'high'
    : toneLabel === '稳定'
      ? 'stable'
      : toneLabel === '关注'
        ? 'warn'
        : 'neutral';
  const color = toneLabel === '高关注'
    ? '#dc2626'
    : toneLabel === '稳定'
      ? '#10b981'
      : toneLabel === '关注'
        ? '#b45309'
        : '#94a3b8';
  const summary = lines.find((line) => !line.includes('证据') && !line.includes('数据')) || lines[0] || '';
  const strength = Math.max(12, Math.min(100, ((count ?? 1) / 3) * 100));

  return {
    title,
    countText: count === null ? '证据' : `${formatNumber(count)} 组证据`,
    toneLabel,
    tone,
    color,
    summary,
    strength
  };
}

function readLabeledPercent(value: string, label: string) {
  const match = value.match(new RegExp(`${label}\\s*([\\d.]+)%?`));
  return match ? readPlainNumber(match[1]) : null;
}

function readPlainNumber(value: string) {
  const parsed = Number((value ?? '').replace(/,/g, ''));
  return Number.isFinite(parsed) ? parsed : null;
}

function formatNumber(value: number) {
  return Number.isInteger(value) ? value.toString() : value.toFixed(1);
}

function SignalDashboardTemplate({
  detail,
  onDrilldown,
  emphasis
}: {
  detail: DetailPayload;
  onDrilldown: (detail: DetailPayload) => void;
  emphasis: 'trend' | 'curve' | 'metric';
}) {
  return (
    <div className={`detail-workbench signal-workbench emphasis-${emphasis}`}>
      <DetailAside detail={detail} sections={asArray(detail.sections).slice(0, 1)} onDrilldown={onDrilldown} />
      <main className="detail-evidence-stage">
        <EvidenceStack evidenceItems={asArray(detail.evidenceItems)} />
        <SectionStack sections={asArray(detail.sections).slice(1)} onDrilldown={onDrilldown} />
        {detail.table && <DetailTable table={detail.table} title="数据明细" />}
      </main>
    </div>
  );
}

function GenericDetailTemplate({
  detail,
  onDrilldown
}: {
  detail: DetailPayload;
  onDrilldown: (detail: DetailPayload) => void;
}) {
  return (
    <div className="detail-workbench generic-workbench">
      <DetailAside detail={detail} sections={asArray(detail.sections).slice(0, 1)} onDrilldown={onDrilldown} />
      <main className="detail-evidence-stage">
        <SectionStack sections={asArray(detail.sections).slice(1)} onDrilldown={onDrilldown} />
        <EvidenceStack evidenceItems={asArray(detail.evidenceItems)} />
        {detail.table && <DetailTable table={detail.table} />}
      </main>
    </div>
  );
}

function DetailAside({
  detail,
  sections,
  onDrilldown
}: {
  detail: DetailPayload;
  sections: AnyRecord[];
  onDrilldown: (detail: DetailPayload) => void;
}) {
  const summary = text(detail.summary);
  return (
    <aside className="detail-aside">
      <section className="detail-summary-card">
        <span>{detailKindLabel(text(detail.detailKind, 'generic'))}</span>
        {summary && <p>{summary}</p>}
      </section>
      <AiSignalBlock aiState={detail.aiState} />
      <SectionStack sections={sections} onDrilldown={onDrilldown} compact />
    </aside>
  );
}

function MetricDeck({ metrics }: { metrics: AnyRecord[] }) {
  if (metrics.length === 0) return null;
  return (
    <section className="detail-metric-deck">
      {metrics.map((metric, index) => (
        <div key={`${metric.name}-${index}`} style={{ '--metric-color': text(metric.accentColor, '#2563eb') } as CSSProperties}>
          <span>{text(metric.name, '指标')}</span>
          <strong>{text(metric.value, '--')}</strong>
          {metric.description && <small>{text(metric.description)}</small>}
        </div>
      ))}
    </section>
  );
}

function AiSignalBlock({ aiState }: { aiState?: AnyRecord }) {
  if (!aiState?.isVisible) return null;
  return (
    <section className="detail-ai-card">
      <h3>AI 信号</h3>
      {aiState.isBusy || aiState.statusText ? (
        <div className="inline-busy"><Activity size={15} />{text(aiState.statusText, 'AI 信号生成中')}</div>
      ) : (
        <MarkdownBlock value={text(aiState.displayText, 'AI 暂无额外信号。')} compact />
      )}
    </section>
  );
}

function SectionStack({
  sections,
  onDrilldown,
  compact
}: {
  sections: AnyRecord[];
  onDrilldown: (detail: DetailPayload) => void;
  compact?: boolean;
}) {
  if (sections.length === 0) return null;
  return (
    <div className={compact ? 'detail-section-stack compact' : 'detail-section-stack'}>
      {sections.map((section, index) => (
        <DetailSection section={section} onDrilldown={onDrilldown} key={`${section.title}-${index}`} compact={compact} />
      ))}
    </div>
  );
}

function DetailSection({
  section,
  onDrilldown,
  compact
}: {
  section: AnyRecord;
  onDrilldown: (detail: DetailPayload) => void;
  compact?: boolean;
}) {
  return (
    <section className={`detail-section-card ${section.isWide ? 'wide' : ''} ${compact ? 'compact' : ''}`}>
      <h3>{text(section.title, '详情项')}</h3>
      {section.summary && <p>{text(section.summary)}</p>}
      <div className="detail-item-grid">
        {asArray(section.items).map((item, itemIndex) => {
          const drillable = Boolean(item.drilldown);
          return (
            <button
              key={`${item.name}-${itemIndex}`}
              className={drillable ? 'drillable' : ''}
              onClick={() => drillable && onDrilldown(item.drilldown)}
              disabled={!drillable}
              style={{ '--item-color': text(item.accentColor, '#2563eb') } as CSSProperties}
            >
              <span>{text(item.name, '项目')}</span>
              <strong>{text(item.value, '--')}</strong>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function EvidenceStack({ evidenceItems, dense }: { evidenceItems: AnyRecord[]; dense?: boolean }) {
  if (evidenceItems.length === 0) return null;
  return (
    <div className="evidence-stack">
      {evidenceItems.map((evidence, index) => (
        <EvidenceCanvas evidence={evidence} dense={dense} key={`${evidence.kind}-${evidence.title}-${index}`} />
      ))}
    </div>
  );
}

function EvidenceCanvas({ evidence, dense }: { evidence: AnyRecord; dense?: boolean }) {
  const curve = asArray(evidence.curvePoints);
  const bars = asArray(evidence.bars);
  const rows = asArray(evidence.rows);
  const evaluation = buildPercentEvaluation(evidence.valueText, evidence.referenceValue ?? evidence.baselineText);
  const chartOption = curve.length > 1
    ? buildEvidenceCurveOption(evidence)
    : bars.length > 0
      ? buildEvidenceBarOption(evidence)
      : null;
  const compactBars = curve.length <= 1 && bars.length > 0 && bars.length <= 2;
  const chartHeight = curve.length > 1
    ? 280
    : compactBars
      ? 168
      : bars.length > 8
        ? 340
        : 260;

  return (
    <section className={`evidence-canvas ${evidence.preferChartOnly ? 'chart-first' : ''} ${compactBars ? 'compact-bars' : ''} ${dense ? 'dense-evidence' : ''}`}>
      <div className="evidence-canvas-head">
        <div>
          <span>{evidenceKindLabel(text(evidence.kind, 'evidence'))}</span>
          <h3>{text(evidence.title, '证据')}</h3>
          {!dense && evidence.summary && <p>{text(evidence.summary)}</p>}
        </div>
        <div className="evidence-readings">
          {evidence.valueText && <strong>{text(evidence.valueText)}</strong>}
          {evidence.baselineText && <small>{text(evidence.baselineText)}</small>}
          {evaluation && <b className={`signal-evaluation ${evaluation.tone}`}>{evaluation.label}</b>}
        </div>
      </div>
      {chartOption && (
        <Chart
          option={chartOption}
          height={chartHeight}
          onceKey={`evidence:${text(evidence.kind, 'evidence')}:${text(evidence.title, 'chart')}`}
        />
      )}
      <EvidenceLedger rows={rows} referenceValue={evidence.referenceValue} referenceText={evidence.referenceText || evidence.baselineText} />
    </section>
  );
}

function EvidenceLedger({
  rows,
  referenceValue,
  referenceText
}: {
  rows: AnyRecord[];
  referenceValue?: unknown;
  referenceText?: unknown;
}) {
  if (rows.length === 0) return null;
  return (
    <div className="evidence-ledger">
      {rows.slice(0, 80).map((row, index) => {
        const visual = buildEvidenceRowVisual(row, index, referenceValue ?? referenceText ?? row.baseline);
        return <EvidenceVisualCard key={`${row.sample}-${index}`} row={row} visual={visual} />;
      })}
    </div>
  );
}

function EvidenceVisualCard({
  row,
  visual
}: {
  row: AnyRecord;
  visual: ReturnType<typeof buildEvidenceRowVisual>;
}) {
  return (
    <article
      className={`evidence-visual-card ${visual.type}`}
      style={{ '--row-color': visual.color } as CSSProperties}
    >
      <header>
        <span>{visual.sampleLabel}</span>
        {visual.station && <b>{visual.station}</b>}
      </header>
      <div className="evidence-visual-title">
        <strong>{visual.signal}</strong>
        <em>{visual.valueText}</em>
      </div>
      {visual.evaluation && <b className={`signal-evaluation ${visual.evaluation.tone}`}>{visual.evaluation.label}</b>}
      {visual.type === 'segments' && (
        <div className="evidence-segment-visual">
          <div className="evidence-segment-track">
            {visual.segments.map((segment) => (
              <i
                key={segment.label}
                style={{
                  width: `${segment.percent}%`,
                  background: segment.color
                }}
                title={`${segment.label} ${segment.valueText}`}
              />
            ))}
          </div>
          <div className="evidence-segment-legend">
            {visual.segments.map((segment) => (
              <span key={segment.label}>
                <i style={{ background: segment.color }} />
                {segment.label} <b>{segment.valueText}</b>
              </span>
            ))}
          </div>
        </div>
      )}
      {visual.type === 'range' && (
        <div className="evidence-range-visual">
          <div className="range-line">
            <span style={{ left: `${visual.medianPercent}%` }} />
          </div>
          <div className="range-labels">
            <b>{visual.rangeMinText}</b>
            <strong>中位 {visual.medianText}</strong>
            <b>{visual.rangeMaxText}</b>
          </div>
        </div>
      )}
      {visual.type === 'value' && (
        <div className="evidence-value-visual">
          <div><i style={{ width: `${visual.valuePercent}%` }} /></div>
          <span>{visual.metaText}</span>
        </div>
      )}
      {asArray(row.curvePoints).length > 1 && (
        <div className="ledger-curve">
          <Chart
            option={buildRowCurveOption(row)}
            height={132}
            onceKey={`ledger:${text(row.sample, text(row.station, 'row'))}:${text(row.signal, 'curve')}`}
          />
        </div>
      )}
    </article>
  );
}

function buildEvidenceRowVisual(row: AnyRecord, index: number, reference: unknown) {
  const sampleLabel = text(row.sample || row.station, `证据 ${index + 1}`);
  const station = text(row.station);
  const signal = text(row.signal, '证据信号');
  const valueText = text(row.value, '--');
  const baselineText = text(row.baseline || row.markerText);
  const color = text(row.markerColor, '#ef4444');
  const evaluation = buildPercentEvaluation(valueText, reference);
  const segments = parseEvidenceSegments(baselineText);
  const range = parseEvidenceRange(baselineText);
  const numericValue = Math.abs(readPlainNumber(valueText) ?? (index + 1) * 18);

  if (segments.length >= 2) {
    return {
      type: 'segments' as const,
      sampleLabel,
      station,
      signal,
      valueText,
      color,
      evaluation,
      segments,
      medianPercent: 0,
      medianText: '',
      rangeMinText: '',
      rangeMaxText: '',
      valuePercent: 0,
      metaText: baselineText
    };
  }

  if (range) {
    return {
      type: 'range' as const,
      sampleLabel,
      station,
      signal,
      valueText,
      color,
      evaluation,
      segments: [],
      medianPercent: range.medianPercent,
      medianText: range.medianText,
      rangeMinText: range.minText,
      rangeMaxText: range.maxText,
      valuePercent: 0,
      metaText: baselineText
    };
  }

  return {
    type: 'value' as const,
    sampleLabel,
    station,
    signal,
    valueText,
    color,
    evaluation,
    segments: [],
    medianPercent: 0,
    medianText: '',
    rangeMinText: '',
    rangeMaxText: '',
    valuePercent: Math.max(12, Math.min(100, numericValue % 101)),
    metaText: baselineText || text(row.markerText, '当前证据')
  };
}

function parseEvidenceSegments(value: string) {
  const colors = ['#0f766e', '#dc2626', '#b45309', '#475569', '#64748b'];
  const matches = Array.from(value.matchAll(/([\u4e00-\u9fa5A-Za-z]+)\s*([+-]?\d[\d,]*(?:\.\d+)?)/g))
    .map((match, index) => ({
      label: match[1],
      value: readPlainNumber(match[2]) ?? 0,
      color: colors[index % colors.length]
    }))
    .filter((item) => item.value > 0);
  const total = matches.reduce((sum, item) => sum + item.value, 0);
  if (total <= 0) return [];
  return matches.map((item) => ({
    ...item,
    percent: Math.max(4, (item.value / total) * 100),
    valueText: formatNumber(item.value)
  }));
}

function parseEvidenceRange(value: string) {
  const median = value.match(/中位\s*([+-]?\d+(?:\.\d+)?)/);
  const range = value.match(/多数样本范围\s*([+-]?\d+(?:\.\d+)?)\s*[~～]\s*([+-]?\d+(?:\.\d+)?)/);
  if (!median || !range) return null;
  const medianValue = Number(median[1]);
  const min = Number(range[1]);
  const max = Number(range[2]);
  if (!Number.isFinite(medianValue) || !Number.isFinite(min) || !Number.isFinite(max) || max === min) return null;
  const medianPercent = Math.max(0, Math.min(100, ((medianValue - min) / (max - min)) * 100));
  return {
    medianPercent,
    medianText: median[1],
    minText: range[1],
    maxText: range[2]
  };
}

function DetailTable({ table, title = '明细表' }: { table: AnyRecord; title?: string }) {
  const columns = asArray<string>(table.columns);
  const rows = asArray<string[]>(table.rows);
  return (
    <section className="detail-table-section">
      <div className="detail-table-head">
        <h3>{title}</h3>
        {table.truncated && <span>仅显示前 200 行</span>}
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr>{columns.map((column) => <th key={column}>{column}</th>)}</tr></thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex}>{columns.map((column, index) => <td key={`${column}-${index}`}>{row[index]}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function findSection(detail: DetailPayload, keywords: string[]) {
  return asArray(detail.sections).find((section) =>
    keywords.some((keyword) => text(section.title).includes(keyword)));
}

function remainingSections(detail: DetailPayload, used: AnyRecord[]) {
  return asArray(detail.sections).filter((section) => !used.includes(section));
}

function buildEvidenceBarOption(evidence: AnyRecord) {
  const bars = asArray(evidence.bars);
  const referenceValue = typeof evidence.referenceValue === 'number' ? evidence.referenceValue : null;
  return {
    tooltip: {
      ...chartTooltipStyle,
      formatter: (params: any) => {
        const item = bars[params.dataIndex] ?? {};
        return `${text(item.label)}<br/>${text(item.valueText, String(params.value))}<br/>${text(item.metaText)}`;
      }
    },
    grid: { left: 116, right: 34, top: 22, bottom: 28 },
    xAxis: {
      type: 'value',
      axisLabel: chartAxisLabel,
      splitLine: { lineStyle: { color: 'rgba(148, 163, 184, 0.18)', type: 'dashed' } }
    },
    yAxis: {
      type: 'category',
      data: bars.map((b) => text(b.label, '--')),
      axisLabel: { color: '#334155', fontSize: 11 },
      axisTick: { show: false },
      axisLine: { lineStyle: { color: '#dbe3ef' } }
    },
    series: [{
      type: 'bar',
      barWidth: 14,
      data: bars.map((b) => ({
        value: num(b.value),
        itemStyle: {
          color: text(b.fill, text(evidence.accentColor, '#2563eb')),
          borderRadius: [0, 7, 7, 0],
          shadowBlur: 8,
          shadowColor: 'rgba(37, 99, 235, 0.14)'
        }
      })),
      label: {
        show: true,
        position: 'right',
        color: '#475569',
        fontSize: 11,
        formatter: (params: any) => text(bars[params.dataIndex]?.valueText, String(params.value))
      },
      markLine: referenceValue === null ? undefined : {
        symbol: 'none',
        label: { formatter: text(evidence.referenceText, '基线'), color: '#0f766e' },
        lineStyle: { color: '#0f766e', type: 'dashed', width: 1.4 },
        data: [{ xAxis: referenceValue }]
      }
    }]
  };
}

function buildEvidenceCurveOption(evidence: AnyRecord) {
  const curve = asArray(evidence.curvePoints);
  const jumpAxis = typeof evidence.jumpAxis === 'number' ? evidence.jumpAxis : null;
  const jumpPressure = typeof evidence.jumpPressure === 'number' ? evidence.jumpPressure : null;
  return {
    tooltip: {
      ...chartTooltipStyle,
      trigger: 'axis',
      formatter: (params: any[]) => {
        const p = params?.[0];
        return p ? `轴位 ${p.value[0]}<br/>压力 ${p.value[1]}` : '';
      }
    },
    grid: { left: 50, right: 26, top: 22, bottom: 34 },
    xAxis: {
      type: 'value',
      name: '轴位',
      nameTextStyle: { color: '#64748b' },
      axisLabel: chartAxisLabel,
      splitLine: { lineStyle: { color: 'rgba(148, 163, 184, 0.14)' } }
    },
    yAxis: {
      type: 'value',
      name: '压力',
      nameTextStyle: { color: '#64748b' },
      axisLabel: chartAxisLabel,
      splitLine: { lineStyle: { color: 'rgba(148, 163, 184, 0.18)', type: 'dashed' } }
    },
    series: [{
      type: 'line',
      data: curve.map((p) => [num(p.axis), num(p.pressure)]),
      smooth: true,
      showSymbol: false,
      lineStyle: { width: 2.6, color: text(evidence.accentColor, '#2563eb') },
      areaStyle: { color: 'rgba(37, 99, 235, 0.08)' },
      markPoint: jumpAxis === null || jumpPressure === null ? undefined : {
        symbolSize: 44,
        label: { formatter: '跳变', color: '#ffffff', fontSize: 10 },
        itemStyle: { color: '#ef4444' },
        data: [{ coord: [jumpAxis, jumpPressure] }]
      }
    }]
  };
}

function buildRowCurveOption(row: AnyRecord) {
  return {
    ...buildEvidenceCurveOption({
      curvePoints: row.curvePoints,
      jumpAxis: row.jumpAxis,
      jumpPressure: row.jumpPressure,
      accentColor: text(row.markerColor, '#2563eb')
    }),
    grid: { left: 34, right: 12, top: 12, bottom: 20 }
  };
}

function buildSampleCoverageOption(rows: ReturnType<typeof parseSampleCoverageRows>, baseline: number | null) {
  const recentStart = rows.findIndex((row) => row.isRecent);
  const recentEnd = rows.length - 1;
  return {
    tooltip: {
      ...chartTooltipStyle,
      trigger: 'axis',
      formatter: (params: any[]) => {
        const index = params?.[0]?.dataIndex ?? 0;
        const row = rows[index];
        return row
          ? `${row.date}<br/>有效 SN ${row.snText}<br/>关注曲线 ${row.concernCurveText} / 压力曲线 ${row.pressureCurveText}<br/>关注率 ${row.rateText}<br/>${row.windowText}`
          : '';
      }
    },
    legend: {
      left: 8,
      top: 2,
      textStyle: { color: '#475569', fontSize: 12 },
      itemWidth: 14,
      itemHeight: 8
    },
    grid: { left: 54, right: 62, top: 54, bottom: 42 },
    xAxis: {
      type: 'category',
      data: rows.map((row) => row.date.slice(5)),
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
        axisLabel: { ...chartAxisLabel, formatter: '{value}%' },
        splitLine: { show: false }
      }
    ],
    series: [
      {
        name: '压力曲线',
        type: 'bar',
        yAxisIndex: 0,
        data: rows.map((row) => row.pressureCurveCount),
        barMaxWidth: 26,
        itemStyle: {
          borderRadius: [6, 6, 0, 0],
          color: (params: any) => rows[params.dataIndex]?.isRecent ? '#2563eb' : 'rgba(37, 99, 235, 0.42)'
        }
      },
      {
        name: '关注率',
        type: 'line',
        yAxisIndex: 1,
        data: rows.map((row) => row.rate),
        smooth: true,
        symbolSize: 7,
        lineStyle: { width: 3, color: '#0f766e' },
        itemStyle: { color: '#0f766e', borderColor: '#ffffff', borderWidth: 2 },
        areaStyle: { color: 'rgba(20, 184, 166, 0.08)' },
        markLine: baseline === null ? undefined : {
          symbol: 'none',
          label: { formatter: `基线 ${formatNumber(baseline)}%`, color: '#64748b' },
          lineStyle: { color: '#64748b', type: 'dashed', width: 1.4 },
          data: [{ yAxis: baseline }]
        },
        markArea: recentStart < 0 ? undefined : {
          itemStyle: { color: 'rgba(37, 99, 235, 0.055)' },
          data: [[{ xAxis: rows[recentStart]?.date.slice(5) }, { xAxis: rows[recentEnd]?.date.slice(5) }]]
        }
      }
    ]
  };
}

function ReportModal({
  text: reportText,
  closing,
  onClose
}: {
  text: string;
  closing: boolean;
  onClose: () => void;
}) {
  return (
    <div className={`drawer-backdrop ${closing ? 'closing' : ''}`} onClick={onClose}>
      <aside className="report-modal" onClick={(event) => event.stopPropagation()}>
        <div className="drawer-head">
          <div>
            <span>B2B 扣合工艺分析</span>
            <h2>完整报告</h2>
          </div>
          <button onClick={onClose}><X /></button>
        </div>
        <MarkdownBlock value={reportText || '暂无完整报告。'} />
      </aside>
    </div>
  );
}

export default App;
