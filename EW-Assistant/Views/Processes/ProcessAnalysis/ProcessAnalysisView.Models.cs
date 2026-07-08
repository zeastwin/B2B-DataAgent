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
using System.Windows.Media.Animation;
using System.Runtime.InteropServices;

namespace EW_Assistant.Views.Processes
{
    public sealed class ProcessAnalysisTaskOption
    {
        public ProcessDefinition Process { get; set; }
        public ProcessAnalysisMode Mode { get; set; } = ProcessAnalysisMode.None;
        public string Title { get; set; } = string.Empty;
        public string Subtitle { get; set; } = string.Empty;
        public string Description { get; set; } = string.Empty;
        public string StatusText { get; set; } = string.Empty;
        public string BadgeText { get; set; } = string.Empty;
        public string Glyph { get; set; } = string.Empty;
        public string IllustrationPath { get; set; } = string.Empty;
        public bool IsSelectable { get; set; }
        public Brush AccentBrush { get; set; } = Brushes.Transparent;
        public Brush BadgeBackground { get; set; } = Brushes.Transparent;
        public Brush BadgeForeground { get; set; } = Brushes.Transparent;
    }

    public sealed class ProcessDefinition
    {
        public string Code { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public string Status { get; set; } = string.Empty;
        public string Description { get; set; } = string.Empty;
        public string IllustrationPath { get; set; } = string.Empty;
        public bool IsAvailable { get; set; }
    }

    public sealed class ProcessKeyFactorOption : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        public string Name
        {
            get => _name;
            set => SetProperty(ref _name, value ?? string.Empty, nameof(Name));
        }
        private string _name = string.Empty;

        public bool IsSelected
        {
            get => _isSelected;
            set => SetProperty(ref _isSelected, value, nameof(IsSelected));
        }
        private bool _isSelected = true;

        private void SetProperty<T>(ref T storage, T value, string propertyName)
        {
            if (EqualityComparer<T>.Default.Equals(storage, value))
                return;

            storage = value;
            PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(propertyName));
        }
    }

    public sealed class ProcessFactorItem : INotifyPropertyChanged
    {
        public event PropertyChangedEventHandler PropertyChanged;

        public ObservableCollection<ProcessFactorEvidenceItem> EvidenceItems { get; } =
            new ObservableCollection<ProcessFactorEvidenceItem>();

        public string Factor
        {
            get => _factor;
            set => SetProperty(ref _factor, value ?? string.Empty, nameof(Factor));
        }
        private string _factor = string.Empty;

        public string HeatText
        {
            get => _heatText;
            set => SetProperty(ref _heatText, value ?? string.Empty, nameof(HeatText));
        }
        private string _heatText = string.Empty;

        public Brush HeatBrush
        {
            get => _heatBrush;
            set => SetProperty(ref _heatBrush, value ?? Brushes.Transparent, nameof(HeatBrush));
        }
        private Brush _heatBrush = Brushes.Transparent;

        public string EvidenceText
        {
            get => _evidenceText;
            set => SetProperty(ref _evidenceText, value ?? string.Empty, nameof(EvidenceText));
        }
        private string _evidenceText = string.Empty;

        public string DataSummaryText
        {
            get => _dataSummaryText;
            set => SetProperty(ref _dataSummaryText, value ?? string.Empty, nameof(DataSummaryText));
        }
        private string _dataSummaryText = string.Empty;

        public bool IsCardAiBusy
        {
            get => _isCardAiBusy;
            set => SetProperty(ref _isCardAiBusy, value, nameof(IsCardAiBusy));
        }
        private bool _isCardAiBusy;

        public string CardAiText
        {
            get => _cardAiText;
            set => SetProperty(ref _cardAiText, value ?? string.Empty, nameof(CardAiText));
        }
        private string _cardAiText = string.Empty;

        public string CardAiStatusText
        {
            get => _cardAiStatusText;
            set => SetProperty(ref _cardAiStatusText, value ?? string.Empty, nameof(CardAiStatusText));
        }
        private string _cardAiStatusText = string.Empty;

        public string BackgroundMeaning
        {
            get => _backgroundMeaning;
            set => SetBackgroundProperty(ref _backgroundMeaning, value ?? string.Empty, nameof(BackgroundMeaning));
        }
        private string _backgroundMeaning = string.Empty;

        public string BackgroundImportance
        {
            get => _backgroundImportance;
            set => SetBackgroundProperty(ref _backgroundImportance, value ?? string.Empty, nameof(BackgroundImportance));
        }
        private string _backgroundImportance = string.Empty;

        public string BackgroundNormalReading
        {
            get => _backgroundNormalReading;
            set => SetBackgroundProperty(ref _backgroundNormalReading, value ?? string.Empty, nameof(BackgroundNormalReading));
        }
        private string _backgroundNormalReading = string.Empty;

        public string BackgroundAbnormalReading
        {
            get => _backgroundAbnormalReading;
            set => SetBackgroundProperty(ref _backgroundAbnormalReading, value ?? string.Empty, nameof(BackgroundAbnormalReading));
        }
        private string _backgroundAbnormalReading = string.Empty;

        public string BackgroundDirectionMeaning
        {
            get => _backgroundDirectionMeaning;
            set => SetBackgroundProperty(ref _backgroundDirectionMeaning, value ?? string.Empty, nameof(BackgroundDirectionMeaning));
        }
        private string _backgroundDirectionMeaning = string.Empty;

        public string BackgroundFirstCheck
        {
            get => _backgroundFirstCheck;
            set => SetBackgroundProperty(ref _backgroundFirstCheck, value ?? string.Empty, nameof(BackgroundFirstCheck));
        }
        private string _backgroundFirstCheck = string.Empty;

        public bool HasBackground =>
            !string.IsNullOrWhiteSpace(BackgroundMeaning)
            || !string.IsNullOrWhiteSpace(BackgroundImportance)
            || !string.IsNullOrWhiteSpace(BackgroundNormalReading)
            || !string.IsNullOrWhiteSpace(BackgroundAbnormalReading)
            || !string.IsNullOrWhiteSpace(BackgroundDirectionMeaning)
            || !string.IsNullOrWhiteSpace(BackgroundFirstCheck);

        private void SetBackgroundProperty(ref string storage, string value, string propertyName)
        {
            if (EqualityComparer<string>.Default.Equals(storage, value))
                return;

            storage = value;
            PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(propertyName));
            PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(nameof(HasBackground)));
        }

        private void SetProperty<T>(ref T storage, T value, string propertyName)
        {
            if (EqualityComparer<T>.Default.Equals(storage, value))
                return;

            storage = value;
            PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(propertyName));
        }
    }

    public sealed class ProcessFactorEvidenceItem
    {
        public string Source { get; set; } = string.Empty;
        public string Name { get; set; } = string.Empty;
        public string Value { get; set; } = string.Empty;
        public string Detail { get; set; } = string.Empty;
        public int MetricCount { get; set; }
        public string MetricNames { get; set; } = string.Empty;
        public int SampleCount { get; set; }
        public double? MedianValue { get; set; }
        public double? RangeMin { get; set; }
        public double? RangeMax { get; set; }
        public double? RangeWidth { get; set; }
        public double? RangeCenter { get; set; }
        public double? MedianDeltaValue { get; set; }
        public string BenchmarkType { get; set; } = string.Empty;
        public string BenchmarkText { get; set; } = string.Empty;
        public string DeltaText { get; set; } = string.Empty;
        public string RiskLevel { get; set; } = string.Empty;
        public string RiskText { get; set; } = string.Empty;
        public string BossConclusion { get; set; } = string.Empty;
        public string ActionHint { get; set; } = string.Empty;
    }

    public sealed class ProcessAnalysisVariantOption
    {
        public ProcessAnalysisVariantOption(string code, string name)
        {
            Code = code ?? string.Empty;
            Name = name ?? string.Empty;
        }

        public string Code { get; }
        public string Name { get; }
    }



    public enum ProcessAnalysisMode
    {
        None = 0,
        SingleMachine = 1,
        MultiMachineComparison = 2
    }

    public enum ProcessAnalysisRangeMode
    {
        DateRange = 0,
        FullRange = 1
    }

    internal sealed class WebviewTaskMessage
    {
        [JsonProperty("action")]
        public string Action { get; set; } = string.Empty;

        [JsonProperty("processCode")]
        public string ProcessCode { get; set; } = string.Empty;

        [JsonProperty("mode")]
        public string Mode { get; set; } = string.Empty;

        [JsonProperty("title")]
        public string Title { get; set; } = string.Empty;
    }

    internal sealed class WebviewDashboardMessage
    {
        [JsonProperty("action")]
        public string Action { get; set; } = string.Empty;

        [JsonProperty("tag")]
        public string Tag { get; set; } = string.Empty;
    }

    public sealed class ProcessBossSignalItem
    {
        public string Title { get; set; } = string.Empty;
        public string Value { get; set; } = string.Empty;
        public string Detail { get; set; } = string.Empty;
        public string DetailTag { get; set; } = string.Empty;
        public Brush AccentBrush { get; set; } = Brushes.Transparent;
        public Brush BackgroundBrush { get; set; } = Brushes.White;
        public Brush BorderBrush { get; set; } = Brushes.Transparent;
        public Geometry IconGeometry { get; set; } = new PathGeometry();
        public string IconPathData { get; set; } = string.Empty;
    }

    public sealed class ProcessBossActionItem
    {
        public string StepText { get; set; } = string.Empty;
        public string Title { get; set; } = string.Empty;
        public string Detail { get; set; } = string.Empty;
        public string MetaText { get; set; } = string.Empty;
        public Brush AccentBrush { get; set; } = Brushes.Transparent;
        public Brush BackgroundBrush { get; set; } = Brushes.White;
        public Brush BorderBrush { get; set; } = Brushes.Transparent;
        public object SourceItem { get; set; }
    }

    public sealed class ProcessDashboardJumpItem
    {
        public string Name { get; set; } = string.Empty;
        public int Count { get; set; }
        public string CountText { get; set; } = string.Empty;
        public string PercentText { get; set; } = string.Empty;
        public double PercentValue { get; set; }
        public Brush BarBrush { get; set; } = Brushes.Transparent;
    }

    public sealed class ProcessDashboardMetricItem
    {
        public string Category { get; set; } = string.Empty;
        public string Metric { get; set; } = string.Empty;
        public string MedianText { get; set; } = string.Empty;
        public string RangeText { get; set; } = string.Empty;
        public double MedianValue { get; set; }
        public double MinValue { get; set; }
        public double MaxValue { get; set; }
        public double RangeMin { get; set; }
        public double RangeMax { get; set; }
        public double RangeWidth { get; set; }
        public double RangeCenter { get; set; }
        public double MedianDeltaValue { get; set; }
        public int SampleCount { get; set; }
        public int OutlierCount { get; set; }
        public int LowOutlierCount { get; set; }
        public int HighOutlierCount { get; set; }
        public double OutlierRateValue { get; set; }
        public double OutlierMinValue { get; set; }
        public double OutlierMaxValue { get; set; }
        public double OutlierCenterValue { get; set; }
        public string OutlierText { get; set; } = string.Empty;
        public string OutlierRangeText { get; set; } = string.Empty;
        public string OutlierSideText { get; set; } = string.Empty;
        public string BenchmarkType { get; set; } = string.Empty;
        public string BenchmarkText { get; set; } = string.Empty;
        public string DeltaText { get; set; } = string.Empty;
        public string RiskLevel { get; set; } = string.Empty;
        public string RiskText { get; set; } = string.Empty;
        public string ActionHint { get; set; } = string.Empty;
        public bool IsCardAiBusy { get; set; }
        public string CardAiText { get; set; } = string.Empty;
        public string CardAiStatusText { get; set; } = string.Empty;
        public double PercentValue { get; set; }
        public Brush BarBrush { get; set; } = Brushes.Transparent;
    }

    public sealed class ProcessDashboardRecentTrendItem
    {
        public string DateText { get; set; } = string.Empty;
        public string ConcernRateText { get; set; } = string.Empty;
        public double ConcernRateValue { get; set; }
        public double ConcernPercentValue { get; set; }
        public string SampleText { get; set; } = string.Empty;
        public int SampleCount { get; set; }
        public int PressureCurveCount { get; set; }
        public int ConcernCurveCount { get; set; }
        public bool IsRecentWindow { get; set; }
        public Brush BarBrush { get; set; } = Brushes.Transparent;
    }

    public sealed class ProcessDashboardRecentAnomalyItem
    {
        public string DateText { get; set; } = string.Empty;
        public string Dimension { get; set; } = string.Empty;
        public string Issue { get; set; } = string.Empty;
        public string Severity { get; set; } = string.Empty;
        public string CurrentValueText { get; set; } = string.Empty;
        public string BaselineText { get; set; } = string.Empty;
        public string SampleText { get; set; } = string.Empty;
        public bool HasCurrentValueText => !string.IsNullOrWhiteSpace(CurrentValueText);
        public bool HasBaselineText => !string.IsNullOrWhiteSpace(BaselineText);
        public bool HasSampleText => !string.IsNullOrWhiteSpace(SampleText);
        public string FocusObjectText { get; set; } = string.Empty;
        public string Evidence { get; set; } = string.Empty;
        public string ActionHint { get; set; } = string.Empty;
        public string AiDiagnosisText { get; set; } = string.Empty;
        public List<ProcessDashboardAnomalySampleEvidenceItem> SampleEvidenceItems { get; } =
            new List<ProcessDashboardAnomalySampleEvidenceItem>();
        public Brush SeverityBrush { get; set; } = Brushes.Transparent;
        public Brush CardBackgroundBrush { get; set; } = new SolidColorBrush(Color.FromRgb(240, 249, 255));
        public Brush CardBorderBrush { get; set; } = new SolidColorBrush(Color.FromRgb(125, 211, 252));
        public Brush ChipBackgroundBrush { get; set; } = new SolidColorBrush(Color.FromRgb(224, 242, 254));
        public Color CardShadowColor { get; set; } = Color.FromRgb(2, 132, 199);
    }

    public sealed class ProcessDashboardPeriodAnomalyGroupItem
    {
        public string Dimension { get; set; } = string.Empty;
        public string Issue { get; set; } = string.Empty;
        public string Severity { get; set; } = string.Empty;
        public int HitCount { get; set; }
        public int AffectedDateCount { get; set; }
        public int SampleEvidenceCount { get; set; }
        public string HitCountText { get; set; } = string.Empty;
        public string AffectedDateCountText { get; set; } = string.Empty;
        public string SampleText { get; set; } = string.Empty;
        public string CurrentValueText { get; set; } = string.Empty;
        public string BaselineText { get; set; } = string.Empty;
        public string FocusObjectText { get; set; } = string.Empty;
        public string Evidence { get; set; } = string.Empty;
        public string ActionHint { get; set; } = string.Empty;
        public bool IsAiBusy { get; set; }
        public string AiAnalysisText { get; set; } = string.Empty;
        public string AiStatusText { get; set; } = string.Empty;
        public List<ProcessDashboardRecentAnomalyItem> Items { get; } =
            new List<ProcessDashboardRecentAnomalyItem>();
        public List<ProcessDashboardAnomalySampleEvidenceItem> SampleEvidenceItems { get; } =
            new List<ProcessDashboardAnomalySampleEvidenceItem>();
        public Brush SeverityBrush { get; set; } = Brushes.Transparent;
        public Brush CardBackgroundBrush { get; set; } = new SolidColorBrush(Color.FromRgb(248, 250, 252));
        public Brush CardBorderBrush { get; set; } = new SolidColorBrush(Color.FromRgb(203, 213, 225));
    }

    internal sealed class RiskFocusObjectDistributionRow
    {
        public string Label { get; set; } = string.Empty;
        public ProcessDashboardRecentAnomalyItem Anomaly { get; set; }
        public Brush Brush { get; set; } = Brushes.Transparent;
    }

    public sealed class ProcessDashboardAnomalySampleEvidenceItem
    {
        public string Sn { get; set; } = string.Empty;
        public string SourceType { get; set; } = string.Empty;
        public string Station { get; set; } = string.Empty;
        public string Signal { get; set; } = string.Empty;
        public string ValueText { get; set; } = string.Empty;
        public string BaselineText { get; set; } = string.Empty;
        public string Metric { get; set; } = string.Empty;
        public string JumpAxisText { get; set; } = string.Empty;
        public string JumpPressureText { get; set; } = string.Empty;
        public List<ProcessDashboardCurvePoint> CurvePoints { get; } =
            new List<ProcessDashboardCurvePoint>();
    }

    public sealed class ProcessDashboardCurvePoint
    {
        public double Axis { get; set; }
        public double Pressure { get; set; }
    }

    public sealed class ProcessDashboardInsightItem
    {
        public string Title { get; set; } = string.Empty;
        public string Detail { get; set; } = string.Empty;
        public Brush AccentBrush { get; set; } = Brushes.Transparent;
    }

    public sealed class ProcessMachineComparisonMachineItem
    {
        public string SlotCode { get; set; } = string.Empty;
        public string MachineName { get; set; } = string.Empty;
        public string RoleText { get; set; } = string.Empty;
        public string RootPathLabel { get; set; } = string.Empty;
        public string StatusCode { get; set; } = string.Empty;
        public string StatusText { get; set; } = string.Empty;
        public string UniqueSnText { get; set; } = string.Empty;
        public string ActiveDateText { get; set; } = string.Empty;
        public string PressureCurveText { get; set; } = string.Empty;
        public string ConcernRateText { get; set; } = string.Empty;
        public double ConcernPercentValue { get; set; }
        public Brush AccentBrush { get; set; } = Brushes.Transparent;
        public Brush BackgroundBrush { get; set; } = Brushes.White;
        public Brush BorderBrush { get; set; } = Brushes.Transparent;
    }

    public sealed class ProcessMachineComparisonRankingItem
    {
        public string RankText { get; set; } = string.Empty;
        public string SlotCode { get; set; } = string.Empty;
        public string MachineName { get; set; } = string.Empty;
        public string ConcernRateText { get; set; } = string.Empty;
        public string DeltaText { get; set; } = string.Empty;
        public string PressureCurveText { get; set; } = string.Empty;
        public bool IsBaseline { get; set; }
        public string StatusText { get; set; } = string.Empty;
        public double BarValue { get; set; }
        public Brush AccentBrush { get; set; } = Brushes.Transparent;
    }

    public sealed class ProcessMachineComparisonDailyTrendItem
    {
        public string DateText { get; set; } = string.Empty;
        public string MachineName { get; set; } = string.Empty;
        public bool HasData { get; set; }
        public string ConcernRateText { get; set; } = string.Empty;
        public double ConcernPercentValue { get; set; }
        public string SampleText { get; set; } = string.Empty;
        public Brush AccentBrush { get; set; } = Brushes.Transparent;
    }

    public sealed class ProcessMachineComparisonJumpItem
    {
        public string MachineName { get; set; } = string.Empty;
        public string NormalText { get; set; } = string.Empty;
        public string ConcernText { get; set; } = string.Empty;
        public string MissingText { get; set; } = string.Empty;
        public string ConcernRateText { get; set; } = string.Empty;
        public double ConcernPercentValue { get; set; }
        public Brush AccentBrush { get; set; } = Brushes.Transparent;
    }

    public sealed class ProcessMachineComparisonMetricDifferenceItem
    {
        public string MachineName { get; set; } = string.Empty;
        public string Metric { get; set; } = string.Empty;
        public string Category { get; set; } = string.Empty;
        public string BaselineMedianText { get; set; } = string.Empty;
        public string CompareMedianText { get; set; } = string.Empty;
        public string DeltaText { get; set; } = string.Empty;
        public string RelativeDeltaText { get; set; } = string.Empty;
        public double SeverityValue { get; set; }
        public Brush AccentBrush { get; set; } = Brushes.Transparent;
    }

    public sealed class ProcessMachineComparisonDataQualityItem
    {
        public string MachineName { get; set; } = string.Empty;
        public string Message { get; set; } = string.Empty;
        public string Detail { get; set; } = string.Empty;
        public Brush AccentBrush { get; set; } = Brushes.Transparent;
    }

    public sealed class ProcessDashboardModuleAiInsight : INotifyPropertyChanged
    {
        public ProcessDashboardModuleAiInsight(string moduleName)
        {
            ModuleName = moduleName ?? string.Empty;
            Reset(string.Empty);
        }

        public string ModuleName { get; }

        public bool IsBusy
        {
            get => _isBusy;
            private set
            {
                if (_isBusy == value)
                    return;

                _isBusy = value;
                OnPropertyChanged(nameof(IsBusy));
            }
        }
        private bool _isBusy;

        public string DisplayText
        {
            get => _displayText;
            private set
            {
                if (_displayText == value)
                    return;

                _displayText = value ?? string.Empty;
                OnPropertyChanged(nameof(DisplayText));
            }
        }
        private string _displayText = string.Empty;

        public void Reset(string text)
        {
            IsBusy = false;
            DisplayText = text ?? string.Empty;
        }

        public void Queue()
        {
            IsBusy = false;
            DisplayText = "AI分析排队中";
        }

        public void Start()
        {
            IsBusy = true;
            DisplayText = "AI分析中";
        }

        public void Complete(string text)
        {
            IsBusy = false;
            var displayText = StripRedundantInsightTitle(text);
            DisplayText = string.IsNullOrWhiteSpace(displayText) ? "AI已完成，当前图表未形成额外风险信号。" : displayText;
        }

        private static string StripRedundantInsightTitle(string text)
        {
            var value = (text ?? string.Empty).Trim();
            if (string.IsNullOrWhiteSpace(value))
                return string.Empty;

            for (var i = 0; i < 3; i++)
            {
                var updated = Regex.Replace(
                    value,
                    @"^\s*(?:#{1,6}\s*)?(?:\*\*)?\s*(?:【\s*AI\s*洞察\s*】|AI\s*洞察)(?:\*\*)?\s*[:：]?\s*(?:\r?\n)+",
                    string.Empty,
                    RegexOptions.IgnoreCase);
                updated = updated.Trim();
                if (updated == value)
                    break;

                value = updated;
            }

            return Regex.IsMatch(
                    value,
                    @"^\s*(?:#{1,6}\s*)?(?:\*\*)?\s*(?:【\s*AI\s*洞察\s*】|AI\s*洞察)(?:\*\*)?\s*[:：]?\s*$",
                    RegexOptions.IgnoreCase)
                ? string.Empty
                : value;
        }

        public void Fail(string text)
        {
            IsBusy = false;
            DisplayText = string.IsNullOrWhiteSpace(text) ? "AI分析失败" : text.Trim();
        }

        public void Unavailable(string text)
        {
            IsBusy = false;
            DisplayText = string.IsNullOrWhiteSpace(text) ? "AI待配置" : text.Trim();
        }

        public event PropertyChangedEventHandler PropertyChanged;

        private void OnPropertyChanged(string propertyName)
        {
            PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(propertyName));
        }
    }

    internal sealed class DashboardModuleAiRequest
    {
        public ProcessDashboardModuleAiInsight Target { get; set; }
        public string ModuleName { get; set; } = string.Empty;
        public string ProcessTask { get; set; } = string.Empty;
        public string ProcessDataJson { get; set; } = string.Empty;
        public int OutputMaxLength { get; set; } = 260;
    }

    internal sealed class B2BDetailAiRequest
    {
        public string Key { get; set; } = string.Empty;
        public ReportChartDataPoint DataPoint { get; set; }
        public ProcessAnalysisDetailAiState State { get; set; }
    }
}
