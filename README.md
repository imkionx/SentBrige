# 句桥 SentBrige

**简体中文** · [English](README.en.md)　|　[安装插件](https://raw.githubusercontent.com/imkionx/SentBrige/v1.0.19/dist/SentBrige.user.js) · [Windows 安装器](https://github.com/imkionx/SentBrige/releases/download/v1.0.19/SentBrige-Setup-1.0.19.exe) · [全部版本](https://github.com/imkionx/SentBrige/releases)

句桥是一款用于网页双语阅读的 Tampermonkey 插件。读文章、看评论或观看带文字弹幕的视频时，原文在上，译文在下。默认使用 Edge 本机翻译，目标语言为简体中文，可在设置中切换语言和翻译服务。

SentBrige is a Tampermonkey plugin for reading articles, comments and supported live video overlays in two languages. It places each translation below the original and uses on-device translation in Edge by default. [Read the English guide →](README.en.md)

**试着读下面这句。** 英语里的 `turn` 和 `off` 被其他词隔开，中文只用了“关掉”两个字。两边对应的词组有相同颜色的下划线。指向“关掉”，就能看到两条曲线分别连到 `turn` 和 `off`。

![句桥演示。悬停在 off 上时，turn 和 off 同时高亮，两条曲线连向“关掉”](docs/preview.png)

**离线试用**　下载并解压 [完整包](https://github.com/imkionx/SentBrige/releases/download/v1.0.19/SentBrige-1.0.19.zip)，用桌面浏览器打开 `SentBrige/docs/demo.html`。悬停在 `off` 或“关掉”上，再点“追加段落”。[示例页](docs/demo.html)直接运行插件发布文件，使用固定的英中译文和词组数据，无需联网或安装扩展。

## v1.0.14 更新内容

- 搜索框上方用于显示相同输入内容的镜像文字不再重复翻译，输入框内容保持原样。
- 当网页只改变颜色、样式或无障碍标记，文字和布局未变时，保留已有译文，减少闪动。新显示的内容仍会补译。
- 限高导航栏内的双排标签会根据可用高度调整字号，减少译文被裁切的问题。

## v1.0.10 至 v1.0.13 的主要改进

- **实时双排弹幕**　对支持的文字弹幕，句桥会在播放器准备弹幕时优先请求翻译，保持原有轨迹和尺寸。播放器复用同一条弹幕的位置时，旧译文会立即清除。
- **修复刷新后导航消失的问题**　开启翻译刷新页面时，句桥会等待带有服务端渲染标记的区域完成初始化。固定导航保持双排，长译文不再挤开相邻按钮。
- **兼容油猴隔离环境**　即使浏览器没有提供组件注册表，也能继续扫描后面的正文。
- **评论和回复也能双排阅读**　句桥现在能进入多层开放式网页组件，翻译其中的可见文字。新加载的回复和修改过的评论也会更新译文。
- **保留页面交互**　译文直接显示在原文下方，词组仍可双向连线。编辑框和标明禁止翻译的区域继续跳过。详见[更新日志](CHANGELOG.md)。

## 安装与启用

已有篡改猴时，可直接安装句桥插件。Windows 用户也可以用安装向导，跟随浏览器提示确认安装篡改猴和句桥。两种方式任选其一。

### 已有篡改猴

1. 在 [Tampermonkey（篡改猴）](https://www.tampermonkey.net/) 扩展详情中允许用户脚本，并授予要阅读的网站访问权限。
2. 打开 [SentBrige.user.js v1.0.19](https://raw.githubusercontent.com/imkionx/SentBrige/v1.0.19/dist/SentBrige.user.js)，核对名称和版本后确认安装。若只看到文本或下载提示，在篡改猴管理面板新建脚本，用[完整源码](dist/SentBrige.user.js)替换模板，按 `Ctrl+S` 保存。
3. 刷新英文标题的网页，点击右下角紫色图标。可在「翻译设置」中调整目标语言、接口和样式，点击「保存并应用」。

### Windows 安装向导

下载 [SentBrige-Setup-1.0.19.exe](https://github.com/imkionx/SentBrige/releases/download/v1.0.19/SentBrige-Setup-1.0.19.exe)。安装器未签名，可先对照 [SHA-256 校验值](https://github.com/imkionx/SentBrige/releases/download/v1.0.19/SHA256SUMS-1.0.19.txt)核验文件。默认选择 Edge，也可选 Chrome 或指定兼容的 Chromium 浏览器。添加篡改猴后，开启「允许用户脚本」和「允许访问文件网址」。点击「安装或更新」，向导会在所选浏览器中打开 EXE 自带的插件，无需从 GitHub 下载插件或开启本地安装端口。请保持向导开启。在篡改猴中核对名称和版本，确认安装。点击「验证版本」，看到成功提示后点击「完成安装」退出。详见[安装向导与常见问题](docs/installer.md)。

**已安装句桥 SentBrige**　打开上方的插件安装链接，或在向导中选择“安装或更新”。在篡改猴中确认更新并刷新网页，在句桥面板顶部核对版本。若仍显示旧版本，请检查浏览器使用的个人资料和已安装列表。

**从 v1.0.3 或更早版本升级**　插件已更名为「句桥 SentBrige」。建议先备份，再在篡改猴中打开旧版句桥，用[新版源码](dist/SentBrige.user.js)全文替换并保存。新版沿用旧版的站点设置键。如果安装后列表里出现两个版本，请停用旧版，避免重复翻译。

### 第一次阅读

**看双语弹幕**　打开一个带中文弹幕的视频，开启播放器弹幕和句桥的「本站中文页双语」，将目标语言改为「英语」并保存。支持的文字弹幕会显示两行，移动时保持同步。绘制在 Canvas 上或直接嵌入视频画面的文字无法读取。[了解弹幕适用范围](docs/usage.md#实时弹幕)

**翻译开关**　刷新普通 HTTP 或 HTTPS 网页即可使用。非中文标题页默认开启。中文标题页首次默认关闭，点击右下角的紫色图标，开启“本站中文页双语”。**手动开启一次，刷新、重开浏览器和访问本站其他中文标题页都会保持开启，直到手动关闭。** 两类页面的开关分别记忆，不同协议、域名或端口各自保存。升级会保留已有的普通页面开关。

默认使用 [Edge 内置 Translator API](https://learn.microsoft.com/en-us/microsoft-edge/web-ai/translator-api) 在本机翻译成简体中文。首次使用某个语言对时可能需要点击“重试”下载模型。若浏览器、设备、页面或语言对不支持，请手动切换服务。句桥不会自行切换到云端。

## 阅读体验

- **句子排版**　识别标题、正文、列表、表格及链接中的文字，跨行内标签断句。保留原来的链接、强调样式与点击事件。过长的句子会分段处理。
- **词组对齐**　同一句中为各对应组分配颜色，支持一对多、多对一、分离短语和语序变化。悬停时两侧同步高亮，移开或滚动后收起曲线。
- **动态页面**　优先处理视口及附近内容，分批翻译，复用重复句子，监听新段落与文本更新。关闭时取消任务并清理标记。
- **显示样式**　支持 16 种目标语言、三套配色、三种下划线、译文字号、行间距及独立的连线开关。仅更改样式时复用已有译文。

**对齐精度取决于译文与接口。** 有明确词组映射时优先使用。只有译文时，通过分词、词典和上下文估算对应关系，证据不足时会合并成较长的词组。例图使用手工标注的映射，实际自动对齐可能出现错配或整句同色。

## 接口选择

| 服务 | 需要填写 | 词组信息 |
| --- | --- | --- |
| Edge 内置翻译（默认） | 无 | 本机查词辅助估算 |
| 微软 Azure Translator | 密钥，按资源填写区域 | 请求接口对齐数据，缺失时估算 |
| 谷歌 Cloud Translation Basic v2 | API 密钥 | 可选额外查词 |
| 百度通用翻译 | APP ID、密钥 | 可选额外查词 |
| 自定义 API | 完整地址，可选令牌 | 支持返回 `pairs` |
| AI · Chat Completions | 完整地址、模型名称，可选令牌 | 请求模型直接给出译文和词组 |

详见 [接口配置与 JSON 示例](docs/api.md)。外部服务会收到待译文字，可能产生费用。请仅在可信网页上配置受限密钥，避免在含敏感信息的站点启用远程翻译。密钥保存在篡改猴为句桥提供的存储空间中，句桥没有另外加密。

## 适用范围

建议在近期桌面版 Edge 上阅读普通 HTML 网页。默认跳过隐藏内容、编辑区、表单输入、代码块、明确禁止翻译的元素及嵌入框架。支持开放式 Shadow DOM，无法读取图片、画布或封闭式 Shadow DOM 中的文字。固定高度和频繁重绘的页面可能出现截断、错位。详见 [兼容性与排障](docs/usage.md#兼容性与排障)。

## 本地构建

Node.js 22 或更高版本即可构建和运行单元测试，插件无第三方运行时依赖。

```sh
node scripts/build.mjs
node --test tests/*.test.js
node scripts/build.mjs --check
```

普通构建沿用 `package.json` 中的版本。维护者准备下一个版本时运行一次 `node scripts/build.mjs --release`，按十进制递增补丁号。复现当前版本请使用普通构建。详见[发布检查](CONTRIBUTING.md#发布检查)。

| 位置 | 内容 |
| --- | --- |
| [src/](src/) | 插件元数据、语言处理、对齐、接口、队列、页面排版和设置 |
| [dist/](dist/) | 可直接安装的单文件插件 |
| [installer/](installer/) | Windows 安装向导、浏览器选择与本机验证页 |
| [scripts/](scripts/) | 构建工具 |
| [tests/](tests/) | 单元测试、浏览器回归及真实 Edge 模型测试 |
| [docs/](docs/) | 用户指南、接口协议、交互演示与截图 |

[使用指南](docs/usage.md) · [翻译接口](docs/api.md) · [更新日志](CHANGELOG.md) · [贡献指南](CONTRIBUTING.md) · [报告问题](https://github.com/imkionx/SentBrige/issues/new/choose) · [MIT 许可证](LICENSE)
