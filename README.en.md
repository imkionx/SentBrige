# SentBrige 句桥

[简体中文](README.md) · **English**　|　[Install plugin](https://raw.githubusercontent.com/imkionx/SentBrige/v1.0.19/dist/SentBrige.user.js) · [Windows installer](https://github.com/imkionx/SentBrige/releases/download/v1.0.19/SentBrige-Setup-1.0.19.exe) · [Releases](https://github.com/imkionx/SentBrige/releases)

SentBrige is a Tampermonkey plugin for reading articles, comments and supported live video overlays in two languages. Each translation appears below the original. By default, Edge translates on your device into Simplified Chinese. You can choose from 16 target languages and switch providers in the settings.

**Try reading the example below.** Matching underlines show which phrases go together. Hover over **关掉** to highlight both **turn** and **off**, even though other words come between them. You can also start from the English side.

![Two curves connect the separate words “turn” and “off” to the Chinese phrase “关掉”.](docs/preview.png)

**Try it offline.** Extract the [full package](https://github.com/imkionx/SentBrige/releases/download/v1.0.19/SentBrige-1.0.19.zip) and open `SentBrige/docs/demo.html` in a desktop browser. Hover over `off`, then click **追加段落** to add a paragraph. The [demo](docs/demo.html) runs the released plugin with fixed translations and hand-aligned examples. It needs no extension, network access or API key.

## What's new in v1.0.14

- Search fields keep their original text. SentBrige skips overlapping copies that some sites use to display the same input.
- Translations stay in place when a page changes colors, styles or accessibility attributes without changing the text or layout. Newly visible text still gets translated.
- Two-line labels in height-limited navigation bars use the available space to reduce clipping.

## Highlights from v1.0.10 through v1.0.13

- **Read live video comments in two lines.** SentBrige prioritizes translations as the player prepares supported text overlays. The original and translation move together within the player's existing layout. Late translations are discarded when the player reuses an element.
- **Keep navigation working on reload.** With translation enabled, SentBrige waits for the page to initialize marked server-rendered sections. Two-line labels in fixed navigation bars keep their original width so long translations leave room for nearby controls.
- **Support isolated browser contexts.** Scanning continues past unknown elements even when the custom element registry is unavailable.
- **Read comments and replies in two languages.** SentBrige now scans nested open shadow roots and updates translations as replies load or comments change.
- **Keep both lines visible.** Translations appear below the original text, with phrase links in both directions. Editable fields and sections marked against translation stay untouched. See the [changelog](CHANGELOG.md).

## Install

Choose one installation method. If you already have Tampermonkey, install the plugin directly. The Windows wizard walks you through the browser prompts and installs the same plugin.

### With Tampermonkey

1. Install [Tampermonkey](https://www.tampermonkey.net/) in your desktop browser. In the extension details, enable **Allow user scripts** and grant access to the sites you want to read.
2. Open [SentBrige.user.js v1.0.19](https://raw.githubusercontent.com/imkionx/SentBrige/v1.0.19/dist/SentBrige.user.js). Check the name **句桥 SentBrige** and version in the Tampermonkey prompt, then confirm. If the browser displays or downloads the file, create a new script in the Tampermonkey dashboard, replace the template with the [full source code](dist/SentBrige.user.js) and save.
3. Reload an English article on an HTTPS site. Open the purple button at the bottom right. The settings panel is in Chinese. Use the table below to change languages and try the hover links.

### Windows 10 or 11

Download [SentBrige-Setup-1.0.19.exe](https://github.com/imkionx/SentBrige/releases/download/v1.0.19/SentBrige-Setup-1.0.19.exe). The wizard is unsigned. Before running it, compare the SHA-256 value from PowerShell with the matching line in [SHA256SUMS-1.0.19.txt](https://github.com/imkionx/SentBrige/releases/download/v1.0.19/SHA256SUMS-1.0.19.txt).

```powershell
Get-FileHash -Algorithm SHA256 .\SentBrige-Setup-1.0.19.exe
```

1. Launch the [wizard](docs/setup.png). Choose Edge (default), Chrome or a compatible Chromium browser. Use the same browser profile throughout.
2. Click **打开商店** to add Tampermonkey if needed. Click **打开权限页**, keep the new tab in front and enable **Allow user scripts** and **Allow access to file URLs** for Tampermonkey.
3. Click **安装或更新** to open the plugin bundled in the EXE. This step needs no GitHub connection or local server. Confirm the installation in Tampermonkey. If the browser shows source code, check file access or use **导出脚本** and import the file in the Tampermonkey dashboard. Keep the wizard open until you click **验证版本** and see **验证通过**. Click **完成安装** to exit. This verifies the running plugin version. Test translation on a regular web page.

**Already using SentBrige?** Open the plugin link above or choose **安装或更新** in the wizard. Confirm the update in Tampermonkey, reload the page and check the version at the top of the SentBrige panel.

**Upgrading from v1.0.3 or earlier?** The plugin name and namespace changed. Back up your existing copy, then replace its contents with the [new code](dist/SentBrige.user.js) in the same editor to retain its settings. If two entries appear, disable the old copy.

## First reading

| [Panel](docs/panel.png) label | What it does |
| --- | --- |
| 本站双语 | Enable or disable translation for pages with non-Chinese titles. On by default. |
| 本站中文页双语 | Enable translation for Chinese-titled pages. Off initially. Once enabled it stays on through reloads and restarts. |
| 原文语言 / 目标语言 | Choose the source and target. Source detection is automatic by default. The default target is Simplified Chinese (简体中文). Select 英语 for English. |
| 保存并应用 / 重试 | Save and apply settings, or retry with the saved settings. The first translation may need a click to download a language model. |

Each origin (scheme, host and port) remembers the two switches separately. They share language, provider and style settings on that origin. There are 16 target languages. Availability depends on the provider and language pair.

**To read Chinese video comments in English**, turn on live comments in the player. On a page with a Chinese title, enable **本站中文页双语**, set **目标语言** to **英语** and click **保存并应用**. Supported text overlays move with their translations. Long translations may be shortened. Text drawn on a canvas or embedded in the video image cannot be read.

- **Reading.** The plugin prioritizes nearby text, watches for newly loaded paragraphs and preserves inline links where possible. Adjust translation size, spacing, underlines, colors and hover curves.
- **Alignment.** One phrase can correspond to several spans in a different order. When a provider returns only text, SentBrige estimates the mapping. Some words may be grouped together or matched incorrectly.
- **Limits.** The plugin runs on ordinary HTTP and HTTPS pages. It skips frames, editable fields, code blocks and content marked against translation. Images, canvas and closed shadow roots are outside its scope. Fixed-height containers can clip translations.

## Providers and privacy

Edge's built-in Translator runs on the device by default. If a model is unavailable, check the language pair or select another provider yourself. SentBrige never switches to a cloud service automatically.

Optional providers include Azure Translator, Google Cloud Translation Basic v2, Baidu, a custom JSON endpoint and a Chat Completions endpoint. See the [request and response examples](docs/api.md). Custom endpoints require broad network permission (`@connect *`). Use only endpoints you trust.

**Remote providers receive page text and may charge for each request.** Avoid remote translation on sensitive sites. Configure restricted credentials only on trusted pages. Keys are stored in Tampermonkey's local storage for SentBrige without additional encryption by SentBrige.

## Build and contribute

Use Node.js 22 or newer. Building and running the unit tests requires no third-party packages.

```sh
git clone https://github.com/imkionx/SentBrige.git
cd SentBrige
node scripts/build.mjs --check
node --check dist/SentBrige.user.js
node --test tests/*.test.js
```

Edit [src/](src/) and run `node scripts/build.mjs` to rebuild the plugin at the version in `package.json`. To prepare the next release, maintainers run `node scripts/build.mjs --release` once. Each invocation increments the decimal patch number, for example from `1.0.13` to `1.0.14`. Use `./scripts/build-installer.ps1 -Test` in PowerShell to build and test the Windows wizard.

[Contribute](CONTRIBUTING.md) · [Report a bug](https://github.com/imkionx/SentBrige/issues/new/choose) · [Changelog (中文)](CHANGELOG.md) · [MIT license](LICENSE)
