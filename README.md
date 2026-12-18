<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./plugins/achoo-engine/assets/wordmark-dark.svg">
  <img src="./plugins/achoo-engine/assets/wordmark.svg" alt="Achoo Engine" width="242">
</picture>

# Achoo Engine · 插件 1.3.0+prompt.1

在支持的聊天客户端中用文字或图片制作视频。报价、选择档位和确认费用都在当前对话中完成。浏览器仅用于本人登录、核号和管理绑定。首单须由本人点卡。也可为本设备开通有上限的自动制作。其他客户端可以查询余额、查单、撤单和取片。

## 写拍摄方案或提示词

明确要求制作时，Agent 会为未定稿的方案补齐动作、镜头和声音，先给一到三句中文预览，再按原报价与授权流程继续，不额外要求确认。需要本人确认费用时，仍请核对卡片上的实际提示词和报价。已有定稿按原文保留。只要稿件时可直接索要完整的 H3 提示词。只讨论和写稿不登录、不查账、不下单。

[H3 提示词规范](./plugins/achoo-engine/skills/achoo-engine/references/h3.md) · [H3 写作示例](./plugins/achoo-engine/skills/achoo-engine/references/h3-examples.md)

只配置本地 MCP 时，请让 Agent 一并读取[技能说明](./plugins/achoo-engine/skills/achoo-engine/SKILL.md)。升级后核对插件安装版本和上述两份文档。服务握手仍为 1.3.0。

## 已有接入 · 发给 Agent 升级

```text
请核对当前应用里的 Achoo Engine，从 https://github.com/achooachoo/achoo-engine-plugin 将原接入升级到 1.3.0+prompt.1，保留本人授权和配置，不重复安装。来源不符或升级方法不明就停止。只核对版本和聊天卡能力，不下单。
```

1. 沿用原安装方式，核对来源，保留原宿主标签和已有配置。已是 1.3.0+prompt.1 就不再安装。不要注销、解除设备或另建同名服务。
2. 更新后重新加载服务，刷新工具列表。从 1.1.0 升级后保留有效连接，旧授权在新版只能查询、撤单和取片。原签名核心及插件清单规范仍为 1.0.0。
3. **制作范围**　只接受核验过的 Codex 原生插件握手。当前要求 `codex-plugin`、`codex-mcp-client`、`0.179.0-alpha.5.1`、协议 `2025-06-18`，同时声明标准表单与 OpenAI 扩展表单。新增授权还须支持 MCP Apps 内嵌组件 `text/html;profile=mcp-app`。以本次实际握手、授权和服务端资格为准。手工设置同名标签、更新插件或已有登录都不能代替这些条件。Claude 等未核验宿主暂不开放新制作。
4. 旧连接需要制作时，请在符合条件的原生客户端明确要求重新连接，由本人重新核号并另行勾选本设备的聊天卡授权。拒绝、未勾选或登录失败时保留原有有效连接。已受理原单继续查询和交付。
5. 先在独立位置核对文件，保留旧副本。宿主仍使用原目录时，禁止在该目录直接清理或重装。切换后核对应用实际加载的插件版本和缓存，确认显示 1.3.0+prompt.1。只更新市场来源不会自动切换运行中的进程。

## 首次安装 · 发给 Agent 连接

```text
帮我安装并连接这个插件 https://github.com/achooachoo/achoo-engine-plugin
只处理当前应用。先检查已有接入，发现 Achoo 插件或 achoo 服务就停止并保留原配置。新装后让我本人登录并核对号码，接通后只检查工具，不提交视频任务。
```

## 安装前

1. 先确认目标应用和安装范围。只查看相关服务、技能和插件名称。若已有 `achoo` 服务、`achoo-engine` 插件、同名技能或旧开发接入，停止安装并告知用户。不要替换、删除或并行启动另一套，也不要打印其他配置。
2. 核对仓库地址和来源。本机需要 Node.js 22.18 或更新版本，宿主进程须能找到 `node`。使用 Codex 远程市场或 `git clone` 前，请确认本机已安装 Git。没有 Git 时可下载源码压缩包，按下方手动方案接入。无需 npm 安装依赖。没有合适运行环境或不允许安装时，说明缺项。禁止将远程脚本直接交给 shell。
3. 只在用户要求安装时改变当前应用。能加载插件时优先选插件。宿主不支持本地市场或无法展开插件路径时，用下面的手动方案。不要同时启用两种方式。

## 方式一 · 安装插件

**Codex** 在支持远程插件市场的版本中，优先使用仓库地址。若已有同名市场，先核对来源，保留原登记。来源不明或冲突时停止。

```sh
codex plugin marketplace add achooachoo/achoo-engine-plugin
```

如仅支持本地市场，先按下方「取得本地副本」准备文件，在仓库根执行以下备用命令，也可以将 `"."` 换成带引号的绝对路径。两种来源只选一个。

```sh
codex plugin marketplace add "."
```

核对市场 `achoo-codex` 只列出一个 `achoo-engine` 后，安装插件。

```sh
codex plugin add achoo-engine@achoo-codex
```

支持 Agent Plugins 1.0.0 的其他宿主可加载 `plugins/achoo-engine/`。Claude Code 的市场清单名为 `achoo-claude`，插件名为 `achoo-engine`，未经真实客户端验证。Claude Desktop 请使用本地 stdio 方式。各宿主的版本、组织策略和本地进程权限可能不同。

## 方式二 · 登记本机 MCP

### 取得本地副本

已有可信副本时直接进入仓库根目录。在新位置可用 Git 取得源码。若目标目录已存在，请先核对内容，勿覆盖。没有 Git 时也可在仓库页面下载源码压缩包，解压后进入包含本说明和两个隐藏市场目录的文件夹。

```sh
git clone https://github.com/achooachoo/achoo-engine-plugin.git
cd achoo-engine-plugin
```

### 生成服务配置

只要宿主支持本地 stdio，就可按其说明配置。独立使用技能时请整体保留 `plugins/achoo-engine/skills/achoo-engine/`，包括 `scripts/`、`assets/` 和 `agents/`。仅复制技能说明不能启动服务。

下例在仓库根运行。请将 `claude-desktop` 替换为当前宿主。独立技能目录内用 `./scripts/achoo.mjs`。

```sh
node "./plugins/achoo-engine/skills/achoo-engine/scripts/achoo.mjs" plan claude-desktop
```

将返回的 `stdio.command` 和 `stdio.args` 作为本机服务 `achoo` 的命令与参数数组。绝对路径是一个完整参数。不要拼成 shell 字符串，不配置密钥。先备份本次变更涉及的配置并保护原权限，只新增缺失项，冲突时停止。应用重新加载后再检查工具。

| 目标 | 宿主标签 |
|---|---|
| Codex 桌面、CLI、原生插件共用的客户端握手 | 分别使用 `codex`、`codex-cli`、`codex-plugin` |
| Claude Desktop、Claude Code | `claude-desktop`、`claude-code` |
| 其他可配置标签 | `cursor`、`openclaw`、`hermes`、`codebuddy`、`workbuddy`、`gemini-cli`、`opencode`、`deepseek-harness` |
| 未识别的本机宿主 | 本人明确选择后才可用 `generic` |

这些标签用于选择接入身份，不代表所有客户端都已实测。各标签独立保管本机授权。插件的 `serve auto` 根据握手识别宿主，`codex-mcp-client` 只使用 `codex-plugin`，不会读取 Codex 桌面或 CLI 的独立授权。未知或冲突时只展示设置提示，请核对标签。

## 登录与授权

1. 只在你要求连接或重新绑定时，由 Agent 调用无参数 `achoo_connect`。浏览器会打开 `https://engine.achooachoo.ai/portal/#plugin=…`。请本人登录，核对账号、应用和两边的八位号码。若无法自动打开，只访问应用给出的同一确认页。不要向 Agent 发送密码、验证码、设备票或截图。
2. 要制作视频，在合格客户端本人单独勾选本设备的聊天卡授权，默认关闭。未勾选、独立命令行登录或不支持组件的新连接仅供查询、撤单和取片。登录和勾选都不会提交订单。
3. 保持应用开启，插件自动核验并安装签名核心。在当前聊天直接使用 `achoo_balance` 查看本人点数。部分宿主会缓存最初的工具目录。插件会提前列出工具，能看到名称并不代表已经授权。可用 `achoo_setup` 核对连接情况。仅有普通权限或缺少 `achoo_order` 时暂停制作，不转网页审批。安装、设置和查询不扣点。
4. 本机图片放在主目录下的 `Achoo Engine/Inbox`，成片保存至 `Achoo Engine/Outbox`。多入口共用本人点数，设备授权和自动额度分别管理。不要在对话中粘贴文件编码。

## 在聊天里设置确认方式

对 Agent 说「打开 Achoo Engine 个人设置」，由它调用无参数 `achoo_preferences`。新授权初始为手动，首单始终由本人确认费用。

| 本人选择 | 新作 | 返工 |
| --- | --- | --- |
| 手动 | 每单确认，点选即关闭本机自动额度 | 每单确认 |
| 自动 | 限额内自动制作 | 每单确认 |
| 跳过确认 | 限额内自动制作 | 合格返工共用限额，每条链最多自动返工 3 次 |

自动与跳过确认均须本人选择累计上限 1、3 或 10 测试点，再单独点击启用。有效期最长 60 分钟，以设备授权到期时间为限。到期或用完回到手动，不自动续期。受理时占用自动名额，取消或失败不补回名额。点数按实际交付结算。设置结果未知时暂停制作并核对状态。

## 从定稿到取件

1. 先查可用档位、图片组合和点数。写明完整方案和每张图片的用途，区分普通参考与首尾帧。请 Agent 按定稿提交一次 `achoo_order`，保留原 `orderId`。宽高成对省略时编码 768 × 1344，显示 9:16。默认 124 帧、24 fps，约 5.17 秒。显式指定宽高时按实际规格。
2. 未指定档位且有多档兼容时，由本人在聊天内选档，核对更新后的报价。已明确档位或只有一个可用档位时直接核价。满足本人已开通的自动授权及原单条件时可以直接受理，选档后也可按已有授权受理。
3. 需要确认时，核对卡片的原单号、完整方案、用图顺序、档位、显示与编码尺寸、时长、点数、是否真实付款和截止时间。原单报价及卡片的到期时间均为北京时间。确认无误才点 **确认本次 · 1 测试点**，无真实付款。关闭或取消不授权。
4. 优先在聊天内嵌组件操作。原授权仍有效且客户端身份仍匹配时，即使暂时没有组件，已有自动额度仍可按规则使用。需本人操作时，聊天引导卡和文字只供预选和说明，不能保存设置、更新报价或批准费用。取消、断线或回执不明后只用 `achoo_status` 查原单，不补发，不自动再弹。只有本人明确要求且报价仍有效时才用 `achoo_review` 传原单号重新核对。
5. 已确认的任务由服务端继续处理。`dispatching:true` 表示正在分配显卡，不显示队位。`queued` 为普通排队，`waiting_for_card` 为独享等待。只显示最新 `position`。等待无期限，可撤回，不预留。故障时暂停，恢复后续原单。开工才预留，验收交付后核销一次。
6. 完成后请在原应用用 `achoo_delivery` 取件。只有确实写入文件后才报告成片路径。取消、超时和断开都不能单独证明已释放预留或停止，始终核对原单和用量。

## 排障和移除

- 检查本机可运行 `node "<脚本绝对路径>" doctor <宿主标签>`。Windows 使用当前用户的受保护存储，macOS 需要可用的钥匙串，Linux 需要可用的桌面密钥服务和 `secret-tool`。无法安全保存授权时停止，禁止改用明文。
- 设备授权有效 24 小时。若过期或被撤销，请本人重新连接。拒绝、超时或校验失败时先查状态，勿自动重试或另发任务。若只看到设置提示，检查宿主标签和脚本路径。
- 用户要求断开时，在移除文件前执行 `node "<脚本绝对路径>" logout <宿主标签>`。这只清除对应本机授权。服务器端设备须本人在成员中心的「连接应用」中解除。
- 原生 Codex 插件仅移除本次新增项，用 `codex plugin remove achoo-engine@achoo-codex`。仅当市场也是本次新增且没有其他使用者时，再运行 `codex plugin marketplace remove achoo-codex`。其他方式按宿主说明移除本次添加的插件或服务，保留原配置和个人素材。
