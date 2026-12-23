# 用 Windows 安装向导安装句桥 SentBrige

[回到首页](../README.md) · [阅读与设置](usage.md) · [从源码构建](../CONTRIBUTING.md#构建和测试-windows-安装器)

从 [v1.0.19 发布页](https://github.com/imkionx/SentBrige/releases/tag/v1.0.19) 下载 `SentBrige-Setup-1.0.19.exe`，或解压 `SentBrige-1.0.19.zip` 后打开 `SentBrige/releases/`。GitHub 自动生成的 Source code 压缩包只含仓库文件。向导适用于 Windows 10 或 11，使用系统的 .NET Framework 4.x，无需管理员权限。也可以直接安装[单文件插件](../dist/SentBrige.user.js)。

安装器未签名。请先核对发布地址，在下载目录打开 PowerShell，运行以下命令，并将结果与同一版本 `SHA256SUMS-1.0.19.txt` 中对应文件名的值逐位比较。一致后再双击安装器。

```powershell
Get-FileHash -Algorithm SHA256 .\SentBrige-Setup-1.0.19.exe
```

**从 v1.0.4 或更新版本升级**　在向导中选择“安装或更新”，确认篡改猴显示“句桥 SentBrige”和目标版本。确认更新后点击“验证版本”，再刷新已打开的网页。

**从 v1.0.3 或更早版本升级**　v1.0.4 更改了插件名称和命名空间。若原版仍在运行，建议先备份，再用向导的“导出脚本”保存 `SentBrige.user.js`，将其内容粘贴到原条目的编辑器，替换全部代码并保存。若已经单独安装新版，请检查篡改猴列表，只启用一个版本。

![句桥 SentBrige Windows 安装向导，默认选择 Microsoft Edge](setup.png)

## 选择浏览器

默认选择 Microsoft Edge。可在下拉框中选择 Google Chrome，或选“自定义浏览器”并指定可信的 Chromium 浏览器程序。自定义浏览器需要支持 Chrome 扩展商店及用户脚本。不同浏览器的设置页地址可能不同。多个人资料并存时，请在同一个浏览器、同一份个人资料里完成以下操作。

## 安装和验证

1. **打开商店**　向导打开 [Edge 加载项](https://microsoftedge.microsoft.com/addons/detail/tampermonkey/iikmkjmpaadaobahmlepeloendndfphd) 或 [Chrome 应用商店](https://chromewebstore.google.com/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo) 中的 Tampermonkey。确认添加扩展。若已安装且启用，直接进入第 2 步。扩展版本和更新由浏览器及其商店管理。
2. **允许用户脚本**　点击“打开权限页”后，请让新标签页保持在前台，等待向导自动进入篡改猴详情页。打开“允许用户脚本”和[“允许访问文件网址”](https://www.tampermonkey.net/faq.php?ext=dhdg&q=Q204&version=5.1.0)，根据阅读需要设置网站访问权限。没有该开关时，请核对 [篡改猴的权限说明](https://www.tampermonkey.net/faq.php?q=Q209)。
3. **安装或更新**　向导会从 EXE 取出内置插件，在所选浏览器中打开临时的 `.user.js` 文件。请保持向导开启，等待篡改猴弹出确认页。核对插件名称“句桥 SentBrige”和版本后确认。已有同名插件时选择更新或重新安装。若自行改过插件，请先备份。避免保留多个同时启用的副本。
4. **验证版本**　点击“验证版本”。本机页面会检查该标签页中运行的句桥版本。向导显示绿色“验证通过”后，点击“完成安装”退出。刷新已经打开的阅读页面。验证只检查插件在该页是否运行，翻译模型和第三方接口需在实际网页中试用。

[Edge 的安装流程](https://support.microsoft.com/en-us/microsoft-edge/add-turn-off-or-remove-extensions-in-microsoft-edge-9c0ec68c-2fbc-2f2c-9ff0-bdc76f46b026) 和 [Chrome 的 Windows 安装说明](https://developer.chrome.com/docs/extensions/how-to/distribute/install-extensions) 都有用户确认步骤。向导不会强行覆盖已有扩展、代为授权或直接写入浏览器个人资料。点击“完成安装”可随时退出，提前退出不会完成尚未确认的步骤。

## 遇到问题

| 现象 | 处理方法 |
| --- | --- |
| 找不到浏览器 | 选择“自定义浏览器”，指定已安装的浏览器程序 |
| 未能打开权限页 | 确认当前浏览器配置中已安装篡改猴，松开组合键，重新点击“打开权限页”。也可以点击“复制地址”，粘贴到地址栏并回车。Edge 的目标地址为 `edge://extensions/?id=iikmkjmpaadaobahmlepeloendndfphd` |
| 只出现插件源码或下载文件 | 确认当前浏览器已启用篡改猴。在扩展详情页开启“允许访问文件网址”后重试。也可点击“导出脚本”，再从篡改猴管理面板的“实用工具”中导入文件 |
| 提示未检测到句桥 | 检查当前个人资料、扩展与插件的启用状态。验证页需要篡改猴有权访问当前 `127.0.0.1` 页面。也可在普通阅读页面打开句桥面板，手动核对版本 |
| 提示更新句桥 | 检查是否仍运行旧插件，回到第 3 步，更新后重新验证 |
| 本机页面失效 | 权限引导页和验证页是临时页面，请从向导重新打开。若安装中途关闭向导，请重新点击“安装或更新” |
| 验证成功但中文标题页没有译文 | 点击右下角句桥图标，开启一次“本站中文页双语”。之后刷新仍然生效。若正文也是中文，选择所需目标语言 |

## 更新与卸载

打开权限页时，向导通过 Windows UI 自动化核对前台浏览器程序、临时页标题和地址。匹配后，向导在该标签页的地址栏输入扩展详情地址，跳转后核对加载的文档地址。自动跳转不会占用剪贴板或更改权限。

“安装或更新”直接读取 EXE 内置的同版插件，无需访问 GitHub。每次点击都会在系统临时目录生成一个独立文件，向导正常退出时清理这些文件。篡改猴为当前安装请求生成 `ask.html?aid=…` 确认页，请勿收藏或复用该临时地址。安装过程不在本机开端口。仅权限引导和版本验证会使用带随机路径的本机临时页面（`127.0.0.1`），这些页面不提供插件下载。离线导出使用 EXE 内嵌的同版插件。

以后升级请使用新版向导或在油猴内更新原插件。卸载时从篡改猴管理面板移除句桥即可。向导本身为单文件程序，退出后可以删除。
