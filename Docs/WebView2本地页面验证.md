# WebView2 本地网页验证路径

AI 修改 `EW-Assistant/Webview2` 下的 HTML/CSS/JS 后，应通过本地 HTTP 静态服务打开页面验证，不要只做代码检查，也不要直接用 `file://`。

## 基本流程

1. 在仓库根目录启动静态服务，根目录指向 `EW-Assistant/Webview2`：

```powershell
$port = 8765
$root = (Resolve-Path .\EW-Assistant\Webview2).Path
$existing = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
if (-not $existing) {
  Start-Process -FilePath 'C:\Windows\py.exe' `
    -ArgumentList @('-m','http.server', $port, '--bind','127.0.0.1','--directory', $root) `
    -WindowStyle Hidden | Out-Null
  Start-Sleep -Milliseconds 900
}
Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue |
  Select-Object -First 1 -Property LocalAddress,LocalPort,State,OwningProcess
```

2. 用浏览器访问要验证的页面，例如：

```text
http://127.0.0.1:8765/html/embedded.html
http://127.0.0.1:8765/html/index.html
http://127.0.0.1:8765/html/process-single-dashboard.html
```

3. 通过截图、DOM 状态、console 日志和关键交互确认页面确实渲染正确。涉及 JS 动画时，至少确认元素生成、画面非空、hover/click 等交互没有脚本错误。

4. 验证结束后停止本次静态服务：

```powershell
$conn = Get-NetTCPConnection -LocalPort 8765 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($conn) {
  $pidToStop = $conn.OwningProcess
  $proc = Get-Process -Id $pidToStop -ErrorAction SilentlyContinue
  if ($proc -and ($proc.ProcessName -like 'py*' -or $proc.ProcessName -like 'python*')) {
    Stop-Process -Id $pidToStop -Force
  }
}
```

## B2B 单机 React 页面

B2B 单机分析页源码在 `EW-Assistant/Webview2App/b2b-single`，构建产物输出到 `EW-Assistant/Webview2/react/b2b-single`。修改该 React 页面后，需要同时验证源码构建和 WebView2 实际加载产物。

### 前端构建

在 React 项目目录执行：

```bash
cd /mnt/f/B2B-DataAgent/EW-Assistant/Webview2App/b2b-single
npm run build
```

该命令会执行 `tsc -b && vite build`，并把产物写入：

```text
EW-Assistant/Webview2/react/b2b-single/index.html
EW-Assistant/Webview2/react/b2b-single/assets/index.css
EW-Assistant/Webview2/react/b2b-single/assets/index.js
```

Vite 可能提示 chunk 大于 500 kB；如果构建成功且只是体积 warning，本轮页面改造可以继续。

### 本地调试服务

当前 WSL 环境调用的是 Windows Node/npm。`npm run dev` 或 `nohup npm run dev ...` 在后台可能卡住或无日志；更稳的方式是直接用 Windows `node.exe` 前台启动 Vite：

```bash
cd /mnt/f/B2B-DataAgent/EW-Assistant/Webview2App/b2b-single
"/mnt/c/Program Files/nodejs/node.exe" node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5173
```

如果 `5173` 被占用，Vite 会自动切到下一个端口，例如：

```text
Local: http://127.0.0.1:5174/
```

注意：该服务跑在 Windows Node 进程中，WSL 里的 `curl http://127.0.0.1:5174/` 可能访问不到；以 Vite 输出的地址为准，用 Windows 浏览器打开验证。

验证结束后可停止 Vite：

```bash
pkill -f "node_modules/vite/bin/vite.js" || true
```

### WPF 编译校验

仓库根目录下，优先用 Visual Studio 的 MSBuild 编译 WPF 项目：

```bash
cd /mnt/f/B2B-DataAgent
"/mnt/c/Program Files/Microsoft Visual Studio/18/Community/MSBuild/Current/Bin/MSBuild.exe" \
  EW-Assistant/EW-Assistant.csproj \
  /t:Build \
  /p:RestorePackages=false \
  /p:Configuration=Debug \
  /v:minimal
```

如果本机正在运行 Visual Studio 或 `EW-Assistant.exe`，普通 Debug 输出可能失败在复制阶段：

```text
bin\Debug\EW-Assistant.exe 正由另一进程使用
```

这种情况不代表代码编译失败。用临时输出目录绕过锁定文件：

```bash
"/mnt/c/Program Files/Microsoft Visual Studio/18/Community/MSBuild/Current/Bin/MSBuild.exe" \
  EW-Assistant/EW-Assistant.csproj \
  /t:Build \
  /p:RestorePackages=false \
  /p:Configuration=Debug \
  /p:OutputPath=bin\\CodexCheck\\ \
  /v:minimal
```

看到类似下面输出即表示编译通过：

```text
EW-Assistant -> F:\B2B-DataAgent\EW-Assistant\bin\CodexCheck\EW-Assistant.exe
```

验证后清理临时输出：

```bash
rm -rf EW-Assistant/bin/CodexCheck
```

### 变更自查

构建和编译后，确认没有临时产物或行尾噪声：

```bash
git diff --check -- \
  EW-Assistant/Services/Processes/ProcessAnalysisPayloadService.cs \
  EW-Assistant/Views/Processes/ProcessAnalysis/ProcessAnalysisView.B2BSingleMachine.cs \
  EW-Assistant/Views/Processes/ProcessAnalysis/ProcessAnalysisView.Models.cs \
  EW-Assistant/Webview2App/b2b-single/src/OverallTrendPage.tsx \
  EW-Assistant/Webview2App/b2b-single/src/overall-trend.css

git diff --stat -- \
  EW-Assistant/Webview2App/b2b-single/src/OverallTrendPage.tsx \
  EW-Assistant/Webview2App/b2b-single/src/overall-trend.css \
  EW-Assistant/Webview2/react/b2b-single/assets/index.css \
  EW-Assistant/Webview2/react/b2b-single/assets/index.js
```

如果 C# 文件 diff 突然变成几千行，通常是行尾被改动。先用下面命令确认真实变更规模：

```bash
git diff --ignore-space-at-eol --stat -- <file>
```
