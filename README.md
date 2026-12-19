# Achoo Engine 本地版 2.0.0

在常用的 Agent 里说出你的想法。Achoo 可以把它写成拍摄方案，用文字、图片和参考录音制作视频，跟进订单并将成片保存到电脑。只讨论和写稿无需登录。

> 用雨后的湖面做一支安静的短片。先给我两个镜头方案，暂时不做视频。

## 选一个安装入口

目标平台为 Windows 和 macOS 桌面。请先检查客户端是否允许启动本机工具。手动配置和命令行入口需 **Node.js 24**。使用 Git 仓库安装时还需 Git。每个客户端使用各自的连接，保留已经在用的插件和待交付订单。

| 你的客户端 | 推荐入口 |
|---|---|
| DeepSeek Harness | [安装组合包](#deepseek) |
| Claude Code | [在插件市场选择本地版](#claude) |
| Codex | 已使用聊天费用卡的用户继续用[团队版 1.6.0](README-team.md)。另有[本地版](#codex) |
| 豆包电脑版 | [CLI 连接器候选材料](#doubao)，需要支持本机命令的工作模式 |
| 其他本地客户端 | [添加标准 MCP 命令](#stdio) |
| 只能使用远程 MCP 的客户端 | [在连接器中填写远程地址](#remote) |

如果客户端已经有 `achoo-local`，请先检查来源和版本，不重复安装。同一条原单始终回原连接处理。不同连接的素材、成片、授权和自动额度互相隔离。没有本人授权不能制作。

<a id="deepseek"></a>
### DeepSeek Harness

在支持 Git 组合包的桌面版中，打开插件管理，选择安装插件，使用下面的 Git 来源。确认来源、版本与权限后启用。组合包会注册同名的创作技能和 MCP 服务。

```text
git+https://github.com/achooachoo/achoo-engine-plugin.git#main
```

需要固定版本时，把 `#main` 中的 `main` 换为已核对的完整提交号。DeepSeek Harness 的 Git 包升级对提交号有自己的要求，插件内的签名补丁只更新兼容运行时。也可以将完整仓库解压到本机固定目录，再选择包含 `package.json` 的仓库根目录。安装器需要组合包。若曾将 `/agents/mcp` 填在安装栏并收到 pnpm 405，取消旧安装请求，换用上面的来源。保留原远程连接以便查询旧单。客户端可能需要重新载入插件或开新会话。

<a id="claude"></a>
### Claude Code

首次添加插件市场并安装本地版，按客户端提示检查命令和权限。

```text
claude plugin marketplace add achooachoo/achoo-engine-plugin
claude plugin install achoo-local@achoo-claude
```

已经登记 `achoo-claude` 时先核对来源，运行 `claude plugin marketplace update achoo-claude` 刷新同一市场，再执行安装命令。重载插件或重新启动 Claude Code。不要把新插件登记成旧版 `achoo-engine`。

<a id="codex"></a>
### Codex

原团队版 `achoo-engine@achoo-codex` 沿用原设备和费用卡。希望使用独立本机授权时可另选 `achoo-local@achoo-codex`。已登记同源 Git 市场时运行 `codex plugin marketplace upgrade achoo-codex` 刷新，跳过第一条。

```text
codex plugin marketplace add achooachoo/achoo-engine-plugin
codex plugin add achoo-local@achoo-codex
```

安装后在新会话中确认选择了本地版。已有连接不迁移，不同时通过两个入口交同一份稿。

<a id="doubao"></a>
### 豆包电脑版

[achoo-local-doubao-2.0.0.zip](distributions/achoo-local-doubao-2.0.0.zip) · [achoo-local-cli-2.0.0.tgz](distributions/achoo-local-cli-2.0.0.tgz)

发布仓库的 `distributions` 目录提供豆包扩展 ZIP 和配套命令行包。两者来自同一份源码，仅供支持 CLI 连接器的受控桌面环境使用，尚未上架商店。插件导入、组织权限和实际可用性取决于客户端。无导入入口时，不能把 ZIP 当成远程服务地址。

连接器在本人允许后用 npm 安装 `achoo-local` 命令。请先排除同名命令，核对安装源。查状态用 `achoo-local status`。本人需要连接时运行 `achoo-local auth`。业务命令见[豆包命令说明](doubao/skills/achoo-local/SKILL.md)。命令完成即退出，可在后续调用中继续查原单。

<a id="stdio"></a>
### 其他本地 MCP 客户端

下载或克隆完整仓库，放在稳定目录。新增名称为 `achoo-local` 的 stdio 服务器，命令为 `node`。将参数中的第一项改成实际的绝对路径，最后一项是当前客户端独享的标识，限 1 至 48 个英文字母、数字、连字符或下划线。macOS 可以使用 `/Applications/Achoo/plugins/achoo-local/scripts/main.mjs` 作为第一项。

```json
{
  "mcpServers": {
    "achoo-local": {
      "type": "stdio",
      "command": "node",
      "args": ["C:/Achoo/plugins/achoo-local/scripts/main.mjs", "serve", "--profile", "my-desktop"]
    }
  }
}
```

只支持手动配置的客户端需要单独加载[创作技能](plugins/achoo-local/skills/achoo-local/SKILL.md)。请连同 references 一起保留。若客户端缺少技能功能，可在会话中让 Agent 阅读该目录内的 SKILL.md。可以在仓库根目录运行 `node ./plugins/achoo-local/scripts/main.mjs list --profile my-desktop` 离线查看工具。能列出工具不代表已经授权。

<a id="remote"></a>
### 远程客户端

在支持远程 MCP、浏览器 OAuth 和动态注册的连接器中，使用 `https://engine.achooachoo.ai/agents/mcp` 并由本人授权。此入口在网页选材、逐单确认和取片，不随本地版获得电脑文件权限。

## 第一次制作

1. 在会话中说“用 Achoo 本地版查连接状态，先不要制作”。需要时再说“请连接 Achoo 本地版”。只在自己发起连接后，核对本机短码与 Engine 页面上的编号、客户端、本人账号和授权范围。短码不符就终止。不要把密码、验证码或令牌发到聊天里。
2. 用自己的素材时，将指定文件放进用户主目录下的 `Achoo Engine/Inbox`，或使用本机选材窗口。说明哪张图作参考、首帧或尾帧，哪段录音需要保留。聊天附件能否直接交给本机工具取决于宿主。
3. 明确要求制作后，按实际报价核对提示词、素材、档位、时长和点数。首次制作由本人确认。需要确认时在系统窗口亲自操作，窗口无法显示时可使用原单的受保护网页。普通文字或允许工具运行不能代替费用确认。可明确要求打开设置页，由本人选择当日自动额度。
4. 订单开始后可问“刚才那单进度如何”。成片默认保存在用户主目录 `Achoo Engine/Outbox`。客户端在运行时可跟进，关闭后下次再查。回复中断请保留请求号或订单号，只查原单。

## 更新与移除

新档位、价格和创作指引按 Engine 返回的能力刷新。正式版在允许联网的环境核验同一仓库的 2.0.x 签名补丁，校验通过后下次启动生效。更新失败可继续使用原版。宿主可将环境变量 `ACHOO_LOCAL_NO_UPDATE` 设为 `1`，仅运行随包版本。权限变化、安装清单、启动器和验签器需按客户端规则升级。

要停用本地版，请先核实原单已取片，再在成员页撤销对应连接，最后通过原客户端移除此插件或这项服务。若单独安装了 CLI，仅在确认没有其他客户端使用该命令后再由本人卸载。保留用户素材、成片和原版插件。
