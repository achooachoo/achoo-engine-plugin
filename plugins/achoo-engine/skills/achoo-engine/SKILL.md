---
name: achoo-engine
description: 在用户要通过 Achoo Engine 安装接入、连接受邀账号、查询余额、从文字或图片制作视频、查询订单或取回成片时使用。制作前需要用户明确确认。
---

# Achoo Engine

## 接入

- 先检查当前宿主的服务、插件和工具名称。已有 `achoo` 服务、Achoo 插件、同名技能安装或旧开发接入时，停止重复安装并保留配置。当前已加载的接入优先直接使用。不要输出配置、读取其他宿主授权或启动第二套进程。
- 用户明确要求安装时，只处理当前应用。原生插件已带 MCP。仅独立技能或无法加载原生插件时，检查 Node.js 22.18+，在技能目录运行 `node "./scripts/achoo.mjs" plan <宿主>`。按宿主说明登记 `achoo` 服务，使用返回的命令和参数数组，脚本绝对路径保持为单个参数。不要填写密钥。
- 桌面 Codex 用 `codex`，CLI 用 `codex-cli`，原生插件的共享握手用独立的 `codex-plugin`。Claude Desktop 用 `claude-desktop`，Claude Code 用 `claude-code`。其他标签有 `cursor`、`openclaw`、`hermes`、`codebuddy`、`workbuddy`、`gemini-cli`、`opencode`、`deepseek-harness`。未知宿主需用户明确选择 `generic`。
- 未连接时先看 `achoo_setup`。用户要求连接才调用一次 `achoo_connect`，向其展示官方成员中心确认链接、公开核对号码和到期时间。请本人登录、核对账号与应用并决定。禁止替用户操作登录或同意、索取密码或绑定码。保留进程等待核心自动安装，刷新工具列表。不要另行下载核心。
- 用户拒绝、超时或校验失败就停止。仅排障时用 `node "./scripts/achoo.mjs" doctor <宿主>`。用户要求移除时只清本次接入，本地 `logout` 后请用户在成员中心解除设备授权。

## 制作与取件

1. 按用户目的选用已连接的工具，先查能力和可用点数。只通过总调度提交需求。询问真正缺失的输入，勿猜测档位或图片限制。
2. 用户需要图片时，从其主目录下的 `Achoo Engine/Inbox` 登记已选文件，明确每张用途。勿在对话中传输文件编码。按工具返回区分需求策划和定稿。
3. 展示本版方案、用图、实际规格和点数报价。等用户明确同意后才用本版确认号调用 `achoo_confirm`。改稿后重新确认。安装、连接、询价都不代表授权生成。
4. 记录原单号。遇到忙、超时、等待或未知结果时先查原单，不自动换单或重复确认。完成后用 `achoo_delivery` 取回并报告已核实的本机路径，默认目录是 `Achoo Engine/Outbox`。
