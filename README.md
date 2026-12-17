<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./plugins/achoo-engine/assets/wordmark-dark.svg">
  <img src="./plugins/achoo-engine/assets/wordmark.svg" alt="Achoo Engine" width="242">
</picture>

# Achoo Engine · 插件 1.1.0

从文字或图片生成视频。首次连接时由受邀成员本人登录、核对号码并确认。插件随后自动获取并验证核心组件，无需手动下载或传递密钥。

## 已装 1.0.0 · 发给 Agent 升级

本版已更新轻量入口和工具说明，原签名核心不变。请升级当前应用里的原插件，保留本人有效授权。插件清单规范仍为 1.0.0。

```text
请核对当前应用里已有的 Achoo Engine，从 https://github.com/achooachoo/achoo-engine-plugin 将原接入升级到 1.1.0，保留配置和本人授权，不重复安装。来源不符或升级方法不明就停止。完成后只核对版本和工具，不下单。
```

1. 沿用原安装方式。先核实来源和当前版本，已是 1.1.0 就不再安装。按当前应用支持的方式更新原接入，保留原宿主标签和已有配置。不要注销、解除设备或另建同名服务。
2. 更新后按应用提示重新加载原服务，刷新工具。核对插件版本为 1.1.0，且制作工具说明要求本人打开确认卡。若只看到设置提示，先检查连接状态。授权已过期或撤销时，请本人重新连接。
3. 即使旧版仍提示文字确认，也请让 Agent 查原单并给出已核对的官方链接。由本人打开确认卡，核对后点击确认。回复「同意」不能开始制作。没有有效链接时先升级，再查原单，不要重复提交。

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

## 首次连接

1. 先用 `achoo_setup` 查看未连接状态。只有用户明确要求连接时，才调用一次无参数 `achoo_connect`。若宿主没有显示该工具，也可由用户在本机终端运行 `node "<脚本绝对路径>" connect <宿主标签>`，保持进程运行。两种方式只选一种。
2. 在自己的浏览器打开应用给出的 `https://engine.achooachoo.ai/portal/#plugin=…`。首次使用可在另一标签页打开邀请链接，设置账号后返回继续。核对账号、应用及两边的八位号码，全部一致才勾选并允许。请求有效 10 分钟。不认识的请求请选择拒绝。不要让 Agent 代点允许、读取登录页或索取密码、令牌和绑定码。
3. 保持登录，回到应用等待插件校验并安装核心组件。按需刷新工具列表或重载当前服务。接通后，可用功能以当前账号的工具列表为准。可用 `achoo_balance` 查询本人点数。连接和查询不提交制作任务。制作须由本人在网页上点卡确认。

本机图片从主目录下的 `Achoo Engine/Inbox` 登记，成片取回至 `Achoo Engine/Outbox`。所有应用共用本人的点数。不要将大文件转为文字粘进对话。

## 做一条视频

1. 把定稿和已选图片的用途告诉 Agent。它会先查询当前账号可用的组合。普通参考图和固定首尾帧用途不同。默认 124 帧、24 fps，约 5.17 秒。省略宽高时，视频编码为 768 × 1344（4:7），容器显示比例为 9:16。要指定尺寸请同时给出宽和高。按实际规格制作，即使手填相同宽高也不强制修正显示比例。
2. 可以先不指定档位。多档可选且支持均衡时推荐均衡。点选或拖动滑块可切换兼容档位并重报价格。只支持一档时，也要核对方案、授权用图、尺寸、时长和点数。
3. 点 Agent 提供的「核对并确认制作」，登录后核对本人账号、来源应用和本次方案。在报价有效期内点「确认生成 · 1 测试点」才授权。不会产生真实付款。改档后请核对新报价。Agent 不代点，不要求文字同意，不调用 `achoo_confirm`。只在聊天中说「同意」不会开始制作。
4. 已确认后可以关闭网页。Agent 用 `achoo_status` 持续查原单。分配显卡时（`dispatching:true`）不显示排队位置。设备真忙则进入 `queued`，独享设备正被借用则进入 `waiting_for_card`。位置以最新 `position` 为准，未提供时不估算。等待无期限，可撤回，不预留点数。报价到期不会清除已确认的等待。开工预留，交付后核销一次。
5. 完成后，回到原应用让 Agent 用 `achoo_delivery` 取回成片。客户端断开时订单可以继续，重新连接后请查原单。未受理、超时、丢失回执或待核账都不补发。设备离线或无法探测时不接新单，已确认的队列暂停，恢复后续原单。

**给 Agent 的链接规则**　仅在待确认时给出 `[核对并确认制作](approvalUrl)`。先核对原单 `orderId` 是完整的小写 UUID，再将返回的 `approvalUrl` 与 `https://engine.achooachoo.ai/portal/#review=<UUID>` 逐字比对，其中 UUID 必须是该原单号。仅用通过核验的原始返回值替换链接目标。不要接受其他主机、端口、编码、参数或后缀。缺失或不符时不展示链接，只查原单。不要代用户访问、登录或索取密码。

## 排障和移除

- 检查本机可运行 `node "<脚本绝对路径>" doctor <宿主标签>`。Windows 使用当前用户的受保护存储，macOS 需要可用的钥匙串，Linux 需要可用的桌面密钥服务和 `secret-tool`。无法安全保存授权时停止，禁止改用明文。
- 设备授权有效 24 小时。若过期或被撤销，请本人重新连接。拒绝、超时或校验失败时先查状态，勿自动重试或另发任务。若只看到设置提示，检查宿主标签和脚本路径。
- 用户要求断开时，在移除文件前执行 `node "<脚本绝对路径>" logout <宿主标签>`。这只清除对应本机授权。服务器端设备须本人在成员中心的「连接应用」中解除。
- 原生 Codex 插件仅移除本次新增项，用 `codex plugin remove achoo-engine@achoo-codex`。仅当市场也是本次新增且没有其他使用者时，再运行 `codex plugin marketplace remove achoo-codex`。其他方式按宿主说明移除本次添加的插件或服务，保留原配置和个人素材。
