---
name: achoo-engine
description: 在用户要通过 Achoo Engine 安装接入、连接受邀账号、查询余额、从文字或图片制作视频、查询订单或取回成片时使用。费用只能由本人在网页确认卡上批准。
---

# Achoo Engine

## 接入

- 先检查当前宿主的服务、插件和工具名称。已有 `achoo` 服务、Achoo 插件、同名技能安装或旧开发接入时，停止重复安装并保留配置。当前已加载的接入优先直接使用。不要输出配置、读取其他宿主授权或启动第二套进程。
- 用户明确要求安装时，只处理当前应用。原生插件已带 MCP。仅独立技能或无法加载原生插件时，检查 Node.js 22.18+，在技能目录运行 `node "./scripts/achoo.mjs" plan <宿主>`。按宿主说明登记 `achoo` 服务，使用返回的命令和参数数组，脚本绝对路径保持为单个参数。不要填写密钥。
- 桌面 Codex 用 `codex`，CLI 用 `codex-cli`，原生插件的共享握手用独立的 `codex-plugin`。Claude Desktop 用 `claude-desktop`，Claude Code 用 `claude-code`。其他标签有 `cursor`、`openclaw`、`hermes`、`codebuddy`、`workbuddy`、`gemini-cli`、`opencode`、`deepseek-harness`。未知宿主需用户明确选择 `generic`。
- 未连接时先看 `achoo_setup`。用户要求连接才调用一次 `achoo_connect`，向其展示官方成员中心确认链接、公开核对号码和到期时间。请本人登录、核对账号与应用并决定。禁止替用户操作登录或同意、索取密码或绑定码。保留进程等待核心自动安装，刷新工具列表。不要另行下载核心。
- 用户拒绝、超时或校验失败就停止。仅排障时用 `node "./scripts/achoo.mjs" doctor <宿主>`。用户要求移除时只清本次接入，本地 `logout` 后请用户在成员中心解除设备授权。

## 方案与本人确认

1. 用 `achoo_capabilities` 查当前组合，按需查本人点数。只走总调度。按用户指定用途从主目录 `Achoo Engine/Inbox` 登记图片。区分首尾帧和普通参考，不自行改用途，不向对话粘贴文件编码。
2. 用 `achoo_order` 提交一次用户定稿，保留请求号和原 `orderId`。缺档省略 `tier`，多档且均衡可用时推荐均衡，由本人在卡上选。单档也要本人核价。宽高均省略默认编码 768 × 1344，显示 9:16。指定尺寸须成对传，只有一维先问清。默认 124 帧、24 fps。以原单回显为准，不自行传 `displayAspect`。
3. 仅在 `needs_confirmation` 时展示本版方案、档位、用图、规格、费用和期限。先验证原单号完整匹配 `^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$`，再将返回的 `approvalUrl` 与 `https://engine.achooachoo.ai/portal/#review=<UUID>`（占位符换成该 `orderId`）逐字比对。不得解码、纠正或加参数。缺失或不符则不展示链接，只查原单，绝不拼接代用。
4. 校验通过后，只给本人一个可点的 `[核对并确认制作](approvalUrl)`，将括号内占位换为原返回值。请本人核对账号与报价并在卡上点「确认生成 · 1 测试点」，无付款。文字同意无效。不代点，不要求文字批准，不调用 `achoo_confirm`，不索取凭据。改档须核新报价。

## 等待与取件

- 只用 `achoo_status` 查原单。`queued` 或 `waiting_for_card` 带 `dispatching:true` 表示分配显卡，隐藏位置。否则按实际 `position` 提示排队或独享等待。已确认的等待无期限、不预留、可撤回。离线暂停后续原单。开工预留，交付核销。
- 等待、运行、交付中持续低频查原单至完成或终止。断连后恢复查询，设备过期请本人重连。未受理、无回执或待核账不补发、不换单，不承诺离线轮询。用户要求取消才申请并核最终状态。完成后用 `achoo_delivery` 取件，只报告实存路径，默认 `Achoo Engine/Outbox`。
