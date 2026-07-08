using EW_Assistant.Diagnostics;
using EW_Assistant.Services;
using EW_Assistant.Services.Processes;
using EW_Assistant.Services.Reports;
using Microsoft.Win32;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.ComponentModel;
using System.Data;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Controls.Primitives;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Runtime.InteropServices;

namespace EW_Assistant.Views.Processes
{
    public partial class ProcessAnalysisView : UserControl, INotifyPropertyChanged
    {
        private const string InitialAiConclusionText = "";
        private const int MinimumDashboardBuildMilliseconds = 2800;
        private const int DifyProcessDataInputSoftLimit = 15000;
        private const int AiTextFieldSoftLimit = 180;
        private const int KeyFactorModuleAiTextLimit = 620;
        private const string DataBoundaryPromptClause =
            "所有判断必须区分【数据已显示】和【待复核假设】；补偿算法、润滑、材料硬度、影像/声学检测、DOE 等不能写成已确认原因，只有在数据直接支持或作为待复核动作时才能提及。";
        private const string B2BSignalRiskIconData = "M12,3 L20,7 V12 C20,17 16.6,20 12,21 C7.4,20 4,17 4,12 V7 Z M12,8 V13 M12,16 H12.01";
        private const string B2BSignalSampleIconData = "M5,5 H14 V14 H5 Z M10,10 H19 V19 H10 Z";
        private const string B2BSignalFactorIconData = "M12,4 L17,9 L15,15 H9 L7,9 Z M12,15 V20 M8,18 H16";
        private bool _taskWebViewNavigationStarted;

        public ObservableCollection<ProcessDefinition> ProcessOptions { get; } =
            new ObservableCollection<ProcessDefinition>();

        public ObservableCollection<ProcessAnalysisTaskOption> AnalysisTaskOptions { get; } =
            new ObservableCollection<ProcessAnalysisTaskOption>();

        public ObservableCollection<ProcessFactorItem> KeyFactors { get; } =
            new ObservableCollection<ProcessFactorItem>();

        public ObservableCollection<ProcessAnalysisVariantOption> AnalysisVariantOptions { get; } =
            new ObservableCollection<ProcessAnalysisVariantOption>();

        public string CurrentProcessName
        {
            get => _currentProcessName;
            private set
            {
                if (_currentProcessName == value)
                    return;

                _currentProcessName = value ?? string.Empty;
                OnPropertyChanged(nameof(CurrentProcessName));
            }
        }
        private string _currentProcessName = string.Empty;

        public string CurrentProcessStatus
        {
            get => _currentProcessStatus;
            private set
            {
                if (_currentProcessStatus == value)
                    return;

                _currentProcessStatus = value ?? string.Empty;
                OnPropertyChanged(nameof(CurrentProcessStatus));
            }
        }
        private string _currentProcessStatus = string.Empty;

        public string CurrentAnalysisModeName
        {
            get => _currentAnalysisModeName;
            private set
            {
                if (_currentAnalysisModeName == value)
                    return;

                _currentAnalysisModeName = value ?? string.Empty;
                OnPropertyChanged(nameof(CurrentAnalysisModeName));
            }
        }
        private string _currentAnalysisModeName = "未选择";

        public string CurrentAnalysisRangeName
        {
            get => _currentAnalysisRangeName;
            private set
            {
                if (_currentAnalysisRangeName == value)
                    return;

                _currentAnalysisRangeName = value ?? string.Empty;
                OnPropertyChanged(nameof(CurrentAnalysisRangeName));
            }
        }
        private string _currentAnalysisRangeName = "参数待配置";

        public bool HasSelectedAnalysisTask =>
            !string.IsNullOrWhiteSpace(_currentProcessCode);

        public bool ShowProcessOverviewPanel =>
            !ShowB2BWorkspaceAsPrimary
            && !ShowB2BMachineComparisonWorkspaceAsPrimary;

        public bool ShowB2BWorkspaceAsPrimary =>
            HasSelectedAnalysisTask
            && IsCurrentProcessB2B
            && _currentAnalysisMode == ProcessAnalysisMode.SingleMachine;

        public bool ShowB2BMachineComparisonWorkspaceAsPrimary =>
            HasSelectedAnalysisTask
            && IsCurrentProcessB2B
            && _currentAnalysisMode == ProcessAnalysisMode.MultiMachineComparison;

        public bool ShowPendingAnalysisTaskPanel =>
            HasSelectedAnalysisTask
            && !ShowB2BWorkspaceAsPrimary
            && !ShowB2BMachineComparisonWorkspaceAsPrimary;

        public string PendingAnalysisTaskBadgeText =>
            _currentAnalysisMode == ProcessAnalysisMode.MultiMachineComparison
                ? "对比模式"
                : "暂未启用";

        public string PendingAnalysisTaskTitle =>
            _currentAnalysisMode == ProcessAnalysisMode.MultiMachineComparison
                ? "多设备对比配置"
                : "当前任务暂未启用真实分析";

        public bool IsB2BSingleMachineTaskActive =>
            HasSelectedAnalysisTask
            && IsCurrentProcessB2B
            && _currentAnalysisMode == ProcessAnalysisMode.SingleMachine;

        public bool IsB2BMachineComparisonTaskActive =>
            HasSelectedAnalysisTask
            && IsCurrentProcessB2B
            && _currentAnalysisMode == ProcessAnalysisMode.MultiMachineComparison;

        public GridLength B2BToolPanelGapWidth =>
            new GridLength(0);

        public GridLength B2BToolPanelWidth =>
            new GridLength(0);

        public DateTime? StartDate
        {
            get => _startDate;
            set
            {
                if (_startDate == value)
                    return;

                _startDate = value;
                OnPropertyChanged(nameof(StartDate));
                NormalizeDateRange(startChanged: true);
            }
        }
        private DateTime? _startDate = GetDefaultStartDate();

        public DateTime? EndDate
        {
            get => _endDate;
            set
            {
                if (_endDate == value)
                    return;

                _endDate = value;
                OnPropertyChanged(nameof(EndDate));
                NormalizeDateRange(startChanged: false);
            }
        }
        private DateTime? _endDate = DateTime.Today;

        public string DateRangeText
        {
            get => _dateRangeText;
            private set
            {
                if (_dateRangeText == value)
                    return;

                _dateRangeText = value ?? string.Empty;
                OnPropertyChanged(nameof(DateRangeText));
            }
        }
        private string _dateRangeText = string.Empty;

        public string DateRangeSpanText
        {
            get => _dateRangeSpanText;
            private set
            {
                if (_dateRangeSpanText == value)
                    return;

                _dateRangeSpanText = value ?? string.Empty;
                OnPropertyChanged(nameof(DateRangeSpanText));
            }
        }
        private string _dateRangeSpanText = string.Empty;

        private bool _normalizingDateRange;

        public string AiConclusionSummary
        {
            get => _aiConclusionSummary;
            private set
            {
                if (_aiConclusionSummary == value)
                    return;

                _aiConclusionSummary = value ?? string.Empty;
                OnPropertyChanged(nameof(AiConclusionSummary));
                OnPropertyChanged(nameof(CanExportAiConclusion));
                OnPropertyChanged(nameof(HasAiConclusion));
                OnPropertyChanged(nameof(CanGenerateFullAiReport));
                OnPropertyChanged(nameof(FullAiReportButtonText));
                OnPropertyChanged(nameof(ShowInlineAiReportBusy));
                OnPropertyChanged(nameof(ShowInlineAiReportEmpty));
                OnPropertyChanged(nameof(ShowInlineAiReportContent));
                OnPropertyChanged(nameof(InlineAiReportStatusText));
                if (!HasAiConclusion)
                    CloseAiConclusionOverlay(immediate: true);
            }
        }
        private string _aiConclusionSummary = string.Empty;

        public bool CanExportAiConclusion =>
            !string.IsNullOrWhiteSpace(AiConclusionSummary)
            && !string.Equals(AiConclusionSummary.Trim(), InitialAiConclusionText, StringComparison.Ordinal)
            && !string.Equals(AiConclusionSummary.Trim(), "待接入 AI Workflow 输出结论。", StringComparison.Ordinal);

        public bool HasAiConclusion => CanExportAiConclusion;

        public bool ShowInlineAiReportBusy =>
            IsLoadingProcessData
            || IsGeneratingProcessAnalysis
            || (!HasAiConclusion && IsGeneratingSmallAiConclusions);

        public bool ShowInlineAiReportEmpty =>
            !HasAiConclusion
            && !ShowInlineAiReportBusy;

        public bool ShowInlineAiReportContent =>
            HasAiConclusion
            && !ShowInlineAiReportBusy;

        public string InlineAiReportStatusText
        {
            get
            {
                if (IsLoadingProcessData)
                    return string.IsNullOrWhiteSpace(ProcessModelingStageText) ? "正在读取并建模本地工艺数据" : ProcessModelingStageText;

                if (IsGeneratingProcessAnalysis)
                    return "正在生成完整 AI 分析报告";

                if (IsGeneratingSmallAiConclusions)
                    return "正在生成看板小结论，完整报告随后生成";

                if (HasB2BReportDashboard)
                    return "完整报告尚未生成，可点击生成完整报告";

                return "生成看板后显示完整 AI 分析报告";
            }
        }

        public bool IsAiConclusionExpanded
        {
            get => _isAiConclusionExpanded;
            private set
            {
                if (SetProperty(ref _isAiConclusionExpanded, value, nameof(IsAiConclusionExpanded)))
                    OnPropertyChanged(nameof(AiConclusionButtonText));
            }
        }
        private bool _isAiConclusionExpanded;

        public string AiConclusionButtonText =>
            IsAiConclusionExpanded ? "收起完整报告" : "查看完整报告";

        private int _aiReportOverlayTransitionVersion;

        public bool IsAiReportReadyPulseActive
        {
            get => _isAiReportReadyPulseActive;
            private set => SetProperty(ref _isAiReportReadyPulseActive, value, nameof(IsAiReportReadyPulseActive));
        }
        private bool _isAiReportReadyPulseActive;

        public string SelectedAnalysisVariantCode
        {
            get => _selectedAnalysisVariantCode;
            set
            {
                var normalized = NormalizeVariantCode(value);
                if (_selectedAnalysisVariantCode == normalized)
                    return;

                _selectedAnalysisVariantCode = normalized;
                OnPropertyChanged(nameof(SelectedAnalysisVariantCode));
                OnPropertyChanged(nameof(IsLgAnalysisVariantSelected));
                OnPropertyChanged(nameof(IsSmAnalysisVariantSelected));
            }
        }
        private string _selectedAnalysisVariantCode = "LG";

        public bool IsLgAnalysisVariantSelected
        {
            get => string.Equals(SelectedAnalysisVariantCode, "LG", StringComparison.OrdinalIgnoreCase);
            set
            {
                if (value)
                    SelectedAnalysisVariantCode = "LG";
            }
        }

        public bool IsSmAnalysisVariantSelected
        {
            get => string.Equals(SelectedAnalysisVariantCode, "SM", StringComparison.OrdinalIgnoreCase);
            set
            {
                if (value)
                    SelectedAnalysisVariantCode = "SM";
            }
        }

        public bool IsLgAnalysisVariantAvailable
        {
            get => _isLgAnalysisVariantAvailable;
            private set
            {
                if (_isLgAnalysisVariantAvailable == value)
                    return;

                _isLgAnalysisVariantAvailable = value;
                OnPropertyChanged(nameof(IsLgAnalysisVariantAvailable));
            }
        }
        private bool _isLgAnalysisVariantAvailable = true;

        public bool IsSmAnalysisVariantAvailable
        {
            get => _isSmAnalysisVariantAvailable;
            private set
            {
                if (_isSmAnalysisVariantAvailable == value)
                    return;

                _isSmAnalysisVariantAvailable = value;
                OnPropertyChanged(nameof(IsSmAnalysisVariantAvailable));
            }
        }
        private bool _isSmAnalysisVariantAvailable = true;

        public string ProcessAnalysisStatusText
        {
            get => _processAnalysisStatusText;
            private set
            {
                if (_processAnalysisStatusText == value)
                    return;

                _processAnalysisStatusText = value ?? string.Empty;
                OnPropertyChanged(nameof(ProcessAnalysisStatusText));
            }
        }
        private string _processAnalysisStatusText = "可基于当前日期范围生成 Dify 工艺分析。";

        public bool IsGeneratingProcessAnalysis
        {
            get => _isGeneratingProcessAnalysis;
            private set
            {
                if (_isGeneratingProcessAnalysis == value)
                    return;

                _isGeneratingProcessAnalysis = value;
                OnPropertyChanged(nameof(IsGeneratingProcessAnalysis));
                OnPropertyChanged(nameof(ShowCornerAnalysisActivity));
                OnPropertyChanged(nameof(ShowCentralAnalysisActivity));
                OnPropertyChanged(nameof(AnalysisCornerActivityText));
                OnPropertyChanged(nameof(CanGenerateProcessAnalysis));
                OnPropertyChanged(nameof(GenerateProcessAnalysisButtonText));
                OnPropertyChanged(nameof(CanGenerateFullAiReport));
                OnPropertyChanged(nameof(FullAiReportButtonText));
                OnPropertyChanged(nameof(ShowInlineAiReportBusy));
                OnPropertyChanged(nameof(ShowInlineAiReportEmpty));
                OnPropertyChanged(nameof(ShowInlineAiReportContent));
                OnPropertyChanged(nameof(InlineAiReportStatusText));
            }
        }
        private bool _isGeneratingProcessAnalysis;

        public bool IsGeneratingSmallAiConclusions
        {
            get => _isGeneratingSmallAiConclusions;
            private set
            {
                if (_isGeneratingSmallAiConclusions == value)
                    return;

                _isGeneratingSmallAiConclusions = value;
                OnPropertyChanged(nameof(IsGeneratingSmallAiConclusions));
                OnPropertyChanged(nameof(ShowCornerAnalysisActivity));
                OnPropertyChanged(nameof(AnalysisCornerActivityText));
                OnPropertyChanged(nameof(CanGenerateProcessAnalysis));
                OnPropertyChanged(nameof(GenerateProcessAnalysisButtonText));
                OnPropertyChanged(nameof(CanGenerateFullAiReport));
                OnPropertyChanged(nameof(FullAiReportButtonText));
                OnPropertyChanged(nameof(ShowInlineAiReportBusy));
                OnPropertyChanged(nameof(ShowInlineAiReportEmpty));
                OnPropertyChanged(nameof(ShowInlineAiReportContent));
                OnPropertyChanged(nameof(InlineAiReportStatusText));
            }
        }
        private bool _isGeneratingSmallAiConclusions;

        public bool IsLoadingProcessData
        {
            get => _isLoadingProcessData;
            private set
            {
                if (_isLoadingProcessData == value)
                    return;

                _isLoadingProcessData = value;
                OnPropertyChanged(nameof(IsLoadingProcessData));
                OnPropertyChanged(nameof(ShowCornerAnalysisActivity));
                OnPropertyChanged(nameof(ShowCentralAnalysisActivity));
                OnPropertyChanged(nameof(AnalysisCornerActivityText));
                OnPropertyChanged(nameof(CanGenerateProcessAnalysis));
                OnPropertyChanged(nameof(GenerateProcessAnalysisButtonText));
                OnPropertyChanged(nameof(CanGenerateFullAiReport));
                OnPropertyChanged(nameof(ShowInlineAiReportBusy));
                OnPropertyChanged(nameof(ShowInlineAiReportEmpty));
                OnPropertyChanged(nameof(ShowInlineAiReportContent));
                OnPropertyChanged(nameof(InlineAiReportStatusText));
            }
        }
        private bool _isLoadingProcessData;

        public bool ShowCornerAnalysisActivity =>
            IsGeneratingProcessAnalysis || IsGeneratingSmallAiConclusions;

        public bool ShowCentralAnalysisActivity =>
            IsLoadingProcessData && !IsB2BSingleMachineTaskActive;

        public string AnalysisCornerActivityText =>
            IsGeneratingProcessAnalysis
                ? "AI 生成中"
                : IsGeneratingSmallAiConclusions
                    ? "小结论生成中"
                    : string.Empty;

        public string ProcessModelingStageText
        {
            get => _processModelingStageText;
            private set
            {
                if (SetProperty(ref _processModelingStageText, value ?? string.Empty, nameof(ProcessModelingStageText)))
                    OnPropertyChanged(nameof(InlineAiReportStatusText));
            }
        }
        private string _processModelingStageText = "正在读取本地样本、对齐 SN 并生成图表看板";

        public bool CanGenerateProcessAnalysis =>
            !IsLoadingProcessData
            && !IsGeneratingProcessAnalysis
            && !IsGeneratingSmallAiConclusions
            && string.Equals(_currentProcessCode, "B2B", StringComparison.OrdinalIgnoreCase)
            && (_currentAnalysisMode == ProcessAnalysisMode.SingleMachine
                || _currentAnalysisMode == ProcessAnalysisMode.MultiMachineComparison)
            && _hasConfirmedAnalysisData;

        public string GenerateProcessAnalysisButtonText =>
            IsLoadingProcessData
                ? "生成看板中..."
                : IsGeneratingProcessAnalysis
                    ? "AI生成中..."
                    : IsGeneratingSmallAiConclusions
                        ? "小结论生成中..."
                        : _currentAnalysisMode == ProcessAnalysisMode.MultiMachineComparison
                            ? (HasB2BMachineComparisonDashboard ? "重新生成对比" : "生成对比")
                        : string.IsNullOrWhiteSpace(_currentProcessCode)
                            ? "先选择任务"
                            : !_hasConfirmedAnalysisData
                                ? "先确认配置"
                                : HasB2BReportDashboard ? "重新生成看板" : "生成看板";

        public bool CanGenerateFullAiReport =>
            HasB2BReportDashboard
            && _lastB2BPayload != null
            && _currentAnalysisMode == ProcessAnalysisMode.SingleMachine
            && !IsLoadingProcessData
            && !IsGeneratingProcessAnalysis
            && !IsGeneratingSmallAiConclusions;

        public string FullAiReportButtonText =>
            IsGeneratingSmallAiConclusions
                ? "小结论生成中"
                : IsGeneratingProcessAnalysis
                    ? "报告生成中..."
                    : HasAiConclusion ? "查看完整报告" : "生成完整报告";

        public ObservableCollection<ProcessDashboardJumpItem> B2BJumpChartItems { get; } =
            new ObservableCollection<ProcessDashboardJumpItem>();

        public ObservableCollection<ProcessDashboardMetricItem> B2BMetricChartItems { get; } =
            new ObservableCollection<ProcessDashboardMetricItem>();

        public ObservableCollection<ProcessDashboardRecentTrendItem> B2BRecentTrendItems { get; } =
            new ObservableCollection<ProcessDashboardRecentTrendItem>();

        public ObservableCollection<ProcessDashboardRecentAnomalyItem> B2BRecentAnomalyItems { get; } =
            new ObservableCollection<ProcessDashboardRecentAnomalyItem>();

        public ObservableCollection<ProcessDashboardRecentAnomalyItem> B2BTopRecentAnomalyItems { get; } =
            new ObservableCollection<ProcessDashboardRecentAnomalyItem>();

        public ObservableCollection<ProcessDashboardPeriodAnomalyGroupItem> B2BPeriodAnomalyGroups { get; } =
            new ObservableCollection<ProcessDashboardPeriodAnomalyGroupItem>();

        public ObservableCollection<ProcessDashboardInsightItem> B2BReportInsights { get; } =
            new ObservableCollection<ProcessDashboardInsightItem>();

        public ObservableCollection<ProcessMachineComparisonMachineItem> B2BComparisonMachineItems { get; } =
            new ObservableCollection<ProcessMachineComparisonMachineItem>();

        public ObservableCollection<ProcessMachineComparisonRankingItem> B2BComparisonRankingItems { get; } =
            new ObservableCollection<ProcessMachineComparisonRankingItem>();

        public ObservableCollection<ProcessMachineComparisonDailyTrendItem> B2BComparisonDailyTrendItems { get; } =
            new ObservableCollection<ProcessMachineComparisonDailyTrendItem>();

        public ObservableCollection<ProcessMachineComparisonJumpItem> B2BComparisonJumpItems { get; } =
            new ObservableCollection<ProcessMachineComparisonJumpItem>();

        public ObservableCollection<ProcessMachineComparisonMetricDifferenceItem> B2BComparisonMetricDifferenceItems { get; } =
            new ObservableCollection<ProcessMachineComparisonMetricDifferenceItem>();

        public ObservableCollection<ProcessMachineComparisonDataQualityItem> B2BComparisonDataQualityItems { get; } =
            new ObservableCollection<ProcessMachineComparisonDataQualityItem>();

        public ObservableCollection<ProcessBossSignalItem> B2BBossSignalItems { get; } =
            new ObservableCollection<ProcessBossSignalItem>();

        public ObservableCollection<ProcessBossActionItem> B2BBossActionItems { get; } =
            new ObservableCollection<ProcessBossActionItem>();

        public ObservableCollection<ProcessFactorItem> B2BBossFocusFactors { get; } =
            new ObservableCollection<ProcessFactorItem>();

        public ObservableCollection<ProcessFactorItem> B2BKeyFactorFocusItems { get; } =
            new ObservableCollection<ProcessFactorItem>();

        public bool HasB2BKeyFactorFocusItems =>
            B2BKeyFactorFocusItems.Count > 0;

        public bool HasB2BRecentAnomalyItems =>
            B2BRecentAnomalyItems.Count > 0;

        public bool HasB2BTopRecentAnomalyItems =>
            B2BTopRecentAnomalyItems.Count > 0;

        public bool HasB2BPeriodAnomalyGroups =>
            B2BPeriodAnomalyGroups.Count > 0;

        public bool HasB2BRecentTrendItems =>
            B2BRecentTrendItems.Count > 0;

        public string B2BBossHeadlineText
        {
            get => _b2BBossHeadlineText;
            private set => SetProperty(ref _b2BBossHeadlineText, value ?? string.Empty, nameof(B2BBossHeadlineText));
        }
        private string _b2BBossHeadlineText = "--";

        public string B2BBossSubHeadlineText
        {
            get => _b2BBossSubHeadlineText;
            private set => SetProperty(ref _b2BBossSubHeadlineText, value ?? string.Empty, nameof(B2BBossSubHeadlineText));
        }
        private string _b2BBossSubHeadlineText = string.Empty;

        public string B2BComparisonHeadlineText
        {
            get => _b2BComparisonHeadlineText;
            private set => SetProperty(ref _b2BComparisonHeadlineText, value ?? string.Empty, nameof(B2BComparisonHeadlineText));
        }
        private string _b2BComparisonHeadlineText = "--";

        public string B2BComparisonSubHeadlineText
        {
            get => _b2BComparisonSubHeadlineText;
            private set => SetProperty(ref _b2BComparisonSubHeadlineText, value ?? string.Empty, nameof(B2BComparisonSubHeadlineText));
        }
        private string _b2BComparisonSubHeadlineText = string.Empty;

        public ProcessDashboardModuleAiInsight B2BOverallAiInsight { get; } =
            new ProcessDashboardModuleAiInsight("AI洞察");

        public ProcessDashboardModuleAiInsight B2BComparisonAiInsight { get; } =
            new ProcessDashboardModuleAiInsight("设备对比洞察");

        public ProcessDashboardModuleAiInsight B2BKeyFactorModuleAiInsight { get; } =
            new ProcessDashboardModuleAiInsight("AI关键判断");

        public ProcessDashboardModuleAiInsight B2BJumpStructureModuleAiInsight { get; } =
            new ProcessDashboardModuleAiInsight("压力曲线跳变结构");

        public ProcessDashboardModuleAiInsight B2BMetricVolatilityModuleAiInsight { get; } =
            new ProcessDashboardModuleAiInsight("关键过程指标波动");

        private bool _processSingleDashboardWebViewReady;
        private bool _processSingleDashboardWebViewInitializing;
        private string _pendingProcessSingleDashboardDataJson = string.Empty;
        private const int MaxProcessSingleDashboardHeight = 720;

        private bool _processComparisonDashboardWebViewReady;
        private bool _processComparisonDashboardWebViewInitializing;
        private string _pendingProcessComparisonDashboardDataJson = string.Empty;
        private const int MaxProcessComparisonDashboardHeight = 720;

        public bool HasB2BReportDashboard
        {
            get => _hasB2BReportDashboard;
            private set
            {
                if (SetProperty(ref _hasB2BReportDashboard, value, nameof(HasB2BReportDashboard)))
                {
                    OnPropertyChanged(nameof(GenerateProcessAnalysisButtonText));
                    OnPropertyChanged(nameof(CanGenerateFullAiReport));
                    OnPropertyChanged(nameof(ShowInlineAiReportEmpty));
                    OnPropertyChanged(nameof(InlineAiReportStatusText));
                }
            }
        }
        private bool _hasB2BReportDashboard;

        public bool HasB2BMachineComparisonDashboard
        {
            get => _hasB2BMachineComparisonDashboard;
            private set
            {
                if (SetProperty(ref _hasB2BMachineComparisonDashboard, value, nameof(HasB2BMachineComparisonDashboard)))
                {
                    OnPropertyChanged(nameof(GenerateProcessAnalysisButtonText));
                    OnPropertyChanged(nameof(CanGenerateProcessAnalysis));
                }
            }
        }
        private bool _hasB2BMachineComparisonDashboard;

        public string B2BReportScopeText
        {
            get => _b2BReportScopeText;
            private set => SetProperty(ref _b2BReportScopeText, value ?? string.Empty, nameof(B2BReportScopeText));
        }
        private string _b2BReportScopeText = "生成后展示 B2B 分析看板";

        public string B2BReportGeneratedAtText
        {
            get => _b2BReportGeneratedAtText;
            private set => SetProperty(ref _b2BReportGeneratedAtText, value ?? string.Empty, nameof(B2BReportGeneratedAtText));
        }
        private string _b2BReportGeneratedAtText = string.Empty;

        public string B2BOutboundRecordText
        {
            get => _b2BOutboundRecordText;
            private set => SetProperty(ref _b2BOutboundRecordText, value ?? string.Empty, nameof(B2BOutboundRecordText));
        }
        private string _b2BOutboundRecordText = "--";

        public string B2BPressureCurveText
        {
            get => _b2BPressureCurveText;
            private set => SetProperty(ref _b2BPressureCurveText, value ?? string.Empty, nameof(B2BPressureCurveText));
        }
        private string _b2BPressureCurveText = "--";

        public string B2BUniqueSnText
        {
            get => _b2BUniqueSnText;
            private set => SetProperty(ref _b2BUniqueSnText, value ?? string.Empty, nameof(B2BUniqueSnText));
        }
        private string _b2BUniqueSnText = "--";

        public string B2BActiveDateText
        {
            get => _b2BActiveDateText;
            private set => SetProperty(ref _b2BActiveDateText, value ?? string.Empty, nameof(B2BActiveDateText));
        }
        private string _b2BActiveDateText = "--";

        public string B2BMetricCountText
        {
            get => _b2BMetricCountText;
            private set => SetProperty(ref _b2BMetricCountText, value ?? string.Empty, nameof(B2BMetricCountText));
        }
        private string _b2BMetricCountText = "--";

        public string B2BRecentStatusText
        {
            get => _b2BRecentStatusText;
            private set => SetProperty(ref _b2BRecentStatusText, value ?? string.Empty, nameof(B2BRecentStatusText));
        }
        private string _b2BRecentStatusText = "--";

        public string B2BRecentStatusDetailText
        {
            get => _b2BRecentStatusDetailText;
            private set => SetProperty(ref _b2BRecentStatusDetailText, value ?? string.Empty, nameof(B2BRecentStatusDetailText));
        }
        private string _b2BRecentStatusDetailText = string.Empty;

        public string B2BRecentWindowText
        {
            get => _b2BRecentWindowText;
            private set => SetProperty(ref _b2BRecentWindowText, value ?? string.Empty, nameof(B2BRecentWindowText));
        }
        private string _b2BRecentWindowText = "--";

        public string B2BRecentConcernRateText
        {
            get => _b2BRecentConcernRateText;
            private set => SetProperty(ref _b2BRecentConcernRateText, value ?? string.Empty, nameof(B2BRecentConcernRateText));
        }
        private string _b2BRecentConcernRateText = "--";

        public string B2BPeriodConcernRateText
        {
            get => _b2BPeriodConcernRateText;
            private set => SetProperty(ref _b2BPeriodConcernRateText, value ?? string.Empty, nameof(B2BPeriodConcernRateText));
        }
        private string _b2BPeriodConcernRateText = "--";

        public Brush B2BRecentStatusBrush
        {
            get => _b2BRecentStatusBrush;
            private set => SetProperty(ref _b2BRecentStatusBrush, value ?? Brushes.Transparent, nameof(B2BRecentStatusBrush));
        }
        private Brush _b2BRecentStatusBrush = Brushes.Transparent;

        private ProcessSnDataWindow _snDataWindow;
        private FixedProcessParameterWindow _fixedParameterWindow;
        private ProcessMetricStatisticsWindow _metricStatisticsWindow;
        private readonly ProcessDataSourceConfigService _processConfigService = new ProcessDataSourceConfigService();
        private readonly ProcessFactorBackgroundService _factorBackgroundService = new ProcessFactorBackgroundService();
        private readonly ProcessAnalysisPayloadService _processAnalysisPayloadService = new ProcessAnalysisPayloadService();
        private readonly ProcessAnalysisWorkflowClient _processAnalysisWorkflowClient = new ProcessAnalysisWorkflowClient();
        private readonly ProcessAnalysisQaLogService _processAnalysisQaLogService = new ProcessAnalysisQaLogService();
        private readonly ProcessAnalysisExportService _processAnalysisExportService = new ProcessAnalysisExportService();
        private readonly Dictionary<string, ProcessAnalysisDetailAiState> _b2BDetailAiStates =
            new Dictionary<string, ProcessAnalysisDetailAiState>(StringComparer.OrdinalIgnoreCase);
        private UiCoalescer _b2BWorkspaceStateCoalescer;
        private string _lastLoggedB2BWorkspaceMarkdownSignature = string.Empty;
        private CancellationTokenSource _b2BDetailAiGenerationCts;
        private ProcessDataSourceConfig _currentDataConfig;
        private ProcessAnalysisPayload _lastB2BPayload;
        private string _currentProcessCode = string.Empty;
        private ProcessDefinition _currentProcessDefinition;
        private ProcessAnalysisMode _currentAnalysisMode = ProcessAnalysisMode.None;
        private ProcessAnalysisRangeMode _currentRangeMode = ProcessAnalysisRangeMode.DateRange;
        private List<ProcessKeyFactorOption> _selectedKeyFactors = new List<ProcessKeyFactorOption>();
        private bool _hasConfirmedAnalysisData;
        private int _processAnalysisRunVersion;
        private bool _requiredFactorBackgroundAlertShown;

        private bool IsCurrentProcessB2B =>
            string.Equals(_currentProcessCode, "B2B", StringComparison.OrdinalIgnoreCase);

        private Microsoft.Web.WebView2.Wpf.WebView2 ProcessSingleDashboardWebView =>
            B2BSingleMachineView?.DashboardWebView;

        private Microsoft.Web.WebView2.Wpf.WebView2 ProcessComparisonDashboardWebView =>
            B2BComparisonView?.ComparisonDashboardWebView;

        private ScrollViewer InlineAiReportOuterScrollViewer =>
            B2BSingleMachineView?.AiReportOuterScrollViewer;

        private Popup AiConclusionPopup =>
            B2BSingleMachineView?.AiConclusionPopupControl;

        private Border AiConclusionPopupBorder =>
            B2BSingleMachineView?.AiConclusionPopupBorderControl;

        private ScaleTransform AiConclusionPopupScale =>
            B2BSingleMachineView?.AiConclusionPopupScaleTransform;

        public string DataSourceStatusText
        {
            get => _dataSourceStatusText;
            private set
            {
                if (_dataSourceStatusText == value)
                    return;

                _dataSourceStatusText = value ?? string.Empty;
                OnPropertyChanged(nameof(DataSourceStatusText));
            }
        }
        private string _dataSourceStatusText = string.Empty;

        public string RuleStatusText
        {
            get => _ruleStatusText;
            private set
            {
                if (_ruleStatusText == value)
                    return;

                _ruleStatusText = value ?? string.Empty;
                OnPropertyChanged(nameof(RuleStatusText));
            }
        }
        private string _ruleStatusText = string.Empty;

        public ProcessAnalysisView()
        {
            InitializeComponent();
            DataContext = this;

            _b2BWorkspaceStateCoalescer = new UiCoalescer(
                Dispatcher,
                TimeSpan.FromMilliseconds(90),
                DoPostProcessSingleDashboardData);

            B2BBossSignalItems.CollectionChanged += (s, e) => PostB2BDashboardData();
            B2BBossActionItems.CollectionChanged += (s, e) => PostB2BDashboardData();
            B2BBossFocusFactors.CollectionChanged += (s, e) => PostB2BDashboardData();
            B2BKeyFactorFocusItems.CollectionChanged += (s, e) => PostB2BDashboardData();
            B2BJumpChartItems.CollectionChanged += (s, e) => PostB2BDashboardData();
            B2BMetricChartItems.CollectionChanged += (s, e) => PostB2BDashboardData();
            B2BReportInsights.CollectionChanged += (s, e) => PostB2BDashboardData();
            B2BRecentTrendItems.CollectionChanged += (s, e) => PostB2BDashboardData();
            B2BRecentAnomalyItems.CollectionChanged += (s, e) => PostB2BDashboardData();
            B2BTopRecentAnomalyItems.CollectionChanged += (s, e) => PostB2BDashboardData();
            B2BPeriodAnomalyGroups.CollectionChanged += (s, e) => PostB2BDashboardData();
            B2BOverallAiInsight.PropertyChanged += (s, e) => PostB2BDashboardData();
            B2BKeyFactorModuleAiInsight.PropertyChanged += (s, e) => PostB2BDashboardData();
            B2BJumpStructureModuleAiInsight.PropertyChanged += (s, e) => PostB2BDashboardData();
            B2BMetricVolatilityModuleAiInsight.PropertyChanged += (s, e) => PostB2BDashboardData();
            PropertyChanged += (s, e) =>
            {
                PostB2BDashboardData();
            };

            LoadProcessOptions();
            InitializeDateRange();
            InitializeEmptyAnalysisTask();
        }

        private void SelectAnalysisTaskButton_Click(object sender, RoutedEventArgs e)
        {
            var window = new ProcessAnalysisTaskSetupWindow(
                ProcessOptions,
                _currentProcessDefinition,
                _currentAnalysisMode)
            {
                Owner = Window.GetWindow(this)
            };

            if (window.ShowDialog() == true)
                ConfirmAndApplyAnalysisTask(window.SelectedProcess, window.SelectedMode);
        }

        private void AnalysisTaskTile_Click(object sender, RoutedEventArgs e)
        {
            var option = (sender as FrameworkElement)?.DataContext as ProcessAnalysisTaskOption;
            if (option == null)
                return;

            if (!option.IsSelectable || option.Process == null)
            {
                ProcessAnalysisStatusText = option.Title + "暂未接入。";
                MainWindow.PostProgramInfo(option.Title + "暂未接入。", "warn");
                return;
            }

            ConfirmAndApplyAnalysisTask(option.Process, option.Mode);
        }

        private void LoadProcessOptions()
        {
            ProcessOptions.Clear();
            ProcessOptions.Add(new ProcessDefinition
            {
                Code = "B2B",
                Name = "B2B",
                Status = "已启用",
                Description = "设备组装工艺",
                IllustrationPath = "/Assets/ProcessAnalysis/task-b2b-single.png",
                IsAvailable = true
            });
            ProcessOptions.Add(new ProcessDefinition
            {
                Code = "DISPENSE",
                Name = "点胶工艺",
                Status = "待接入",
                Description = "预留点胶压力、胶量、轨迹和固化数据分析入口",
                IllustrationPath = "/Assets/ProcessAnalysis/task-dispense.png",
                IsAvailable = false
            });
            ProcessOptions.Add(new ProcessDefinition
            {
                Code = "VISION",
                Name = "视觉检测工艺",
                Status = "待接入",
                Description = "预留视觉尺寸、缺陷、复检和图片数据分析入口",
                IllustrationPath = "/Assets/ProcessAnalysis/task-vision.png",
                IsAvailable = false
            });
            ProcessOptions.Add(new ProcessDefinition
            {
                Code = "FUTURE-1",
                Name = "其他工艺",
                Status = "未启用",
                Description = "后续按现场数据结构扩展",
                IllustrationPath = "/Assets/ProcessAnalysis/task-custom.png",
                IsAvailable = false
            });

            BuildAnalysisTaskOptions();
        }

        private void BuildAnalysisTaskOptions()
        {
            AnalysisTaskOptions.Clear();

            var b2b = ProcessOptions.FirstOrDefault(item =>
                string.Equals(item.Code, "B2B", StringComparison.OrdinalIgnoreCase));
            if (b2b != null)
            {
                AnalysisTaskOptions.Add(CreateAnalysisTaskOption(
                    b2b,
                    ProcessAnalysisMode.SingleMachine,
                    "B2B 单机分析",
                    "LG / SM 数据",
                    "汇总一段时间总体表现，突出近期异常与趋势变化。",
                    "已启用",
                    "配置 LG/SM 数据路径",
                    "析",
                    true,
                    "#2563EB",
                    "#DBEAFE",
                    "#1D4ED8",
                    "/Assets/ProcessAnalysis/task-b2b-single.png"));

                AnalysisTaskOptions.Add(CreateAnalysisTaskOption(
                    b2b,
                    ProcessAnalysisMode.MultiMachineComparison,
                    "B2B 多设备对比",
                    "基准 / 对比设备",
                    "按基准设备和对比设备组织数据，用于后续查看设备间过程差异。",
                    "对比模式",
                    "配置基准与对比设备",
                    "比",
                    true,
                    "#0F766E",
                    "#CCFBF1",
                    "#0F766E",
                    "/Assets/ProcessAnalysis/task-b2b-compare.png"));
            }

            AddProcessPlaceholderTask("DISPENSE", "点胶工艺分析", "压力 / 胶量 / 轨迹", "待接入");
            AddProcessPlaceholderTask("VISION", "视觉检测分析", "尺寸 / 缺陷 / 复检", "待接入");
            AddProcessPlaceholderTask("FUTURE-1", "其他工艺分析", "现场数据结构确认后扩展", "未启用");
        }

        private void AddProcessPlaceholderTask(string processCode, string title, string subtitle, string status)
        {
            var process = ProcessOptions.FirstOrDefault(item =>
                string.Equals(item.Code, processCode, StringComparison.OrdinalIgnoreCase));
            if (process == null)
                return;

            AnalysisTaskOptions.Add(CreateAnalysisTaskOption(
                process,
                ProcessAnalysisMode.SingleMachine,
                title,
                subtitle,
                process.Description,
                status,
                "数据结构待接入",
                "待",
                false,
                "#94A3B8",
                "#F1F5F9",
                "#64748B"));
        }

        private static ProcessAnalysisTaskOption CreateAnalysisTaskOption(
            ProcessDefinition process,
            ProcessAnalysisMode mode,
            string title,
            string subtitle,
            string description,
            string status,
            string footerText,
            string glyph,
            bool isSelectable,
            string accentColor,
            string badgeBackground,
            string badgeForeground,
            string illustrationPath = null)
        {
            return new ProcessAnalysisTaskOption
            {
                Process = process,
                Mode = mode,
                Title = title ?? string.Empty,
                Subtitle = subtitle ?? string.Empty,
                Description = description ?? string.Empty,
                StatusText = footerText ?? string.Empty,
                BadgeText = status ?? string.Empty,
                Glyph = glyph ?? string.Empty,
                IllustrationPath = !string.IsNullOrWhiteSpace(illustrationPath)
                    ? illustrationPath
                    : process?.IllustrationPath ?? string.Empty,
                IsSelectable = isSelectable,
                AccentBrush = CreateBrush(accentColor),
                BadgeBackground = CreateBrush(badgeBackground),
                BadgeForeground = CreateBrush(badgeForeground)
            };
        }

        private void InitializeDateRange()
        {
            SetDateRange(GetDefaultStartDate(), DateTime.Today);
        }

        private static DateTime GetDefaultStartDate()
        {
            return DateTime.Today.AddMonths(-3);
        }

        private void InitializeEmptyAnalysisTask()
        {
            _currentProcessDefinition = null;
            _currentProcessCode = string.Empty;
            _currentAnalysisMode = ProcessAnalysisMode.None;
            _currentRangeMode = ProcessAnalysisRangeMode.DateRange;
            _hasConfirmedAnalysisData = false;
            CurrentProcessName = "请选择工艺";
            CurrentProcessStatus = "待选择任务";
            CurrentAnalysisModeName = "未选择";
            CurrentAnalysisRangeName = "参数待配置";
            DataSourceStatusText = "待选择";
            RuleStatusText = "待选择";
            ProcessAnalysisStatusText = "等待选择分析任务。";
            KeyFactors.Clear();
            LoadEmptyAnalysisFramework();
            RefreshAnalysisTaskBindings();
        }

        private void ApplyAnalysisTask(ProcessDefinition process, ProcessAnalysisMode mode)
        {
            if (process == null)
                return;

            _processAnalysisRunVersion++;
            IsLoadingProcessData = false;
            IsGeneratingProcessAnalysis = false;
            _currentProcessDefinition = process;
            _currentAnalysisMode = mode == ProcessAnalysisMode.MultiMachineComparison
                ? ProcessAnalysisMode.MultiMachineComparison
                : ProcessAnalysisMode.SingleMachine;
            _hasConfirmedAnalysisData = false;
            CurrentAnalysisModeName = FormatAnalysisMode(_currentAnalysisMode);
            CurrentAnalysisRangeName = FormatPendingAnalysisScopeName(process);
            ApplyProcess(process);
            RefreshAnalysisTaskBindings();

            if (_currentAnalysisMode == ProcessAnalysisMode.MultiMachineComparison)
            {
                ProcessAnalysisStatusText = "多设备对比：请先确认基准设备与对比设备数据路径。";
                ClearB2BReportDashboard();
            }
            else
            {
                ProcessAnalysisStatusText = IsCurrentProcessB2B
                    ? "B2B 参数待确认。"
                    : "当前工艺暂未启用真实分析。";
            }
        }

        private void RefreshAnalysisTaskBindings()
        {
            OnPropertyChanged(nameof(HasSelectedAnalysisTask));
            OnPropertyChanged(nameof(ShowProcessOverviewPanel));
            OnPropertyChanged(nameof(ShowB2BWorkspaceAsPrimary));
            OnPropertyChanged(nameof(ShowB2BMachineComparisonWorkspaceAsPrimary));
            OnPropertyChanged(nameof(ShowPendingAnalysisTaskPanel));
            OnPropertyChanged(nameof(PendingAnalysisTaskBadgeText));
            OnPropertyChanged(nameof(PendingAnalysisTaskTitle));
            OnPropertyChanged(nameof(IsB2BSingleMachineTaskActive));
            OnPropertyChanged(nameof(IsB2BMachineComparisonTaskActive));
            OnPropertyChanged(nameof(B2BToolPanelGapWidth));
            OnPropertyChanged(nameof(B2BToolPanelWidth));
            OnPropertyChanged(nameof(ShowCornerAnalysisActivity));
            OnPropertyChanged(nameof(ShowCentralAnalysisActivity));
            OnPropertyChanged(nameof(AnalysisCornerActivityText));
            OnPropertyChanged(nameof(CanGenerateProcessAnalysis));
            OnPropertyChanged(nameof(GenerateProcessAnalysisButtonText));
        }

        private static string FormatAnalysisMode(ProcessAnalysisMode mode)
        {
            if (mode == ProcessAnalysisMode.MultiMachineComparison)
                return "多设备对比";

            if (mode == ProcessAnalysisMode.SingleMachine)
                return "单机分析";

            return "未选择";
        }

        private static string FormatAnalysisRange(ProcessAnalysisRangeMode mode)
        {
            return mode == ProcessAnalysisRangeMode.FullRange ? "全量分析" : "按日期范围";
        }

        private static string FormatPendingAnalysisScopeName(ProcessDefinition process)
        {
            if (process == null)
                return "参数待配置";

            if (string.Equals(process.Code, "B2B", StringComparison.OrdinalIgnoreCase))
                return "B2B参数待确认";

            return "参数待配置";
        }

        private string FormatConfirmedAnalysisScopeName()
        {
            if (_currentAnalysisMode == ProcessAnalysisMode.MultiMachineComparison)
                return "路径已确认";

            if (string.Equals(_currentProcessCode, "B2B", StringComparison.OrdinalIgnoreCase))
                return NormalizeVariantCode(SelectedAnalysisVariantCode) + " / " + FormatAnalysisRange(_currentRangeMode);

            return "参数已确认";
        }

        private void ApplyProcess(ProcessDefinition process)
        {
            if (process == null)
                return;

            CurrentProcessName = process.Name;
            CurrentProcessStatus = process.Status;
            _currentProcessCode = process.Code ?? string.Empty;
            _currentProcessDefinition = process;

            KeyFactors.Clear();

            if (process.Code == "B2B")
            {
                LoadB2BFramework();
                LoadCurrentProcessDataConfig();
                return;
            }

            DataSourceStatusText = "未接入";
            RuleStatusText = "未启用";
            LoadEmptyAnalysisFramework();
        }

        private void LoadB2BFramework()
        {
            LoadKeyFactorsFromConfig();
            var hasRequiredBackgrounds = ApplyFactorBackgrounds();

            DataSourceStatusText = "待接入";
            RuleStatusText = hasRequiredBackgrounds ? "待确认" : "配置待维护";

            LoadB2BAiConclusion();
        }

        private void LoadEmptyAnalysisFramework()
        {
            AiConclusionSummary = "待接入 AI Workflow 输出结论。";
            ClearB2BReportDashboard();
        }

        private void LoadKeyFactorsFromConfig()
        {
            KeyFactors.Clear();

            var selectedNames = _selectedKeyFactors != null && _selectedKeyFactors.Count > 0
                ? _selectedKeyFactors.Where(x => x.IsSelected && !string.IsNullOrWhiteSpace(x.Name)).Select(x => x.Name.Trim()).ToList()
                : GetDefaultB2BKeyFactorNames().ToList();

            foreach (var name in selectedNames)
            {
                var (status, color) = GetDefaultFactorHeat(name);
                AddFactor(name, status, color);
            }
        }

        private static IEnumerable<string> GetDefaultB2BKeyFactorNames()
        {
            yield return "组装压力";
            yield return "组装对位精度";
            yield return "校准精度";
            yield return "组装水平度";
            yield return "组装速度";
            yield return "吸嘴刚性与底座支持刚性";
            yield return "压力曲线与跳变点";
            yield return "压力与模组位置相互监控";
            yield return "BTB 来料尺寸";
            yield return "CT";
        }

        private static (string Status, string Color) GetDefaultFactorHeat(string factorName)
        {
            switch (factorName)
            {
                case "组装压力":
                case "组装对位精度":
                case "校准精度":
                case "组装速度":
                    return ("稳定", "#10B981");
                case "组装水平度":
                case "吸嘴刚性与底座支持刚性":
                case "压力曲线与跳变点":
                case "压力与模组位置相互监控":
                    return ("高关注", "#DC2626");
                case "BTB 来料尺寸":
                case "CT":
                    return ("待确认", "#F59E0B");
                default:
                    return ("待确认", "#F59E0B");
            }
        }

        private void LoadB2BAiConclusion()
        {
            AiConclusionSummary = InitialAiConclusionText;
            ClearB2BReportDashboard();
        }

        private void LoadCurrentProcessDataConfig()
        {
            _currentDataConfig = _processConfigService.GetOrCreate(_currentProcessCode, CurrentProcessName);
            RefreshProcessDataSourceStatus();
        }

        private void RefreshProcessDataSourceStatus()
        {
            if (_currentDataConfig == null)
            {
                DataSourceStatusText = "待配置";
                RuleStatusText = "待配置";
                RefreshAnalysisVariantOptions();
                return;
            }

            if (_currentAnalysisMode == ProcessAnalysisMode.MultiMachineComparison)
            {
                DataSourceStatusText = _currentDataConfig.HasComparisonPath ? "对比已配置" : "待配置";
                RuleStatusText = _currentDataConfig.HasComparisonPath ? "对比待验证" : "待配置";
            }
            else
            {
                DataSourceStatusText = _currentDataConfig.HasAnyPath ? "已配置" : "待配置";
                RuleStatusText = _currentDataConfig.HasQueryPath ? "3项待验证" : "待配置";
            }
            RefreshAnalysisVariantOptions();
        }

        private void RefreshAnalysisVariantOptions()
        {
            var previous = SelectedAnalysisVariantCode;
            AnalysisVariantOptions.Clear();

            if (_currentDataConfig == null || !_currentDataConfig.HasAnyPath)
            {
                AnalysisVariantOptions.Add(new ProcessAnalysisVariantOption("LG", "LG 数据"));
                AnalysisVariantOptions.Add(new ProcessAnalysisVariantOption("SM", "SM 数据"));
            }
            else
            {
                if (!string.IsNullOrWhiteSpace(_currentDataConfig.LgDataRootPath))
                    AnalysisVariantOptions.Add(new ProcessAnalysisVariantOption("LG", "LG 数据"));
                if (!string.IsNullOrWhiteSpace(_currentDataConfig.SmDataRootPath))
                    AnalysisVariantOptions.Add(new ProcessAnalysisVariantOption("SM", "SM 数据"));
            }

            if (AnalysisVariantOptions.Count == 0)
                AnalysisVariantOptions.Add(new ProcessAnalysisVariantOption("LG", "LG 数据"));

            IsLgAnalysisVariantAvailable = AnalysisVariantOptions.Any(x => string.Equals(x.Code, "LG", StringComparison.OrdinalIgnoreCase));
            IsSmAnalysisVariantAvailable = AnalysisVariantOptions.Any(x => string.Equals(x.Code, "SM", StringComparison.OrdinalIgnoreCase));

            SelectedAnalysisVariantCode = AnalysisVariantOptions.Any(x => string.Equals(x.Code, previous, StringComparison.OrdinalIgnoreCase))
                ? previous
                : AnalysisVariantOptions.First().Code;
        }

        private void ConfirmAndApplyAnalysisTask(ProcessDefinition process, ProcessAnalysisMode mode)
        {
            if (!TryShowAnalysisDataConfirmWindow(
                process,
                mode,
                out var selectedVariantCode,
                out var selectedRangeMode,
                out var selectedStartDate,
                out var selectedEndDate,
                out var selectedKeyFactors))
            {
                return;
            }

            ApplyAnalysisTask(process, mode);
            ApplyConfirmedAnalysisPlan(
                selectedVariantCode,
                selectedRangeMode,
                selectedStartDate,
                selectedEndDate,
                selectedKeyFactors);
        }

        private bool TryShowAnalysisDataConfirmWindow(
            ProcessDefinition process,
            ProcessAnalysisMode mode,
            out string selectedVariantCode,
            out ProcessAnalysisRangeMode selectedRangeMode,
            out DateTime? selectedStartDate,
            out DateTime? selectedEndDate,
            out IReadOnlyList<ProcessKeyFactorOption> selectedKeyFactors)
        {
            selectedVariantCode = SelectedAnalysisVariantCode;
            selectedRangeMode = _currentRangeMode;
            selectedStartDate = StartDate;
            selectedEndDate = EndDate;
            selectedKeyFactors = _selectedKeyFactors;

            if (process == null)
                return false;

            var normalizedMode = mode == ProcessAnalysisMode.MultiMachineComparison
                ? ProcessAnalysisMode.MultiMachineComparison
                : ProcessAnalysisMode.SingleMachine;

            var window = new ProcessAnalysisDataConfirmWindow(
                process,
                normalizedMode,
                SelectedAnalysisVariantCode,
                _currentRangeMode,
                StartDate,
                EndDate,
                _selectedKeyFactors)
            {
                Owner = Window.GetWindow(this)
            };

            if (window.ShowDialog() != true)
                return false;

            selectedVariantCode = window.SelectedVariantCode;
            selectedRangeMode = window.SelectedRangeMode;
            selectedStartDate = window.SelectedStartDate;
            selectedEndDate = window.SelectedEndDate;
            selectedKeyFactors = window.SelectedKeyFactors;
            return true;
        }

        private void ApplyConfirmedAnalysisPlan(
            string selectedVariantCode,
            ProcessAnalysisRangeMode selectedRangeMode,
            DateTime? selectedStartDate,
            DateTime? selectedEndDate,
            IReadOnlyList<ProcessKeyFactorOption> selectedKeyFactors)
        {
            LoadCurrentProcessDataConfig();
            _selectedKeyFactors = selectedKeyFactors?.Select(x => new ProcessKeyFactorOption
            {
                Name = x.Name ?? string.Empty,
                IsSelected = x.IsSelected
            }).ToList() ?? new List<ProcessKeyFactorOption>();
            LoadKeyFactorsFromConfig();
            ApplyFactorBackgrounds();
            SelectedAnalysisVariantCode = selectedVariantCode;
            _currentRangeMode = selectedRangeMode;
            if (_currentRangeMode == ProcessAnalysisRangeMode.DateRange
                && selectedStartDate.HasValue
                && selectedEndDate.HasValue)
            {
                SetDateRange(selectedStartDate.Value, selectedEndDate.Value);
            }
            else
            {
                UpdateDateRangeText();
            }

            _hasConfirmedAnalysisData = true;
            CurrentAnalysisRangeName = FormatConfirmedAnalysisScopeName();
            RefreshAnalysisTaskBindings();

            var message = _currentAnalysisMode == ProcessAnalysisMode.MultiMachineComparison
                ? "多设备对比路径已确认。"
                : "单机分析数据路径已确认：" + CurrentAnalysisRangeName + "。";
            ProcessAnalysisStatusText = message;
            MainWindow.PostProgramInfo(message, "ok");

            if (_currentAnalysisMode == ProcessAnalysisMode.SingleMachine
                && string.Equals(_currentProcessCode, "B2B", StringComparison.OrdinalIgnoreCase))
            {
                _ = RunProcessDataPreviewAndAutoAiAsync();
            }
            else if (_currentAnalysisMode == ProcessAnalysisMode.MultiMachineComparison
                && string.Equals(_currentProcessCode, "B2B", StringComparison.OrdinalIgnoreCase))
            {
                _ = RunB2BMachineComparisonPreviewAndAiAsync();
            }
        }

        private void OpenSnDataWindowButton_Click(object sender, RoutedEventArgs e)
        {
            if (!EnsureB2BSingleMachineTask("查看 SN 工艺数据"))
                return;

            if (_snDataWindow != null)
            {
                _snDataWindow.WindowState = WindowState.Maximized;
                _snDataWindow.Activate();
                return;
            }

            if (_currentDataConfig == null)
                LoadCurrentProcessDataConfig();

            _snDataWindow = new ProcessSnDataWindow(
                _currentDataConfig,
                GetQueryDatesForCurrentRange(),
                SelectedAnalysisVariantCode)
            {
                Owner = Window.GetWindow(this),
                WindowState = WindowState.Maximized
            };
            _snDataWindow.Closed += (_, __) => _snDataWindow = null;
            _snDataWindow.Show();
        }

        private void OpenFixedProcessParameterWindowButton_Click(object sender, RoutedEventArgs e)
        {
            if (!EnsureB2BSingleMachineTask("查看固定工艺参数"))
                return;

            if (_fixedParameterWindow != null)
            {
                _fixedParameterWindow.WindowState = WindowState.Maximized;
                _fixedParameterWindow.Activate();
                return;
            }

            if (_currentDataConfig == null)
                LoadCurrentProcessDataConfig();

            _fixedParameterWindow = new FixedProcessParameterWindow(_currentDataConfig)
            {
                Owner = Window.GetWindow(this),
                WindowState = WindowState.Maximized
            };
            _fixedParameterWindow.Closed += (_, __) => _fixedParameterWindow = null;
            _fixedParameterWindow.Show();
        }

        private void OpenMetricStatisticsWindowButton_Click(object sender, RoutedEventArgs e)
        {
            if (!EnsureB2BSingleMachineTask("查看过程指标统计"))
                return;

            if (_metricStatisticsWindow != null)
            {
                _metricStatisticsWindow.WindowState = WindowState.Maximized;
                _metricStatisticsWindow.Activate();
                return;
            }

            LoadCurrentProcessDataConfig();

            _metricStatisticsWindow = new ProcessMetricStatisticsWindow(
                _currentDataConfig,
                GetQueryDatesForCurrentRange(),
                SelectedAnalysisVariantCode)
            {
                Owner = Window.GetWindow(this),
                WindowState = WindowState.Maximized
            };
            _metricStatisticsWindow.Closed += (_, __) => _metricStatisticsWindow = null;
            _metricStatisticsWindow.Show();
        }

        private bool EnsureB2BSingleMachineTask(string actionName)
        {
            if (string.IsNullOrWhiteSpace(_currentProcessCode))
            {
                ProcessAnalysisStatusText = "请先选择分析任务，再" + actionName + "。";
                MainWindow.PostProgramInfo("请先选择分析任务。", "warn");
                return false;
            }

            if (_currentAnalysisMode == ProcessAnalysisMode.MultiMachineComparison)
            {
                ProcessAnalysisStatusText = actionName + "当前仅适用于 B2B 单机分析。";
                MainWindow.PostProgramInfo("当前入口仅适用于 B2B 单机分析。", "warn");
                return false;
            }

            if (!string.Equals(_currentProcessCode, "B2B", StringComparison.OrdinalIgnoreCase))
            {
                ProcessAnalysisStatusText = actionName + "当前仅适用于已接入的 B2B 工艺。";
                MainWindow.PostProgramInfo("当前工艺暂未接入该入口。", "warn");
                return false;
            }

            if (!_hasConfirmedAnalysisData)
            {
                ProcessAnalysisStatusText = "B2B 参数待确认。";
                MainWindow.PostProgramInfo("请先确认 B2B 分析参数。", "warn");
                return false;
            }

            return true;
        }

        private void OpenCrossProcessAnalysisButton_Click(object sender, RoutedEventArgs e)
        {
            PostCrossProcessAnalysisPlaceholder("跨设备工艺分析");
        }

        private void ImportExternalProcessDataButton_Click(object sender, RoutedEventArgs e)
        {
            PostCrossProcessAnalysisPlaceholder("外部数据导入");
        }

        private void OpenProcessTemplateLibraryButton_Click(object sender, RoutedEventArgs e)
        {
            PostCrossProcessAnalysisPlaceholder("工艺模板管理");
        }

        private static void PostCrossProcessAnalysisPlaceholder(string entryName)
        {
            MainWindow.PostProgramInfo(entryName + "入口已预留，待外部设备数据结构确认后接入。", "info");
        }

        private IReadOnlyList<DateTime> GetQueryDates()
        {
            if (!StartDate.HasValue || !EndDate.HasValue)
                return new[] { DateTime.Today };

            var start = StartDate.Value.Date;
            var end = EndDate.Value.Date;
            if (start > end)
            {
                var temp = start;
                start = end;
                end = temp;
            }

            var dates = new List<DateTime>();
            for (var day = end; day >= start; day = day.AddDays(-1))
                dates.Add(day);

            return dates;
        }

        private IReadOnlyList<DateTime> GetQueryDatesForCurrentRange()
        {
            if (_currentRangeMode != ProcessAnalysisRangeMode.FullRange)
                return GetQueryDates();

            var dates = DiscoverFullRangeDates();
            return dates.Count > 0 ? dates : GetQueryDates();
        }

        private IReadOnlyList<DateTime> DiscoverFullRangeDates()
        {
            if (_currentDataConfig == null)
                return Array.Empty<DateTime>();

            var rootPath = GetSelectedVariantRootPath();
            return DiscoverFullRangeDates(rootPath, _currentDataConfig.DateDirectoryPattern);
        }

        private static IReadOnlyList<DateTime> DiscoverFullRangeDates(string rootPath, string dateDirectoryPattern = null)
        {
            if (string.IsNullOrWhiteSpace(rootPath) || !Directory.Exists(rootPath))
                return Array.Empty<DateTime>();

            var dates = new SortedSet<DateTime>();
            try
            {
                foreach (var directory in Directory.EnumerateDirectories(rootPath, "*", SearchOption.TopDirectoryOnly))
                {
                    DateTime date;
                    if (TryParseDateDirectoryName(Path.GetFileName(directory), dateDirectoryPattern, out date))
                        dates.Add(date.Date);
                }
            }
            catch
            {
                return Array.Empty<DateTime>();
            }

            return dates.Reverse().ToList();
        }

        private static bool TryParseDateDirectoryName(string text, string dateDirectoryPattern, out DateTime date)
        {
            date = DateTime.MinValue;
            var directoryName = (text ?? string.Empty).Trim();
            var pattern = (dateDirectoryPattern ?? string.Empty).Trim();
            if (!string.IsNullOrWhiteSpace(directoryName)
                && !string.IsNullOrWhiteSpace(pattern)
                && DateTime.TryParseExact(directoryName, pattern, CultureInfo.InvariantCulture, DateTimeStyles.None, out date))
            {
                return true;
            }

            return TryParseDateFromText(directoryName, out date);
        }

        private static bool TryParseDateFromText(string text, out DateTime date)
        {
            date = DateTime.MinValue;
            if (string.IsNullOrWhiteSpace(text))
                return false;

            foreach (var format in new[] { "yyyy-MM-dd", "yyyyMMdd", "yyyy_MM_dd", "yyyy.MM.dd" })
            {
                if (DateTime.TryParseExact(text.Trim(), format, CultureInfo.InvariantCulture, DateTimeStyles.None, out date))
                    return true;
            }

            var match = Regex.Match(text, @"(?<y>20\d{2})[-_.]?(?<m>\d{2})[-_.]?(?<d>\d{2})");
            if (!match.Success)
                return false;

            return DateTime.TryParseExact(
                match.Groups["y"].Value + match.Groups["m"].Value + match.Groups["d"].Value,
                "yyyyMMdd",
                CultureInfo.InvariantCulture,
                DateTimeStyles.None,
                out date);
        }

        private string GetEffectiveRangeText()
        {
            return _currentRangeMode == ProcessAnalysisRangeMode.FullRange
                ? "全量分析"
                : DateRangeText;
        }

        private string GetSelectedVariantRootPath()
        {
            if (_currentDataConfig == null)
                return string.Empty;

            return string.Equals(SelectedAnalysisVariantCode, "SM", StringComparison.OrdinalIgnoreCase)
                ? _currentDataConfig.SmDataRootPath
                : _currentDataConfig.LgDataRootPath;
        }


        private void NormalizeDateRange(bool startChanged)
        {
            if (_normalizingDateRange)
                return;

            _normalizingDateRange = true;
            try
            {
                if (StartDate.HasValue && EndDate.HasValue && StartDate.Value.Date > EndDate.Value.Date)
                {
                    if (startChanged)
                    {
                        _endDate = StartDate.Value.Date;
                        OnPropertyChanged(nameof(EndDate));
                    }
                    else
                    {
                        _startDate = EndDate.Value.Date;
                        OnPropertyChanged(nameof(StartDate));
                    }
                }

                UpdateDateRangeText();
            }
            finally
            {
                _normalizingDateRange = false;
            }
        }

        private void SetDateRange(DateTime start, DateTime end)
        {
            _normalizingDateRange = true;
            try
            {
                _startDate = start.Date;
                _endDate = end.Date;
                OnPropertyChanged(nameof(StartDate));
                OnPropertyChanged(nameof(EndDate));
                UpdateDateRangeText();
            }
            finally
            {
                _normalizingDateRange = false;
            }
        }

        private void UpdateDateRangeText()
        {
            if (_currentRangeMode == ProcessAnalysisRangeMode.FullRange)
            {
                DateRangeText = "全量分析";
                DateRangeSpanText = "全部数据";
                return;
            }

            if (!StartDate.HasValue || !EndDate.HasValue)
            {
                DateRangeText = "请选择日期范围";
                DateRangeSpanText = "未完成";
                return;
            }

            var start = StartDate.Value.Date;
            var end = EndDate.Value.Date;
            DateRangeText = start == end
                ? start.ToString("yyyy-MM-dd")
                : $"{start:yyyy-MM-dd} 至 {end:yyyy-MM-dd}";
            DateRangeSpanText = "共 " + Math.Max(1, (end - start).Days + 1) + " 天";
        }

        internal void TaskWebView_Initialized(object sender, EventArgs e)
        {
            InitializeTaskWebView(sender);
        }

        internal void TaskWebView_Loaded(object sender, RoutedEventArgs e)
        {
            InitializeTaskWebView(sender);
        }

        private async void InitializeTaskWebView(object sender)
        {
            var htmlPath = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "Webview2", "html", "embedded.html");
            var webView = sender as Microsoft.Web.WebView2.Wpf.WebView2;
            if (webView == null || _taskWebViewNavigationStarted || !File.Exists(htmlPath))
                return;

            _taskWebViewNavigationStarted = true;
            try
            {
                await webView.EnsureCoreWebView2Async(null);
                SetTaskWebViewControllerVisible(webView, false);
                webView.CoreWebView2.Navigate(BuildTaskWebViewUri(htmlPath).AbsoluteUri);
            }
            catch (Exception ex)
            {
                _taskWebViewNavigationStarted = false;
                Dispatcher.BeginInvoke(new Action(() =>
                    MainWindow.PostProgramInfo("工艺分析任务选择页初始化失败：" + ex.Message, "warn")));
            }
        }

        private static Uri BuildTaskWebViewUri(string htmlPath)
        {
            var uriBuilder = new UriBuilder(new Uri(htmlPath, UriKind.Absolute))
            {
                Query = "v=" + BuildTaskWebViewResourceVersion(htmlPath)
            };
            return uriBuilder.Uri;
        }

        private static string BuildTaskWebViewResourceVersion(string htmlPath)
        {
            var latestTicks = File.GetLastWriteTimeUtc(htmlPath).Ticks;
            var htmlDirectory = Path.GetDirectoryName(htmlPath) ?? string.Empty;
            var webviewDirectory = Directory.GetParent(htmlDirectory)?.FullName ?? string.Empty;
            var resourcePaths = new[]
            {
                Path.Combine(webviewDirectory, "css", "styles.css"),
                Path.Combine(webviewDirectory, "js", "card-3d.js"),
                Path.Combine(webviewDirectory, "js", "three.min.js")
            };

            foreach (var resourcePath in resourcePaths)
            {
                if (File.Exists(resourcePath))
                    latestTicks = Math.Max(latestTicks, File.GetLastWriteTimeUtc(resourcePath).Ticks);
            }

            return latestTicks.ToString(CultureInfo.InvariantCulture);
        }

        internal void TaskWebView_NavigationCompleted(
            object sender,
            Microsoft.Web.WebView2.Core.CoreWebView2NavigationCompletedEventArgs e)
        {
            var webView = sender as Microsoft.Web.WebView2.Wpf.WebView2;
            if (webView == null)
                return;

            if (e.IsSuccess)
                return;

            MainWindow.PostProgramInfo("工艺分析任务选择页加载失败。", "warn");
        }

        internal void TaskWebView_WebMessageReceived(object sender, Microsoft.Web.WebView2.Core.CoreWebView2WebMessageReceivedEventArgs e)
        {
            try
            {
                var message = e.WebMessageAsJson;
                if (string.IsNullOrWhiteSpace(message))
                    return;

                var payload = JsonConvert.DeserializeObject<WebviewTaskMessage>(message);
                if (payload == null)
                    return;

                if (string.Equals(payload.Action, "taskPageReady", StringComparison.OrdinalIgnoreCase))
                {
                    var webView = sender as Microsoft.Web.WebView2.Wpf.WebView2;
                    Dispatcher.BeginInvoke(new Action(() => ShowTaskWebViewAfterReady(webView)));
                    return;
                }

                if (!string.Equals(payload.Action, "selectTask", StringComparison.OrdinalIgnoreCase))
                    return;

                Dispatcher.BeginInvoke(new Action(() =>
                {
                    var process = ProcessOptions.FirstOrDefault(p =>
                        string.Equals(p.Code, payload.ProcessCode, StringComparison.OrdinalIgnoreCase));

                    if (process == null)
                    {
                        MainWindow.PostProgramInfo($"未找到工艺：{payload.ProcessCode}", "warn");
                        return;
                    }

                    if (!process.IsAvailable)
                    {
                        ProcessAnalysisStatusText = process.Name + "暂未接入。";
                        MainWindow.PostProgramInfo(process.Name + "暂未接入。", "warn");
                        return;
                    }

                    var mode = string.Equals(payload.Mode, "MultiMachineComparison", StringComparison.OrdinalIgnoreCase)
                        ? ProcessAnalysisMode.MultiMachineComparison
                        : ProcessAnalysisMode.SingleMachine;

                    ConfirmAndApplyAnalysisTask(process, mode);
                }));
            }
            catch (Exception ex)
            {
                Dispatcher.BeginInvoke(new Action(() =>
                {
                    MainWindow.PostProgramInfo("任务卡片点击处理失败：" + ex.Message, "warn");
                }));
            }
        }

        private void ShowTaskWebViewAfterReady(Microsoft.Web.WebView2.Wpf.WebView2 webView)
        {
            if (HasSelectedAnalysisTask || webView == null)
                return;

            SetTaskWebViewControllerVisible(webView, true);
        }

        private static void SetTaskWebViewControllerVisible(Microsoft.Web.WebView2.Wpf.WebView2 webView, bool visible)
        {
            if (webView == null)
                return;

            try
            {
                var controllerProperty = webView.GetType().GetProperty(
                    "CoreWebView2Controller",
                    System.Reflection.BindingFlags.Instance
                    | System.Reflection.BindingFlags.Public
                    | System.Reflection.BindingFlags.NonPublic);
                var controller = controllerProperty?.GetValue(webView);
                var visibleProperty = controller?.GetType().GetProperty(
                    "IsVisible",
                    System.Reflection.BindingFlags.Instance
                    | System.Reflection.BindingFlags.Public
                    | System.Reflection.BindingFlags.NonPublic);
                visibleProperty?.SetValue(controller, visible, null);
            }
            catch
            {
                // 如果当前 WebView2 版本未暴露 controller，可见性控制交给 HTML 启动态处理。
            }
        }

        public event PropertyChangedEventHandler PropertyChanged;

        private bool SetProperty<T>(ref T storage, T value, string propertyName)
        {
            if (EqualityComparer<T>.Default.Equals(storage, value))
                return false;

            storage = value;
            OnPropertyChanged(propertyName);
            return true;
        }

        private void OnPropertyChanged(string propertyName)
        {
            PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(propertyName));
        }
    }
}
