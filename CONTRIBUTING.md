# 参与句桥 SentBrige 开发

[中文首页](README.md) · [English overview](README.en.md) · [Issues](https://github.com/imkionx/SentBrige/issues)

## Contributing in English

Bug reports and pull requests are welcome in English or Chinese. Include a small example with fictional text, the browser and Tampermonkey versions, the language pair and the provider. Remove credentials, private URLs and personal information from logs and screenshots.

Fork the project, create a branch from `main` and edit [src/](src/). Follow the [build and test instructions](README.en.md#build-and-contribute) and include the generated file with script changes. A documentation-only change keeps the existing script version. Add a regression test for a bug fix. Describe what changed and how you checked it in your pull request. Contributions use the [MIT license](LICENSE).

## 反馈与提交

感谢参与。反馈网页问题时，请给出浏览器与油猴版本、站点布局、原文和目标语言、翻译服务以及最小可复现片段。请用虚构文本替换私人数据，隐藏所有访问令牌。

请先 Fork 仓库，从 `main` 创建分支，每次提交集中解决一个问题。修复缺陷时请添加回归用例，在拉取请求中描述行为变化与验证方法。

## 环境与构建

在项目根目录使用 Node.js 22 或更高版本。构建和单元测试只用内置模块。

```sh
node scripts/build.mjs
node --check dist/SentBrige.user.js
node --test tests/*.test.js
node scripts/build.mjs --check
```

从 [src/](src/) 修改源代码。构建器按照 [scripts/build.mjs](scripts/build.mjs) 中的依赖顺序合并模块并生成 [dist/SentBrige.user.js](dist/SentBrige.user.js)。保留单行相对路径的具名导入，导出使用具名的 `const`、`function` 或 `class`。新增模块需要更新合并顺序。提交时一并包含生成文件，CI 会核对它与源码的一致性。

普通构建沿用 `package.json` 中的版本。用 `--stdout` 在内存中预览，用 `--check` 检查生成文件是否与源码一致。这两种选项都不能与 `--release` 合用。文档修改、重复构建和复现已有版本都沿用当前版本号。

- [text.js](src/text.js) 与 [align.js](src/align.js) 处理断句、原始位置映射和双向词组分配。新增测试时注意 UTF-16 边界、重复词和语序变化。
- [providers.js](src/providers.js) 与 [baidu.js](src/baidu.js) 适配翻译服务。[queue.js](src/queue.js) 负责合批、并发、取消和会话内缓存。
- [reader.js](src/reader.js) 观察页面与恢复 DOM。[markers.js](src/markers.js) 用 Range、CSS 高亮和 SVG 处理标注及悬停。
- [main.js](src/main.js) 与 [panel.js](src/panel.js) 管理设置和脚本生命周期。权限及名称在 [header.txt](src/header.txt) 中。

## 浏览器验证

可选测试需要 Playwright。安装开发工具时无需修改发布依赖。

```sh
npm install --no-save --package-lock=false playwright
node tests/defaults.cjs
node tests/browser.cjs
node tests/demo.cjs
```

Windows 默认使用已安装的 Edge。其他平台默认使用 Playwright Chromium，需要先运行 `npx playwright install chromium`。可用 `BROWSER_CHANNEL` 环境变量指定已安装的浏览器通道，例如 `msedge`。

- [defaults.cjs](tests/defaults.cjs) 使用隔离的浏览器配置，以本地存储模拟油猴设置，检查中文标题、开关持久化、站点隔离、单页跳转、刷新、新标签及浏览器重启。
- [browser.cjs](tests/browser.cjs) 使用本地测试页面和模拟请求，检查限行标题、窄导航、浮动菜单、固定高度容器、懒加载、悬停、语言切换、样式复用、旧响应丢弃、错误重试与还原。修改排版时还要确认滚动或调整窗口大小后，吸顶栏与底部工具栏的双排标签仍在按钮内，正文可点击，网站原有的展开和收起操作正常。
- [demo.cjs](tests/demo.cjs) 直接打开离线示例，检查高亮、增删段落及窄屏布局。运行 `node tests/demo.cjs --preview` 重新生成 README 截图。
- [edge.cjs](tests/edge.cjs) 在支持内置翻译的 Edge 中运行 `node tests/edge.cjs`。它在本机打开临时测试页，在隔离环境加载发布脚本，调用真实英译简中模型。第一次可能联网下载模型到 `.work/edge-test`，请预留磁盘空间。加上 `--preview` 可更新使用指南中的设置面板截图。该测试不在 CI 自动运行。

- [github.cjs](tests/github.cjs) 用本机 Edge 回放另存为完整网页的 GitHub 首页。运行 `node tests/github.cjs "页面路径.html"`，相邻目录需有同名的 `_files` 文件夹。也可将页面和资源放在 `tests/` 下，直接运行 `node tests/github.cjs`。测试阻止网页脚本和外部资源，在内存中清除旧译文，检查标题、淡入内容、悬停与还原，并将截图保存在 `releases/`。此用例依赖特定页面结构，快照和截图不随项目分发。

自动化浏览器测试替代了油猴提供的存储、菜单和网络函数。正式发布前，建议在安装了 Tampermonkey 的独立浏览器配置中手动核对脚本安装、菜单、跨域提示、配置持久化和目标云端账户。付费接口测试需遵守各自服务条款。

## 构建和测试 Windows 安装器

在 Windows 的 PowerShell 中运行以下命令。构建脚本使用系统 .NET Framework 的 C# 编译器和 Windows Forms，第二条命令还需要 Playwright 和 Edge。

```powershell
./scripts/build-installer.ps1 -Test
node tests/installer.cjs
```

[构建脚本](scripts/build-installer.ps1) 先核对发布脚本，再将脚本、图标和验证页嵌入 `releases/SentBrige-Setup-<版本>.exe` 并打印 SHA-256。版本取自 `package.json`，构建安装器不会改写发布脚本。测试版服务和截图留在 `.work/setup/`。

[窗口与服务测试](tests/InstallerTests.cs) 加载实际 EXE 检查嵌入脚本、浏览器下拉框、测试程序收到的本地文件地址、重复点击时的文件内容和退出清理、状态重置、完成退出以及本地服务。更改布局后请核对 `preview.png`、`custom.png` 和 `verified.png`，按需更新 [向导截图](docs/setup.png)。[浏览器验证测试](tests/installer.cjs) 在测试进程中启动同一份本机服务，分别模拟脚本缺失、旧版本和当前脚本，检查版本回执。以上用例不安装商店扩展，也不修改日用浏览器权限。

手动验收“打开权限页”时，请使用已安装篡改猴的 Edge 测试配置。分别在 Edge 没有打开窗口和已打开空白标签页时运行发布版 EXE，点击“打开权限页”并保持新标签页在前台。两次都应自动进入 `edge://extensions/?id=iikmkjmpaadaobahmlepeloendndfphd`，显示“篡改猴”和“允许用户脚本”。核对向导成功提示，关闭详情页后确认原有标签页仍在。无需更改权限。

## 发布检查

1. 准备新版本时运行一次 `node scripts/build.mjs --release`。每次运行都会递增十进制补丁号，例如 `1.0.9 → 1.0.10`。若本地已经生成目标版本，直接运行 `node scripts/build.mjs --check`，核对 `package.json`、脚本的 `@version` 和设置面板中的版本。
2. 更新[更新日志](CHANGELOG.md)、中英文首页和两份安装与使用指南中的版本及链接，再运行构建与测试。目视检查演示页及一个真实阅读页面，确认没有提交密钥、浏览器配置或测试残留。
3. 提交源码、测试、文档与 `dist/SentBrige.user.js`，确认 CI 通过，在同一提交创建 `v<版本>` 标签。用该提交的文件构建安装器，运行 `./scripts/build-installer.ps1 -Test` 验证内嵌脚本。
4. 先核对标签下的 GitHub Raw 链接，确认文件与本地构建一致，并在 Edge 中用向导实测篡改猴确认页，检查文件来源为本地临时文件、版本与向导一致。再在 GitHub Release 中附上单文件脚本、Windows 安装器、含安装器与演示页的完整 ZIP 以及这三个文件的 SHA-256 校验值。发布后从公开链接重新下载并核对。

提交的修改沿用项目的 [MIT 许可证](LICENSE)。
