# MCP 工具与数据接口

McpServer 通过 MCP HTTP/SSE 协议暴露工具集，供 Dify Workflow / LLM 调用。工具分为产能查询、报警解析、融合分析、IO 控制、机台命令、Windows UI 自动化六大类。

---

## 工具分类

### 1. 通用/机台命令

- **文件**：`MCPTools.cs`
- **工具类**：`Tool`
- **主要工具**：
  - `GetCurrentTime`：获取当前时间
  - `OpenThisPC`：打开此电脑
  - `ClearMachineAlarms`：清除机台报警
  - `ResetMachine`：机台复位
  - `StartMachine`：启动机台
  - `PauseMachine`：暂停机台
  - `VisionCalibrateMachine`：视觉标定
  - `QuickInspectionMachine`：快速检测

机台命令最终通过 `Tool.SendCommand()` 向 `MachineCommandBaseUrl` 发送 JSON POST。

### 2. 产能查询

- **文件**：`csv_production_tools.cs`
- **工具类**：`ProdCsvTools`
- **主要工具**：
  - `GetProductionSummary`
  - `GetWeeklyProductionSummary`
  - `GetHourlyStats`
  - `QuickQueryWindow`
  - `GetSummaryLastHours`
  - `GetProductionRangeSummary`

### 3. 报警解析

- **文件**：`AlarmTools.cs`（后半段）
- **工具类**：`AlarmCsvTools`
- **主要工具**：
  - `GetAlarmRangeWindowSummary`
  - `QueryAlarms`

### 4. 产能-报警融合分析

- **文件**：`AlarmTools.cs`（中段）
- **工具类**：`ProdAlarmTools`
- **主要工具**：
  - `GetHourlyProdWithAlarms`：逐小时产能报警联表
  - `GetAlarmImpactSummary`：报警影响摘要
  - `GetTopAlarmsDuringLowYield`：低良率时段 Top 报警
  - `AnalyzeProdAndAlarmsNL`：自然语言融合分析

### 5. IO 控制/查询

- **文件**：`IO/IoMcpTools.cs`
- **工具类**：`IoMcpTools`
- **主要工具**：
  - `IoCommand`：IO 命令下发
  - `IoQueryStatus`：IO 状态查询

### 6. Windows UI 自动化

- **文件**：`Windows/WindowsUiTools.cs`
- **工具类**：`WindowsUiTools`
- **主要工具**：
  - `UiSnapshot`：截图
  - `UiActByRef` / `UiActByHwnd` / `UiActBySelector`：按引用/句柄/选择器执行动作
  - `UiWaitWindow`：等待窗口
  - `UiMonitorStatus`：监控状态
  - `UiCommand`：通用命令

---

## 本地 UI 运行时接口（`/runtime/*`）

除 MCP 工具外，McpServer 还在同进程内暴露本地 HTTP 接口，供 Assistant 内部页面直接调用。

| 端点 | 对应服务方法 | 说明 |
|---|---|---|
| `POST /runtime/observe` | `UiRuntimeService.ObserveAsync` | 截图、结构化快照、OCR 融合 |
| `POST /runtime/capture` | `UiRuntimeService.CaptureAsync` | 直接返回 `image/png` 截图 |
| `POST /runtime/execute` | `UiRuntimeService.ExecuteAsync` | 执行动作 |
| `POST /runtime/verify` | `UiRuntimeService.VerifyAsync` | 本地验收 |
| `POST /runtime/command` | `UiRuntimeService.CommandAsync` | 通用本地命令 |

`/runtime/observe` 支持 `detailLevel`：

- `decision_light`（默认）：返回压缩后的 `decisionContext/foregroundWindow/candidateBriefs/candidates`，用于 Dify 决策。
- `full`：保留更完整的 `topWindows/windowTitles/candidates/imageBase64/annotatedImageBase64`，用于排障或高歧义场景。

---

## IO 命令地址映射

IO 映射 Excel 由 `IoMapRepository.LoadFromXlsx` 读取：

| 组 | Close | Open | CheckBase |
|---|---|---|---|
| 组 1 | `30000` | `30001` | `30100` |
| 组 2 | `30003` | `30002` | `30140` |

- `CheckIndex` 范围 `1..16`，按 LSB 编号。
- 超过 16 个点后 `CheckAddress` 递增 1。

---

## 日志

| 日志 | 路径 |
|---|---|
| MCP 工具调用总日志 | `D:\Data\AiLog\McpTools\yyyy-MM-dd.txt` |
| IO 细粒度日志 | `D:\Data\AiLog\McpTools\io-command-yyyy-MM-dd.log` |
