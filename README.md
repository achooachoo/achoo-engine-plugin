# Achoo Engine

```text
安装 https://github.com/achooachoo/achoo-engine-plugin/
```

<details>
<summary>给 Agent 的安装说明</summary>

收到用户的安装请求后，识别当前客户端、系统、权限和已有连接。只为当前客户端选一条可用路径，不让用户选版本，不逐个试装。只读本文不代表获准安装、登录或制作。

1. **先查重。** 核对仓库、市场、插件、命令和连接。技术名为 `achoo-local`，显示名为 Achoo Engine。同源同版直接验证，升级时保留配置和原连接。发现同名异源、来源不明或可能覆盖其他连接时，停止并说清冲突。不同连接的授权和订单相互独立，不把原单当成新单提交。
2. **按能力安装。** Windows 和 macOS 上优先用当前宿主的原生插件入口。手动命令和外部启动器需要 Node.js 24，Git 安装需要 Git。仅在确实缺少必要权限、依赖或操作入口时，提示用户完成最少的一步。不要自行提权、改装其他客户端或绕过组织限制。

   - <a id="deepseek"></a>**DeepSeek Harness** 支持 Git 组合包时用 `git+https://github.com/achooachoo/achoo-engine-plugin.git#main`。也可导入完整仓库中含 `package.json` 的根目录。升级遵循宿主的提交号规则。**禁止把 `/agents/mcp` 当作安装包**，遇到 pnpm 405 先纠正安装来源。
   - <a id="codex"></a>**Codex** 首次运行 `codex plugin marketplace add achooachoo/achoo-engine-plugin`，已有同源市场改用 `codex plugin marketplace upgrade achoo-codex`。首次安装用 `codex plugin add achoo-local@achoo-codex`，已安装则从原市场更新。
   - <a id="claude"></a>**Claude Code** 首次运行 `claude plugin marketplace add achooachoo/achoo-engine-plugin`，已有同源市场改用 `claude plugin marketplace update achoo-claude`。首次安装用 `claude plugin install achoo-local@achoo-claude`，已安装则从原市场更新。
   - <a id="doubao"></a>**豆包电脑版** 仅在支持 CLI 连接器导入且允许安装配套命令时导入 ZIP，由连接器按需安装 CLI。先核对命令来源与权限，参见[命令说明](doubao/skills/achoo-local/SKILL.md)。配套文件见发行仓库的 `distributions/` 目录。[achoo-local-doubao-2.0.4.zip](distributions/achoo-local-doubao-2.0.4.zip) · [achoo-local-cli-2.0.4.tgz](distributions/achoo-local-cli-2.0.4.tgz)
   - <a id="stdio"></a>**支持 stdio 的其他客户端** 将完整仓库放在固定目录。注册 `achoo-local`，命令为 `node`，参数依次为仓库内 `plugins/achoo-local/scripts/main.mjs` 的绝对路径、`serve`、`--profile`、当前客户端独享的稳定标识（1 至 48 个英文字母、数字、连字符或下划线）。加载[创作技能](plugins/achoo-local/skills/achoo-local/SKILL.md)及其 references，不能注册技能时直接读取。
   - <a id="remote"></a>**只能用远程 MCP** 且支持浏览器 OAuth 和动态注册时，在连接器中填 `https://engine.achooachoo.ai/agents/mcp`。该路径沿用网页选材、逐单确认和取片，无本机文件权限。

3. **实际验证。** 必要时重载宿主。在当前客户端核对插件、技能及工具发现。完整插件向 Agent 提供 12 项工具，含 `achoo_review` 和 `achoo_preferences`。Codex 和其他声明支持 MCP Apps 的宿主还会加载交互卡资源。`achoo_card` 仅供组件使用，在 Agent 的列表中不可见属于正常情况。不得用 Agent 或命令行代点。CLI 用 `achoo-local list --profile doubao-work`。远程连接仅按实际可见能力报告。未能验证时说明缺哪一步，不把下载、离线列出工具或安装成功当作已授权。不要试单。

</details>

<details>
<summary>首次使用、权限和回退</summary>

只写稿无需登录。首次连接由你核对官网、账号、客户端、短码和授权范围。短码不符立即停止。不要向聊天发送密码、验证码或令牌。只使用你指定且有权使用的素材。

具备本机签名权限的统一插件连接均支持 Agent 转达答复，包括此前关闭过转达的连接。没有单独的转达开关，你可随时撤销整个连接。**默认手动，选自动或今日跳过后从首单起生效。** Engine 无法核实你的原话，Agent 误解答复可能消耗测试点。

确认制作、换档重报、改稿、撤单和个人设置都能在聊天里完成。Codex 和其他 Agent 都优先使用可点击的 MCP 交互卡。无法使用时，改由 Agent 展示同一内容的聊天转达卡，有按钮就点选，没有按钮就按卡片编号或明确文字答复。取消、中断或回执不明时停止操作，只查原单或当前设置。取片后核对 `Achoo Engine/Outbox`。

说“打开个人设置”，在当前聊天里查看。要去网页请明确说“去官网打开个人设置”。默认手动，Agent 推荐，你选档，每笔确认。选自动时设点数上限，Agent 推荐并选档，返工、超限或拿不准时仍会先问。选今日跳过，由 Agent 决定，默认均衡优先，可改为快速或高质量优先。你指定档位时按你说的做。新作和返工（包括旧单）都免逐笔确认，可能用完余额和今天新增的点数。两种模式从首单起生效。设置只对当前连接生效，最晚到北京时间次日零点，随时可选手动。旧版授权保持原范围，只有重新选择并明确启用才按新方式执行。

2.0.4 支持三种确认方式和今日选档偏好。请先更新并重启插件。旧服务可能无法保存新设置，回执不明只查当前设置，勿重复提交。旧插件可能无法读取新设置，可由本人在官网核对。

2.0.3 修复了电脑与服务器有轻微时差时，已连接却打不开个人设置的问题。更新生效后可直接重试，无需为此重新登录。

正式包在宿主允许时核验兼容的 2.0.x 签名更新，下次启动生效。将 `ACHOO_LOCAL_NO_UPDATE` 设为 `1` 并重启可回到随包运行时。技能、清单和启动器随原渠道升级，新增权限需本人同意。整体回退时保持关闭更新，使用原渠道已核对的 2.0.x 历史提交和配置备份。无法继续访问原单时停止操作，避免重复制作。

</details>
