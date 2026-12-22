# 翻译接口与词语对齐

[回到首页](../README.md) · [使用指南](usage.md)

在“翻译设置”里选择服务，输入该服务的配置并保存。所有网络接口都通过油猴的 `GM_xmlhttpRequest` 发送 POST 请求。脚本以匿名模式请求，不主动附带网页 Cookie，要求接口直接返回 JSON，拒绝重定向。单次网络请求超时为 45 秒。

## 内置服务

| 面板选项 | 配置与行为 | 参考资料 |
| --- | --- | --- |
| Edge 内置翻译 | 无需密钥。按语言对创建 `Translator` 会话并复用。首次可能下载模型。使用词组标注时会用同一模型在本机补查单词 | [Microsoft Edge Translator API](https://learn.microsoft.com/en-us/microsoft-edge/web-ai/translator-api) |
| 微软 Azure Translator | 输入 Translator 密钥，资源要求时填区域。使用公共主机 `api.cognitive.microsofttranslator.com` 的 v3 接口，传入 `includeAlignment=true` | [文本翻译](https://learn.microsoft.com/zh-cn/azure/ai-services/translator/text-translation/reference/v3/translate) · [对齐数据与限制](https://learn.microsoft.com/en-us/azure/ai-services/translator/word-alignment) |
| 谷歌 Cloud Translation | 启用 Basic v2 服务并填写 API 密钥。脚本调用 `translation.googleapis.com/language/translate/v2`，以纯文本批量翻译 | [Google Cloud Translation v2](https://docs.cloud.google.com/translate/docs/reference/rest/v2/translate) |
| 百度通用翻译 | 填写通用文本翻译的 APP ID 和密钥。脚本按服务约定在本机生成签名，向 `fanyi-api.baidu.com/api/trans/vip/translate` 提交表单。批内句子用换行分隔 | [百度翻译开放平台](https://fanyi-api.baidu.com/product/11) · [开发文档](https://fanyi-api.baidu.com/doc/21) |

Azure 返回 `alignment.proj` 时，脚本把两端都包含的范围转换为内部的左闭右开区间。有些语言对或句子会缺少对齐数据，这时使用本地估算。

谷歌和百度的“额外查词辅助对齐”默认关闭。打开后，每个翻译批次最多选取 40 个不重复词项追加查词请求，可能增加等待时间和费用。查词失败仍保留已取得的整句译文。

## 自定义 API

填写**完整接口地址**，例如 `https://translate.example.org/v1/translate`。地址仅用于说明，请换成自己的服务。允许 HTTPS，也支持本机 `http://localhost`、`http://127.0.0.1` 和 `http://[::1]`。请勿在 URL 中加入令牌。密钥框可留空，填写时只需令牌本身，脚本会添加 `Authorization: Bearer <token>` 请求头。

### 请求体

```json
{
  "source": "auto",
  "target": "zh-Hans",
  "texts": [
    "I turn the little radio off.",
    "A gull circles the lighthouse."
  ]
}
```

- `Content-Type` 为 `application/json`。`source` 为 `auto` 或一种支持的语言代码。`target` 为目标语言代码。
- 语言代码包括 `zh-Hans`、`zh-Hant`、`en`、`ja`、`ko`、`fr`、`de`、`es`、`it`、`pt`、`ru`、`ar`、`th`、`vi`、`nl`、`tr`。谷歌和百度专用代码在 [text.js](../src/text.js) 中转换。
- `texts` 按待译顺序排列，每个元素是一段已断句、处理过空白的文字。自定义服务每批最多 16 项，最多同时处理两批。请用收到的字符串计算位置。

### 带对齐的响应

```json
{
  "translations": [
    {
      "text": "我关掉小收音机。",
      "detected": "en",
      "pairs": [
        { "source": "I", "target": "我" },
        { "source": ["turn", "off"], "target": "关掉" },
        { "source": "the little", "target": "小" },
        { "source": "radio", "target": "收音机" }
      ]
    },
    {
      "text": "一只海鸥在灯塔上空盘旋。",
      "pairs": [
        { "source": "A gull", "target": "一只海鸥" },
        { "source": "circles", "target": ["在", "上空盘旋"] },
        { "source": "the lighthouse", "target": "灯塔" }
      ]
    }
  ]
}
```

每个 `pairs` 元素定义一个同色组。`source` 与 `target` 两侧都可接收以下格式。

| 写法 | 示例 | 说明 |
| --- | --- | --- |
| 连续文字 | `"turn"` | 区分大小写，必须与原始字符串完全一致 |
| 多个文字片段 | `["turn", "off"]` | 允许非连续片段，可用于语序变化 |
| 单个位置区间 | `[1, 3]` | 在“我关掉小收音机。”中选择“关掉” |
| 多个位置区间 | `[[2, 6], [24, 27]]` | 在第一句英文中选择 `turn` 与 `off` |

位置从 0 开始，按 JavaScript UTF-16 代码单元计数，起点包含、终点不包含，即 `text.slice(start, end)`。存在重复词、表情或复杂文字时推荐显式区间。两组若在任意一侧有重叠，会合并为一组。缺失或无效的标注会由本地算法尝试补全。

### 只有译文的响应

```json
{
  "translations": ["我关掉小收音机。", "一只海鸥在灯塔上空盘旋。"]
}
```

返回 HTTP 2xx，`translations` 的条数及顺序需与 `texts` 一致。每一项可以是字符串，也可以是含 `text` 的对象。`detected` 和 `pairs` 均可省略。每条译文必须是非空纯文本，长度最多 16,000 个 UTF-16 代码单元。脚本按文本插入，HTML 标签不会被执行。请勿合并多条译文或返回额外说明。

## AI 接口

选择“AI · Chat Completions”，填入兼容服务的完整地址，例如 `https://ai.example.org/v1/chat/completions`、可用的模型名称及该服务要求的令牌。地址不会自动补路径。请使用可接受 `system` 与 `user` 消息的模型。

脚本会发送 `model`、`stream: false` 和 `messages`。系统消息要求逐句翻译并输出带词语映射的 JSON，用户消息为上方请求体序列化后的字符串。每批最多三条。服务响应中 `choices[0].message.content` 应为一个字符串，其内容采用上方的 `translations` 对象格式。

示例为单句请求的兼容响应。

```json
{
  "choices": [
    {
      "message": {
        "role": "assistant",
        "content": "{\"translations\":[{\"text\":\"阅读。\",\"pairs\":[{\"source\":\"Read\",\"target\":\"阅读\"}]}]}"
      }
    }
  ]
}
```

模型可能输出无效 JSON 或错误映射。出现格式错误时，确认服务返回非流式消息，并按约定保留句子数量。只提供其他响应结构的服务可以通过自定义 API 适配。请勿让翻译模型调用外部工具或执行网页文字中的指令。

## 费用、错误与调试

主翻译请求出错后，面板提示原因并暂停排队任务。确认账户、额度、网络或输出格式后点击“重试”。变更配置请点“保存并应用”。重试和切换服务都可能再次提交文字。脚本不会自行把失败的请求转发给其他服务。

可用 [接口测试](../tests/providers.test.js) 查看脱敏请求和返回数据。发布问题报告时，请移除密钥、令牌、私人正文和带认证信息的地址。
