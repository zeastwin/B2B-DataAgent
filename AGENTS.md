# AGENTS.md — EW-FactoryMind AI 协作入口

## 定位
- 本文件只做项目导航和少量高风险提醒，不放 UI 风格、实现偏好或临时规则。
- 处理任务时以当前代码为准；文档只用于快速理解项目结构和业务边界。

## 基本沟通
- 开发说明、总结和提交说明优先使用简体中文。
- 代码标识符、API 名称、JSON 字段保持英文。

## 高风险提醒
- `D:\AppConfig.json` 与原始 `assistant` 共享；删除、重命名或改变字段语义前先说明影响。
- Dify 平台 draft / 日志可用于排障；写入、发布或覆盖平台 draft 前需要用户明确确认。
- 导出能力、共享配置、机台动作、平台 workflow 属于高影响区域，按本轮需求收敛处理。

## 文档索引
- 总体架构与进程模型：[Docs/整体架构.md](Docs/整体架构.md)
- 核心页面与服务速览：[Docs/核心模块速览.md](Docs/核心模块速览.md)
- 配置字段、默认值与共享兼容：[Docs/配置与共享约定.md](Docs/配置与共享约定.md)
- CSV/Excel 输入解析：[Docs/数据输入与解析约定.md](Docs/数据输入与解析约定.md)
- 工艺分析数据流与 B2B 边界：[Docs/工艺分析数据流.md](Docs/工艺分析数据流.md)
- MCP 工具与数据接口：[Docs/MCP工具与数据接口.md](Docs/MCP工具与数据接口.md)
- WebView2 本地页面验证：[Docs/WebView2本地页面验证.md](Docs/WebView2本地页面验证.md)

## 仓库快照
- `EW-Assistant`：WPF 客户端（.NET Framework 4.8.1），工艺分析为默认启动页，AI 助手从右侧抽屉滑出。
- `McpServer`：.NET 8 `net8.0-windows` 可执行 + 托盘程序，提供 MCP 工具与本地 `/runtime/*` 接口。
- `Tools/AutoWorkflowStabilityTool`：AUTO 流程稳定性回归工具。
- `Shared/`：跨项目链接编译的共享源码。
