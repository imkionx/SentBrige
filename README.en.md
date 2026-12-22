# SentBrige 句桥

[简体中文](README.md) · **English**　|　[Install userscript](https://raw.githubusercontent.com/imkionx/SentBrige/v1.0.9/dist/SentBrige.user.js) · [Windows installer](https://github.com/imkionx/SentBrige/releases/download/v1.0.9/SentBrige-Setup-1.0.9.exe) · [Releases](https://github.com/imkionx/SentBrige/releases)

SentBrige is a Tampermonkey userscript that places a translation below each sentence on a web page. Hover over a phrase in either language to trace its meaning in the other. In the example below, hovering over **关掉** highlights both **turn** and **off**, even though other words come between them.

![Two curves connect the separate words “turn” and “off” to the Chinese phrase “关掉”.](docs/preview.png)

**Try it offline.** Extract the [full package](https://github.com/imkionx/SentBrige/releases/download/v1.0.9/SentBrige-1.0.9.zip) and open `SentBrige/docs/demo.html` in a desktop browser. Hover over `off`, then click **追加段落** to add a paragraph. The [demo](docs/demo.html) runs the released script with fixed translations and hand-aligned examples. It needs no extension, network access or API key.

## What's new in v1.0.9

- **Read the full title.** SentBrige can expand translated YouTube titles and other line-clamped summaries. Untranslated titles keep their original line limits.
- **Reach the last menu item.** Narrow navigation grids can wrap into more rows. Long floating menus scroll within the viewport, and narrow floating buttons can shift away from the right edge.
- **Recover from a local translation error.** When Edge reports `UnknownError`, SentBrige opens a new session and retries the failed text once. Turning translation off cancels pending work.

## Install

### With Tampermonkey

1. Install [Tampermonkey](https://www.tampermonkey.net/) in your desktop browser. In the extension details, enable **Allow user scripts** and grant access to the sites you want to read.
2. Open [SentBrige.user.js v1.0.9](https://raw.githubusercontent.com/imkionx/SentBrige/v1.0.9/dist/SentBrige.user.js). Check the name **句桥 SentBrige** and version in the Tampermonkey prompt, then confirm. If the browser displays or downloads the file, create a new script in the Tampermonkey dashboard, replace the template with the [complete script](dist/SentBrige.user.js) and save.
3. Reload an English article on an HTTPS site. Open the purple button at the bottom right. The settings panel is in Chinese. Use the table below to change languages and try the hover links.

### Windows 10 or 11

Download [SentBrige-Setup-1.0.9.exe](https://github.com/imkionx/SentBrige/releases/download/v1.0.9/SentBrige-Setup-1.0.9.exe). The wizard is unsigned. Before running it, compare the SHA-256 value from PowerShell with the matching line in [SHA256SUMS-1.0.9.txt](https://github.com/imkionx/SentBrige/releases/download/v1.0.9/SHA256SUMS-1.0.9.txt).

```powershell
Get-FileHash -Algorithm SHA256 .\SentBrige-Setup-1.0.9.exe
```

1. Launch the [wizard](docs/setup.png). Choose Edge (default), Chrome or a compatible Chromium browser. Use the same browser profile throughout.
2. Click **打开商店** to add Tampermonkey if needed. Click **打开权限页**, keep the new tab in front and enable **Allow user scripts** in the browser.
3. Click **安装或更新** and confirm the script in Tampermonkey. Keep the wizard open until you click **验证版本** and see **验证通过**. Click **完成安装** to exit. This verifies the running script version. Test translation on a regular web page.

**Already using SentBrige?** Open the userscript link above or choose **安装或更新** in the wizard. Confirm the update in Tampermonkey, reload the page and check the version at the top of the SentBrige panel.

**Upgrading from v1.0.3 or earlier?** The script name and namespace changed. Back up your existing script, then replace its contents with the [new code](dist/SentBrige.user.js) in the same editor to retain its settings. If two entries appear, disable the old copy.

## First reading

| [Panel](docs/panel.png) label | What it does |
| --- | --- |
| 本站双语 | Enable or disable translation for pages with non-Chinese titles. On by default. |
| 本站中文页双语 | Enable translation for Chinese-titled pages. Off initially. Once enabled it stays on through reloads and restarts. |
| 原文语言 / 目标语言 | Choose the source and target. Source detection is automatic by default. The default target is Simplified Chinese (简体中文). Select 英语 for English. |
| 保存并应用 / 重试 | Save and apply settings, or retry with the saved settings. The first translation may need a click to download a language model. |

Each origin (scheme, host and port) remembers the two switches separately. They share language, provider and style settings on that origin. There are 16 target languages. Availability depends on the provider and language pair.

- **Reading.** The script prioritizes nearby text, watches for newly loaded paragraphs and preserves inline links where possible. Adjust translation size, spacing, underlines, colors and hover curves.
- **Alignment.** One phrase can correspond to several spans in a different order. When a provider returns only text, SentBrige estimates the mapping. Some words may be grouped together or matched incorrectly.
- **Limits.** The script runs on ordinary HTTP and HTTPS pages. It skips frames, editable fields, code blocks and content marked against translation. Images, canvas and shadow roots are outside its scope. Fixed-height containers can clip translations.

## Providers and privacy

Edge's built-in Translator runs on the device by default. If a model is unavailable, check the language pair or select another provider yourself. SentBrige never switches to a cloud service automatically.

Optional providers include Azure Translator, Google Cloud Translation Basic v2, Baidu, a custom JSON endpoint and a Chat Completions endpoint. See the [request and response examples](docs/api.md). Custom endpoints require broad network permission (`@connect *`). Use only endpoints you trust.

**Remote providers receive page text and may charge for each request.** Avoid remote translation on sensitive sites. Configure restricted credentials only on trusted pages. Keys are stored in Tampermonkey's script storage without additional encryption by SentBrige.

## Build and contribute

Use Node.js 22 or newer. Building and running the unit tests requires no third-party packages.

```sh
git clone https://github.com/imkionx/SentBrige.git
cd SentBrige
node scripts/build.mjs --check
node --check dist/SentBrige.user.js
node --test tests/*.test.js
```

Edit [src/](src/) and run `node scripts/build.mjs` to regenerate the script at the version in `package.json`. To prepare the next release, maintainers run `node scripts/build.mjs --release` once. Each invocation increments the decimal patch number, for example from `1.0.9` to `1.0.10`. Use `./scripts/build-installer.ps1 -Test` in PowerShell to build and test the Windows wizard.

[Contribute](CONTRIBUTING.md) · [Report a bug](https://github.com/imkionx/SentBrige/issues/new/choose) · [Changelog (中文)](CHANGELOG.md) · [MIT license](LICENSE)
