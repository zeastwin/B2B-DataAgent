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
    public partial class ProcessAnalysisView
    {
        private async Task RunB2BMachineComparisonPreviewAndAiAsync()
        {
            var runVersion = ++_processAnalysisRunVersion;
            IsLoadingProcessData = false;
            IsGeneratingProcessAnalysis = false;
            IsGeneratingSmallAiConclusions = false;

            IReadOnlyList<DateTime> dates;
            IReadOnlyList<ProcessMachineComparisonSlot> slots;
            try
            {
                if (!TryPrepareB2BMachineComparisonRun(out dates, out slots))
                    return;
            }
            catch (Exception ex)
            {
                if (runVersion == _processAnalysisRunVersion)
                {
                    ProcessAnalysisStatusText = "准备多设备对比失败：" + ex.Message;
                    MainWindow.PostProgramInfo("准备多设备对比失败：" + ex.Message, "error");
                }
                return;
            }

            var dataConfig = _currentDataConfig;
            var processName = CurrentProcessName;
            var rangeText = GetEffectiveRangeText();
            ProcessAnalysisPayload payload = null;

            AiConclusionSummary = string.Empty;
            ClearB2BReportDashboard();
            ProcessModelingStageText = "正在读取多设备样本、准备日期并集";
            IsLoadingProcessData = true;
            ProcessAnalysisStatusText = "正在生成 B2B 多设备对比看板...";

            try
            {
                var buildStartedAt = DateTime.UtcNow;
                var payloadTask = Task.Run(() =>
                    _processAnalysisPayloadService.BuildMachineComparisonPayload(
                        dataConfig,
                        dates,
                        slots,
                        processName,
                        rangeText));

                await AdvanceProcessModelingStageAsync(runVersion, 650, "正在按设备对齐 SN 与压力曲线特征");
                await AdvanceProcessModelingStageAsync(runVersion, 760, "正在计算设备间关注率和指标差异");
                payload = await payloadTask;

                if (runVersion != _processAnalysisRunVersion)
                    return;

                ProcessModelingStageText = "正在生成多设备对比看板";
                await EnsureMinimumDashboardBuildDurationAsync(runVersion, buildStartedAt, MinimumDashboardBuildMilliseconds);
                if (runVersion != _processAnalysisRunVersion)
                    return;

                ApplyB2BMachineComparisonDashboard(payload);
                var readableCount = CountReadableComparisonMachines(payload);
                ProcessAnalysisStatusText = readableCount >= 2
                    ? "多设备对比图表已生成：可读设备 " + FormatCount(readableCount) + " 台。"
                    : "无法形成有效多设备对比：当前可读设备 " + FormatCount(readableCount) + " 台，请检查路径或日期范围。";
                MainWindow.PostProgramInfo("B2B 多设备对比图表已生成。", readableCount >= 2 ? "ok" : "warn");
            }
            catch (Exception ex)
            {
                if (runVersion == _processAnalysisRunVersion)
                {
                    ProcessAnalysisStatusText = "生成多设备对比失败：" + ex.Message;
                    MainWindow.PostProgramInfo("B2B 多设备对比生成失败：" + ex.Message, "error");
                }
                return;
            }
            finally
            {
                if (runVersion == _processAnalysisRunVersion)
                    IsLoadingProcessData = false;
            }

            if (payload != null && runVersion == _processAnalysisRunVersion && CountReadableComparisonMachines(payload) >= 2)
                _ = RunB2BMachineComparisonAiInsightAsync(payload, runVersion);
        }

        private bool TryPrepareB2BMachineComparisonRun(
            out IReadOnlyList<DateTime> dates,
            out IReadOnlyList<ProcessMachineComparisonSlot> slots)
        {
            dates = Array.Empty<DateTime>();
            slots = Array.Empty<ProcessMachineComparisonSlot>();

            if (string.IsNullOrWhiteSpace(_currentProcessCode))
            {
                ProcessAnalysisStatusText = "未选择分析任务。";
                return false;
            }

            if (_currentAnalysisMode != ProcessAnalysisMode.MultiMachineComparison)
            {
                ProcessAnalysisStatusText = "当前不是多设备对比任务。";
                return false;
            }

            if (!string.Equals(_currentProcessCode, "B2B", StringComparison.OrdinalIgnoreCase))
            {
                ProcessAnalysisStatusText = "当前工艺暂未接入多设备对比。";
                return false;
            }

            if (!_hasConfirmedAnalysisData)
            {
                ProcessAnalysisStatusText = "请先确认多设备对比路径。";
                return false;
            }

            LoadCurrentProcessDataConfig();
            slots = BuildCurrentMachineComparisonSlots().ToList();
            if (slots.Count < 2)
            {
                ProcessAnalysisStatusText = "请至少配置基准设备和 1 台对比设备。";
                return false;
            }

            dates = GetComparisonQueryDatesForCurrentRange(slots);
            if (dates.Count == 0)
                dates = GetQueryDates();

            return true;
        }

        private IEnumerable<ProcessMachineComparisonSlot> BuildCurrentMachineComparisonSlots()
        {
            if (_currentDataConfig == null)
                yield break;

            if (!string.IsNullOrWhiteSpace(_currentDataConfig.ComparisonBaseMachineRootPath))
            {
                yield return new ProcessMachineComparisonSlot
                {
                    SlotCode = "baseline",
                    DisplayName = "基准设备",
                    RootPath = _currentDataConfig.ComparisonBaseMachineRootPath,
                    IsBaseline = true
                };
            }

            if (!string.IsNullOrWhiteSpace(_currentDataConfig.ComparisonMachineARootPath))
            {
                yield return new ProcessMachineComparisonSlot
                {
                    SlotCode = "compare_a",
                    DisplayName = "对比设备 A",
                    RootPath = _currentDataConfig.ComparisonMachineARootPath
                };
            }

            if (!string.IsNullOrWhiteSpace(_currentDataConfig.ComparisonMachineBRootPath))
            {
                yield return new ProcessMachineComparisonSlot
                {
                    SlotCode = "compare_b",
                    DisplayName = "对比设备 B",
                    RootPath = _currentDataConfig.ComparisonMachineBRootPath
                };
            }
        }

        private IReadOnlyList<DateTime> GetComparisonQueryDatesForCurrentRange(IEnumerable<ProcessMachineComparisonSlot> slots)
        {
            if (_currentRangeMode != ProcessAnalysisRangeMode.FullRange)
                return GetQueryDates();

            var dates = new SortedSet<DateTime>();
            foreach (var slot in slots ?? Enumerable.Empty<ProcessMachineComparisonSlot>())
            {
                foreach (var date in DiscoverFullRangeDates(slot?.RootPath, _currentDataConfig?.DateDirectoryPattern))
                    dates.Add(date.Date);
            }

            return dates.Count > 0 ? dates.Reverse().ToList() : GetQueryDates();
        }

        private void ApplyB2BMachineComparisonDashboard(ProcessAnalysisPayload payload)
        {
            var data = ResolveProcessData(payload);
            if (payload == null || data == null)
            {
                ClearB2BReportDashboard();
                return;
            }

            _lastB2BPayload = payload;
            B2BReportScopeText = (CurrentProcessName ?? "B2B") + " 多设备对比 · " + GetEffectiveRangeText();
            B2BReportGeneratedAtText = "生成时间 " + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture);

            BuildB2BComparisonMachineItems(data["machines"] as JArray);
            BuildB2BComparisonRankingItems(data["comparison_overview"]?["ranking"] as JArray);
            BuildB2BComparisonDailyTrendItems(data["daily_comparison"] as JArray);
            BuildB2BComparisonJumpItems(data["machine_summaries"] as JArray);
            BuildB2BComparisonMetricDifferenceItems(data["metric_differences"] as JArray);
            BuildB2BComparisonDataQualityItems(data["data_quality_notes"] as JArray);

            var topRanking = B2BComparisonRankingItems.FirstOrDefault();
            var readableCount = B2BComparisonMachineItems.Count(x => string.Equals(x.StatusCode, "ready", StringComparison.OrdinalIgnoreCase));
            if (readableCount < 2)
            {
                B2BComparisonHeadlineText = "可读设备不足";
                B2BComparisonSubHeadlineText = "当前只有 " + FormatCount(readableCount) + " 台设备形成对齐样本，请优先检查路径、日期范围和数据完整性。";
            }
            else if (topRanking != null)
            {
                B2BComparisonHeadlineText = topRanking.MachineName + " 关注率最高";
                B2BComparisonSubHeadlineText = "压力曲线关注率 "
                    + topRanking.ConcernRateText
                    + "，相对基准 "
                    + topRanking.DeltaText
                    + "。";
            }
            else
            {
                B2BComparisonHeadlineText = "多设备对比已完成";
                B2BComparisonSubHeadlineText = "当前未形成明显排序差异，可继续查看设备卡片和指标差异。";
            }

            B2BComparisonAiInsight.Complete(BuildB2BMachineComparisonRuleInsightText(data));
            HasB2BMachineComparisonDashboard = true;
            OnPropertyChanged(nameof(CanGenerateProcessAnalysis));
            PostProcessComparisonDashboardData();
        }

        private void BuildB2BComparisonMachineItems(JArray machines)
        {
            B2BComparisonMachineItems.Clear();
            foreach (var item in (machines ?? new JArray()).OfType<JObject>())
            {
                var status = TokenText(item["data_status"]);
                var concernRate = GetDouble(item["concern_curve_rate"]);
                var brush = ResolveComparisonBrush(status, concernRate);
                B2BComparisonMachineItems.Add(new ProcessMachineComparisonMachineItem
                {
                    SlotCode = TokenText(item["slot"]),
                    MachineName = TokenText(item["display_name"]),
                    RoleText = GetBool(item["is_baseline"]) ? "基准" : "对比",
                    RootPathLabel = TokenText(item["root_path_label"]),
                    StatusCode = status,
                    StatusText = TokenText(item["data_status_text"]),
                    UniqueSnText = FormatCount(GetInt(item["aligned_unique_sn"])),
                    ActiveDateText = FormatCount(GetInt(item["active_date_count"])) + " 天",
                    PressureCurveText = FormatCount(GetInt(item["pressure_curve_files"])),
                    ConcernRateText = FormatPercent(concernRate),
                    ConcernPercentValue = Math.Max(0, Math.Min(100, concernRate)),
                    AccentBrush = brush,
                    BackgroundBrush = string.Equals(status, "ready", StringComparison.OrdinalIgnoreCase) ? CreateBrush("#F8FAFC") : CreateBrush("#FFF7ED"),
                    BorderBrush = string.Equals(status, "ready", StringComparison.OrdinalIgnoreCase) ? CreateBrush("#DDE5EE") : CreateBrush("#FDBA74")
                });
            }
        }

        private void BuildB2BComparisonRankingItems(JArray ranking)
        {
            B2BComparisonRankingItems.Clear();
            var index = 1;
            foreach (var item in (ranking ?? new JArray()).OfType<JObject>())
            {
                var rate = GetDouble(item["concern_curve_rate"]);
                var delta = GetDouble(item["concern_rate_delta_to_baseline"]);
                var status = TokenText(item["data_status"]);
                B2BComparisonRankingItems.Add(new ProcessMachineComparisonRankingItem
                {
                    RankText = index.ToString(CultureInfo.InvariantCulture),
                    SlotCode = TokenText(item["slot"]),
                    MachineName = TokenText(item["display_name"]),
                    ConcernRateText = FormatPercent(rate),
                    DeltaText = FormatSignedPercent(delta),
                    PressureCurveText = FormatCount(GetInt(item["pressure_curve_files"])),
                    IsBaseline = GetBool(item["is_baseline"]),
                    StatusText = status,
                    BarValue = Math.Max(0, Math.Min(100, rate)),
                    AccentBrush = ResolveComparisonBrush(status, rate)
                });
                index++;
            }
        }

        private void BuildB2BComparisonDailyTrendItems(JArray dailyComparison)
        {
            B2BComparisonDailyTrendItems.Clear();
            var rows = (dailyComparison ?? new JArray()).OfType<JObject>()
                .OrderByDescending(x => TokenText(x["date"]), StringComparer.OrdinalIgnoreCase)
                .Take(9)
                .OrderBy(x => TokenText(x["date"]), StringComparer.OrdinalIgnoreCase)
                .ToList();

            foreach (var row in rows)
            {
                var dateText = TokenText(row["date"]);
                foreach (var machine in (row["machines"] as JArray ?? new JArray()).OfType<JObject>())
                {
                    var hasData = GetBool(machine["has_data"]);
                    var rate = GetDouble(machine["concern_curve_rate"]);
                    B2BComparisonDailyTrendItems.Add(new ProcessMachineComparisonDailyTrendItem
                    {
                        DateText = dateText,
                        MachineName = TokenText(machine["display_name"]),
                        HasData = hasData,
                        ConcernRateText = hasData ? FormatPercent(rate) : "缺数据",
                        ConcernPercentValue = hasData ? Math.Max(0, Math.Min(100, rate)) : 0,
                        SampleText = hasData
                            ? FormatCount(GetInt(machine["matched_unique_sn"])) + " SN / " + FormatCount(GetInt(machine["pressure_curve_files"])) + " 曲线"
                            : "该日期无样本",
                        AccentBrush = hasData ? ResolveRecentTrendBrush(rate) : CreateBrush("#94A3B8")
                    });
                }
            }
        }

        private void BuildB2BComparisonJumpItems(JArray summaries)
        {
            B2BComparisonJumpItems.Clear();
            foreach (var summary in (summaries ?? new JArray()).OfType<JObject>())
            {
                var jumps = summary["jump_type_counts"] as JObject;
                var normal = GetObjectCount(jumps, "正常跳变");
                var abnormal = GetObjectCount(jumps, "异常跳变");
                var missing = GetObjectCount(jumps, "未出现有效跳变");
                var total = Math.Max(0, normal + abnormal + missing);
                var concern = abnormal + missing;
                B2BComparisonJumpItems.Add(new ProcessMachineComparisonJumpItem
                {
                    MachineName = TokenText(summary["display_name"]),
                    NormalText = FormatCount(normal),
                    ConcernText = FormatCount(concern),
                    MissingText = FormatCount(missing),
                    ConcernRateText = FormatPercent(CalculatePercent(concern, total)),
                    ConcernPercentValue = CalculatePercent(concern, total),
                    AccentBrush = ResolveRecentTrendBrush(CalculatePercent(concern, total))
                });
            }
        }

        private void BuildB2BComparisonMetricDifferenceItems(JArray differences)
        {
            B2BComparisonMetricDifferenceItems.Clear();
            foreach (var item in (differences ?? new JArray()).OfType<JObject>().Take(12))
            {
                var relative = GetDouble(item["relative_delta_percent"]);
                B2BComparisonMetricDifferenceItems.Add(new ProcessMachineComparisonMetricDifferenceItem
                {
                    MachineName = TokenText(item["machine_name"]),
                    Metric = ShortMetricName(TokenText(item["metric"])),
                    Category = TokenText(item["category"]),
                    BaselineMedianText = FormatCompactNumber(GetDouble(item["baseline_median"])),
                    CompareMedianText = FormatCompactNumber(GetDouble(item["compare_median"])),
                    DeltaText = FormatSignedNumber(GetDouble(item["median_delta"])),
                    RelativeDeltaText = FormatSignedPercent(relative),
                    SeverityValue = Math.Min(100, Math.Abs(relative)),
                    AccentBrush = Math.Abs(relative) >= 10 ? CreateBrush("#DC2626") : Math.Abs(relative) >= 5 ? CreateBrush("#F59E0B") : CreateBrush("#10B981")
                });
            }
        }

        private void BuildB2BComparisonDataQualityItems(JArray notes)
        {
            B2BComparisonDataQualityItems.Clear();
            foreach (var item in (notes ?? new JArray()).OfType<JObject>())
            {
                B2BComparisonDataQualityItems.Add(new ProcessMachineComparisonDataQualityItem
                {
                    MachineName = TokenText(item["display_name"]),
                    Message = TokenText(item["message"]),
                    Detail = TokenText(item["detail"]),
                    AccentBrush = CreateBrush("#F59E0B")
                });
            }
        }

        private async Task RunB2BMachineComparisonAiInsightAsync(ProcessAnalysisPayload payload, int runVersion)
        {
            if (payload == null || runVersion != _processAnalysisRunVersion)
                return;

            var cfg = ConfigService.Current;
            if (cfg == null || string.IsNullOrWhiteSpace(cfg.URL) || string.IsNullOrWhiteSpace(cfg.ProcessAnalysisKey))
            {
                UpdateModuleAiInsight(runVersion, B2BComparisonAiInsight, x => x.Complete(
                    BuildB2BMachineComparisonRuleInsightText(ResolveProcessData(payload))
                    + Environment.NewLine
                    + Environment.NewLine
                    + "AI待配置：请先在设置页填写 API URL 与 ProcessAnalysis Key。"));
                return;
            }

            UpdateModuleAiInsight(runVersion, B2BComparisonAiInsight, x => x.Start());
            try
            {
                var processTask = BuildB2BMachineComparisonAiTask();
                var processDataJson = BuildB2BMachineComparisonAiDataJson(payload);
                var trace = _processAnalysisQaLogService.Start(
                    "comparison_insight",
                    "B2B 多设备对比洞察",
                    runVersion,
                    processTask,
                    processDataJson);

                string markdown;
                try
                {
                    markdown = await _processAnalysisWorkflowClient.GenerateInsightTextAsync(
                        processTask,
                        processDataJson);
                }
                catch (Exception ex)
                {
                    trace.Fail(ex);
                    throw;
                }

                if (runVersion != _processAnalysisRunVersion)
                    return;

                var cleaned = NormalizeOverallAiInsightText(markdown);
                trace.Complete(markdown, cleaned);
                UpdateModuleAiInsight(runVersion, B2BComparisonAiInsight, x => x.Complete(cleaned));
            }
            catch (Exception ex)
            {
                var fallback = BuildB2BMachineComparisonRuleInsightText(ResolveProcessData(payload))
                    + Environment.NewLine
                    + Environment.NewLine
                    + "AI分析失败：" + TrimExceptionMessage(ex.Message);
                UpdateModuleAiInsight(runVersion, B2BComparisonAiInsight, x => x.Complete(fallback));
            }
        }

        private static string BuildB2BMachineComparisonAiTask()
        {
            return "你是现场工艺分析专家。请只基于 PROCESS_DATA_JSON 的 B2B 多设备对比事实包输出短洞察，不要写完整报告，不要输出标题，不要新增缺少数据支持的根因。"
                + "优先比较设备间差异、相对基准的压力曲线关注率变化、关键过程指标差异和数据质量缺口。"
                + "缺数据只能作为数据质量问题，不要写成设备异常。"
                + DataBoundaryPromptClause
                + "输出 3-5 条短 bullet，总字数控制在 260 字以内。";
        }

        private string BuildB2BMachineComparisonAiDataJson(ProcessAnalysisPayload payload)
        {
            var data = ResolveProcessData(payload);
            var json = new JObject
            {
                ["schema_version"] = "b2b_machine_comparison_ai_v1",
                ["context"] = new JObject
                {
                    ["scope"] = B2BReportScopeText,
                    ["date_range"] = GetEffectiveRangeText(),
                    ["date_policy"] = "union"
                },
                ["machines"] = CloneToken(data?["machines"]),
                ["comparison_overview"] = CloneToken(data?["comparison_overview"]),
                ["daily_comparison"] = new JArray((data?["daily_comparison"] as JArray ?? new JArray())
                    .OfType<JObject>()
                    .OrderByDescending(x => TokenText(x["date"]), StringComparer.OrdinalIgnoreCase)
                    .Take(9)
                    .OrderBy(x => TokenText(x["date"]), StringComparer.OrdinalIgnoreCase)
                    .Select(x => x.DeepClone())),
                ["metric_differences"] = new JArray((data?["metric_differences"] as JArray ?? new JArray())
                    .OfType<JObject>()
                    .Take(10)
                    .Select(x => x.DeepClone())),
                ["data_quality_notes"] = CloneToken(data?["data_quality_notes"])
            };

            return ToDifyInputJson(json);
        }

        private static JToken CloneToken(JToken token)
        {
            return token == null ? new JArray() : token.DeepClone();
        }

        private string BuildB2BMachineComparisonRuleInsightText(JObject data)
        {
            var lines = new List<string>();
            var top = B2BComparisonRankingItems.FirstOrDefault();
            var readableCount = B2BComparisonMachineItems.Count(x => string.Equals(x.StatusCode, "ready", StringComparison.OrdinalIgnoreCase));
            if (readableCount < 2)
            {
                lines.Add("- 当前可读设备不足 2 台，先检查路径、日期范围和出站/压力曲线文件完整性。");
            }
            else if (top != null)
            {
                lines.Add("- " + top.MachineName + " 当前压力曲线关注率最高，为 " + top.ConcernRateText + "，相对基准 " + top.DeltaText + "。");
            }

            var metric = B2BComparisonMetricDifferenceItems.FirstOrDefault();
            if (metric != null)
            {
                lines.Add("- 共有指标差异优先看 " + metric.MachineName + " 的 " + metric.Metric + "，中位数相对基准 " + metric.RelativeDeltaText + "。");
            }
            else
            {
                lines.Add("- 当前未形成样本充足的共有过程指标差异，指标层面对比需要更多同名字段有效样本。");
            }

            if (B2BComparisonDataQualityItems.Count > 0)
                lines.Add("- 数据质量提示 " + FormatCount(B2BComparisonDataQualityItems.Count) + " 项，缺数据只作为口径提醒，不直接判定设备异常。");

            if (lines.Count == 0)
                lines.Add("- 多设备对比已完成，当前未形成突出差异，可把本轮结果作为后续基线。");

            return string.Join(Environment.NewLine, lines);
        }

        private int CountReadableComparisonMachines(ProcessAnalysisPayload payload)
        {
            var data = ResolveProcessData(payload);
            return (data?["machines"] as JArray ?? new JArray())
                .OfType<JObject>()
                .Count(x => string.Equals(TokenText(x["data_status"]), "ready", StringComparison.OrdinalIgnoreCase));
        }

        private static Brush ResolveComparisonBrush(string statusCode, double concernRate)
        {
            if (!string.Equals(statusCode, "ready", StringComparison.OrdinalIgnoreCase))
                return CreateBrush("#F59E0B");

            if (concernRate >= 20)
                return CreateBrush("#DC2626");

            if (concernRate >= 10)
                return CreateBrush("#F59E0B");

            return CreateBrush("#10B981");
        }

        #region ProcessComparisonDashboard WebView2

        internal async void B2BComparisonDashboardWebView_Loaded(object sender, RoutedEventArgs e)
        {
            var webView = ProcessComparisonDashboardWebView;
            if (webView != null && webView.IsVisible)
                await InitializeProcessComparisonDashboardWebViewAsync();
        }

        internal async void B2BComparisonDashboardWebView_IsVisibleChanged(object sender, DependencyPropertyChangedEventArgs e)
        {
            var webView = ProcessComparisonDashboardWebView;
            if (webView == null || !webView.IsVisible)
                return;

            await InitializeProcessComparisonDashboardWebViewAsync();
            PostProcessComparisonDashboardData();
        }

        private async Task InitializeProcessComparisonDashboardWebViewAsync()
        {
            if (_processComparisonDashboardWebViewReady || _processComparisonDashboardWebViewInitializing)
                return;

            var webView = ProcessComparisonDashboardWebView;
            if (webView == null)
                return;

            var htmlPath = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "Webview2", "html", "process-comparison-dashboard.html");
            if (!File.Exists(htmlPath))
            {
                MainWindow.PostProgramInfo("B2B 多设备对比页面未找到：" + htmlPath, "warn");
                return;
            }

            _processComparisonDashboardWebViewInitializing = true;
            try
            {
                await webView.EnsureCoreWebView2Async(null);
                webView.CoreWebView2.Navigate(htmlPath);
            }
            catch (Exception ex)
            {
                MainWindow.PostProgramInfo("B2B 多设备对比 WebView2 初始化失败：" + ex.Message, "warn");
            }
            finally
            {
                _processComparisonDashboardWebViewInitializing = false;
            }
        }

        internal void B2BComparisonDashboardWebView_NavigationCompleted(
            object sender,
            Microsoft.Web.WebView2.Core.CoreWebView2NavigationCompletedEventArgs e)
        {
            if (!e.IsSuccess)
            {
                _processComparisonDashboardWebViewReady = false;
                MainWindow.PostProgramInfo("B2B 多设备对比 WebView2 页面加载失败。", "warn");
                return;
            }

            _processComparisonDashboardWebViewReady = true;
            FlushPendingProcessComparisonDashboardData();
        }

        internal void B2BComparisonDashboardWebView_WebMessageReceived(
            object sender,
            Microsoft.Web.WebView2.Core.CoreWebView2WebMessageReceivedEventArgs e)
        {
            try
            {
                var message = e.WebMessageAsJson;
                if (string.IsNullOrWhiteSpace(message))
                    return;

                var payload = JsonConvert.DeserializeObject<WebviewDashboardMessage>(message);
                if (payload == null)
                    return;

                if (string.Equals(payload.Action, "openComparisonDashboardDetail", StringComparison.OrdinalIgnoreCase))
                {
                    Dispatcher.BeginInvoke(new Action(() =>
                    {
                        var tag = payload.Tag ?? string.Empty;
                        ShowB2BDashboardDrilldown(BuildB2BComparisonCardDataPoint(tag));
                    }));
                }
                else if (string.Equals(payload.Action, "openComparisonDashboardItemDetail", StringComparison.OrdinalIgnoreCase))
                {
                    Dispatcher.BeginInvoke(new Action(() =>
                    {
                        var tag = payload.Tag ?? string.Empty;
                        var separator = tag.IndexOf('_');
                        if (separator < 0)
                        {
                            MainWindow.PostProgramInfo("对比卡片项标识格式无效。", "warn");
                            return;
                        }

                        var group = tag.Substring(0, separator);
                        int index;
                        if (!int.TryParse(tag.Substring(separator + 1), out index) || index < 0)
                        {
                            MainWindow.PostProgramInfo("对比卡片项索引无效。", "warn");
                            return;
                        }

                        object item = null;
                        switch (group.ToLowerInvariant())
                        {
                            case "machine":
                                if (index < B2BComparisonMachineItems.Count)
                                    item = B2BComparisonMachineItems[index];
                                break;
                            case "ranking":
                                if (index < B2BComparisonRankingItems.Count)
                                    item = B2BComparisonRankingItems[index];
                                break;
                            case "trend":
                                if (index < B2BComparisonDailyTrendItems.Count)
                                    item = B2BComparisonDailyTrendItems[index];
                                break;
                            case "jump":
                                if (index < B2BComparisonJumpItems.Count)
                                    item = B2BComparisonJumpItems[index];
                                break;
                            case "metric":
                                if (index < B2BComparisonMetricDifferenceItems.Count)
                                    item = B2BComparisonMetricDifferenceItems[index];
                                break;
                            case "dataquality":
                                if (index < B2BComparisonDataQualityItems.Count)
                                    item = B2BComparisonDataQualityItems[index];
                                break;
                        }

                        if (item == null)
                        {
                            MainWindow.PostProgramInfo("对比卡片项不存在或已失效。", "warn");
                            return;
                        }

                        ShowB2BDashboardDrilldown(BuildB2BComparisonItemDataPoint(item));
                    }));
                }
            }
            catch (Exception ex)
            {
                Dispatcher.BeginInvoke(new Action(() =>
                {
                    MainWindow.PostProgramInfo("B2B 多设备对比卡片点击处理失败：" + ex.Message, "warn");
                }));
            }
        }

        private void PostProcessComparisonDashboardData()
        {
            if (Dispatcher.CheckAccess())
            {
                DoPostProcessComparisonDashboardData();
            }
            else
            {
                Dispatcher.BeginInvoke(new Action(DoPostProcessComparisonDashboardData));
            }
        }

        private void DoPostProcessComparisonDashboardData()
        {
            var data = BuildProcessComparisonDashboardWebViewData();
            var json = JsonConvert.SerializeObject(data);
            var webView = ProcessComparisonDashboardWebView;
            if (!_processComparisonDashboardWebViewReady || webView == null)
            {
                _pendingProcessComparisonDashboardDataJson = json;
                return;
            }

            try
            {
                webView.ExecuteScriptAsync($"window.updateProcessComparisonDashboard({JsonConvert.SerializeObject(json)})");
            }
            catch (Exception ex)
            {
                MainWindow.PostProgramInfo("B2B 多设备对比数据渲染失败：" + ex.Message, "warn");
            }

            _ = UpdateProcessComparisonDashboardHeightAsync();
        }

        private void FlushPendingProcessComparisonDashboardData()
        {
            if (string.IsNullOrEmpty(_pendingProcessComparisonDashboardDataJson))
                return;

            var json = _pendingProcessComparisonDashboardDataJson;
            _pendingProcessComparisonDashboardDataJson = string.Empty;
            var webView = ProcessComparisonDashboardWebView;
            if (webView == null)
            {
                _pendingProcessComparisonDashboardDataJson = json;
                return;
            }

            try
            {
                webView.ExecuteScriptAsync($"window.updateProcessComparisonDashboard({JsonConvert.SerializeObject(json)})");
            }
            catch (Exception ex)
            {
                MainWindow.PostProgramInfo("B2B 多设备对比数据渲染失败：" + ex.Message, "warn");
            }

            _ = UpdateProcessComparisonDashboardHeightAsync();
        }

        private async Task UpdateProcessComparisonDashboardHeightAsync()
        {
            // WebView2 已在 XAML 中 VerticalAlignment="Stretch"，随父容器自动填充，
            // 不再按内容 scrollHeight 设置固定高度，避免在父容器较高时上下出现留白。
            await Task.CompletedTask;
        }

        private object BuildProcessComparisonDashboardWebViewData()
        {
            return new
            {
                scopeText = B2BReportScopeText,
                generatedAtText = B2BReportGeneratedAtText,
                headlineText = B2BComparisonHeadlineText,
                subHeadlineText = B2BComparisonSubHeadlineText,
                aiInsight = new
                {
                    isBusy = B2BComparisonAiInsight.IsBusy,
                    text = B2BComparisonAiInsight.DisplayText
                },
                machineItems = B2BComparisonMachineItems.Select((m, i) => new
                {
                    index = i,
                    machineName = m.MachineName,
                    roleText = m.RoleText,
                    rootPathLabel = m.RootPathLabel,
                    statusText = m.StatusText,
                    uniqueSnText = m.UniqueSnText,
                    activeDateText = m.ActiveDateText,
                    concernRateText = m.ConcernRateText,
                    concernPercentValue = m.ConcernPercentValue,
                    accentColor = BrushToHex(m.AccentBrush),
                    backgroundColor = BrushToHex(m.BackgroundBrush),
                    borderColor = BrushToHex(m.BorderBrush)
                }).ToList(),
                rankingItems = B2BComparisonRankingItems.Select((r, i) => new
                {
                    index = i,
                    rankText = r.RankText,
                    machineName = r.MachineName,
                    concernRateText = r.ConcernRateText,
                    deltaText = r.DeltaText,
                    barValue = r.BarValue,
                    accentColor = BrushToHex(r.AccentBrush)
                }).ToList(),
                dailyTrendItems = B2BComparisonDailyTrendItems.Select((t, i) => new
                {
                    index = i,
                    dateText = t.DateText,
                    machineName = t.MachineName,
                    hasData = t.HasData,
                    concernRateText = t.ConcernRateText,
                    concernPercentValue = t.ConcernPercentValue,
                    sampleText = t.SampleText,
                    accentColor = BrushToHex(t.AccentBrush)
                }).ToList(),
                jumpItems = B2BComparisonJumpItems.Select((j, i) => new
                {
                    index = i,
                    machineName = j.MachineName,
                    concernRateText = j.ConcernRateText,
                    concernPercentValue = j.ConcernPercentValue,
                    accentColor = BrushToHex(j.AccentBrush)
                }).ToList(),
                metricDifferenceItems = B2BComparisonMetricDifferenceItems.Select((m, i) => new
                {
                    index = i,
                    metric = m.Metric,
                    machineName = m.MachineName,
                    category = m.Category,
                    baselineMedianText = m.BaselineMedianText,
                    compareMedianText = m.CompareMedianText,
                    deltaText = m.DeltaText,
                    relativeDeltaText = m.RelativeDeltaText,
                    accentColor = BrushToHex(m.AccentBrush)
                }).ToList(),
                dataQualityItems = B2BComparisonDataQualityItems.Select((q, i) => new
                {
                    index = i,
                    machineName = q.MachineName,
                    message = q.Message,
                    detail = q.Detail,
                    accentColor = BrushToHex(q.AccentBrush)
                }).ToList()
            };
        }

        #endregion
    }
}
