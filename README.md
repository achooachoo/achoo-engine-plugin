# Achoo Engine

```text
安装 https://github.com/achooachoo/achoo-engine-plugin/
```

## 先试试写稿

把上面的安装指令发给当前助手。安装后可以直接说下面任一句，写稿无需登录，不上传素材、不下单、不扣点。

- **视频**　“只写一段雨后街道的视频分镜，镜头从水洼移到路灯，不制作。”
- **生图**　“只写一条生图提示词，画窗边的白瓷杯和斜落的树影，不制作。”
- **视频克隆**　“只写一份单主角换人的视频克隆方案，保留原声，不上传、不制作。”

**要制作时**，说“连接 Achoo Engine”，由你在官网核对账号、客户端、短码和权限。连接后可问“我现在能做什么？”，按当前可用能力选择。视频可用文字或图片，参考音频需配参考图。制作前请本人在后台签署服务及素材授权协议。明确委托后直接计点。

**生图和视频克隆**面向所有有效成员，仅限非商用内部研究评估，禁止带货或客户交付。生成图不得用于克隆。克隆须有原片、肖像和原声权利，先阅读[完整许可](plugins/achoo-local/skills/achoo-local/licenses/viggle/LICENSE)和[署名说明](plugins/achoo-local/skills/achoo-local/licenses/viggle/NOTICE)。由自有工厂处理，不外发。

说“打开个人设置”查看当前连接的每日限额与默认视频质量。也可以查用量、按原单跟进和取件。断线后先查原单，避免重复提交。在成员站「插件与连接 → 使用说明」可随时重看。

<details>
<summary>给 Agent 的安装说明</summary>

收到用户的安装请求后，识别当前客户端、系统、权限和已有连接。只为当前客户端选一条可用路径，不让用户选版本，不逐个试装。只读本文不代表获准安装、登录或制作。

1. **先查重。** 核对仓库、市场、插件、命令和连接。技术名为 `achoo-local`，显示名为 Achoo Engine。同源同版直接验证，升级时保留配置和原连接。发现同名异源、来源不明或可能覆盖其他连接时，停止并说清冲突。不同连接的授权和订单相互独立，不把原单当成新单提交。
2. **按能力安装。** Windows 和 macOS 上优先用当前宿主的原生插件入口。手动命令和外部启动器需要 Node.js 24，Git 安装需要 Git。仅在确实缺少必要权限、依赖或操作入口时，提示用户完成最少的一步。不要自行提权、改装其他客户端或绕过组织限制。

   - <a id="deepseek"></a>**DeepSeek Harness** 支持 Git 组合包时用 `git+https://github.com/achooachoo/achoo-engine-plugin.git#main`。也可导入完整仓库中含 `package.json` 的根目录。升级遵循宿主的提交号规则。**禁止把 `/agents/mcp` 当作安装包**，遇到 pnpm 405 先纠正安装来源。
   - <a id="codex"></a>**Codex** 首次运行 `codex plugin marketplace add achooachoo/achoo-engine-plugin`，已有同源市场改用 `codex plugin marketplace upgrade achoo-codex`。首次安装用 `codex plugin add achoo-local@achoo-codex`，已安装则从原市场更新。
   - <a id="claude"></a>**Claude Code** 首次运行 `claude plugin marketplace add achooachoo/achoo-engine-plugin`，已有同源市场改用 `claude plugin marketplace update achoo-claude`。首次安装用 `claude plugin install achoo-local@achoo-claude`，已安装则从原市场更新。
   - <a id="doubao"></a>**豆包电脑版** 仅在支持 CLI 连接器导入且允许安装配套命令时导入 ZIP，由连接器按需安装 CLI。先核对命令来源与权限，参见[命令说明](doubao/skills/achoo-local/SKILL.md)。配套文件见发行仓库的 `distributions/` 目录。[achoo-local-doubao-2.3.0.zip](distributions/achoo-local-doubao-2.3.0.zip) · [achoo-local-cli-2.3.0.tgz](distributions/achoo-local-cli-2.3.0.tgz)
   - <a id="stdio"></a>**支持 stdio 的其他客户端** 将完整仓库放在固定目录。注册 `achoo-local`，命令为 `node`，参数依次为仓库内 `plugins/achoo-local/scripts/main.mjs` 的绝对路径、`serve`、`--profile`、当前客户端独享的稳定标识（1 至 48 个英文字母、数字、连字符或下划线）。加载[创作技能](plugins/achoo-local/skills/achoo-local/SKILL.md)及其 references，不能注册技能时直接读取。
   - <a id="remote"></a>**只能用远程 MCP** 且支持浏览器 OAuth 和动态注册时，在连接器中填 `https://engine.achooachoo.ai/agents/mcp`。该路径没有本机文件权限。普通视频、生图支持网页选材。克隆只用已指定的本连接素材号，缺件请使用支持指定文件的连接。网页仍可取件。

3. **实际验证。** 必要时重载宿主。在当前客户端核对插件、技能及工具发现。2.3.0 完整插件首次列出 20 项模型工具，包括 `achoo_preferences`、`achoo_batch`、`achoo_image`、`achoo_clone` 和素材、取件工具。所有有效成员使用同一入口。本人询问“能做什么”时，连接状态未知先查 `achoo_setup({})`。未连接时只介绍功能与写稿示例，不代为连接。已连接的插件用 `achoo_capabilities({})` 查询视频与当前可用的生图、克隆能力，查看 `media` 与 `continuous`，首次列举不依赖二次刷新。仅查生图或克隆仍可用 `achoo_capabilities({media:true})`。看不到时，先核对完整插件版本、当前连接的权限和服务可用性。Codex 和其他声明支持 MCP Apps 的宿主还会加载交互卡资源。`achoo_card` 仅供组件使用，在 Agent 的列表中不可见属于正常情况。不得用 Agent 或命令行代点。CLI 用 `achoo-local list --profile doubao-work`。远程连接仅按实际可见能力报告。未能验证时说明缺哪一步，不把下载、离线列出工具或安装成功当作已授权。不要试单。

</details>

<details>
<summary>首次使用、权限和回退</summary>

只写稿无需登录。首次连接由你核对官网、账号、客户端、短码和授权范围。短码不符立即停止。不要向聊天发送密码、验证码或令牌。只使用你指定且有权使用的素材。

首次进入后台或升级后，请本人阅读并签署现行《Achoo Engine 用户服务及素材授权协议》和站内处理方清单。未签可查旧单，不上传制作素材、不占点。签署后请明确继续。明确要求制作且条件齐全时直接计点，首单和返工也不再逐单询问。讨论、询价、上传、试取景都不会下单。

新连接默认每天 30 测试点，视频质量为均衡。说“打开个人设置”可在当前聊天里查看。要修改时请本人在后台操作，可以说“去官网打开个人设置”。每天上限可选 0、正整数或不限额。0 停止新增消耗，不限额仍受余额和预算约束。同一连接跨会话、空间和能力合计，按北京时间每天零点更新。调低额度不影响原单。

视频支持快速、均衡和高质量。优先用本条指定的档位，其次用本批指定的档位，最后用连接默认值。普通参考图不裁。首尾帧需要取景时核对画面，完成后按原委托继续。自动化未预设时只暂停需取景的条目。就绪视频整组核价，超额不拆批、不降档。调整后请明确继续。断线时查原单，取片后核对 `Achoo Engine/Outbox`。

## 生图与视频克隆 · 全员内测

Qwen-Image-2.1 原版 BF16 仅供非商用内部研究评估，禁止商用、带货、客户交付和转作克隆关键帧。不得把内测图用于营销。

**静物文生图可选指引**　[离线提纲](plugins/achoo-local/skills/achoo-local/references/image-lite.md) · [完整指引](plugins/achoo-local/skills/achoo-local/references/image.md) · [写作示例](plugins/achoo-local/skills/achoo-local/references/image-examples.md)

一句话能说清就照用，定稿不改。需要起草时，可以按实物把孔槽数量和相对大小说清楚。未知的商品细节先核实，成图仍要检查。写稿不产生制作订单。

**生图**按文字或有权使用的参考图一次制作 1–4 张，按合格交付每张 1 测试点。**视频克隆**按单一主角的原片时长每 10 秒 1 测试点，不足一段按一段，最多 6 点。

**Powered by Viggle Remake · Powered by MiniMax H3**　使用前，先向本人提供[完整许可（含 AUP）](plugins/achoo-local/skills/achoo-local/licenses/viggle/LICENSE)和[署名说明](plugins/achoo-local/skills/achoo-local/licenses/viggle/NOTICE)。须核实本人已接受条款并符合适用范围，未核实时停止。同版许可已核实且适用范围未变时不重复询问。首次核实缺失时只说明缺少的依据，不能用 Agent 回复代签。许可地域不包括欧盟、英国、韩国和美国。禁止侵权、冒充和虚假代言，须保留合成标识。不得用模型及其结果改进 MiniMax H3 及其衍生模型以外的其他 AI 模型。完整限制以随附许可为准。

**普通素材怎样换人**　请在本机连接指定 Inbox 内的原片和人物照，或提供本连接已登记的素材号。克隆不再通过网页上传。明确委托且条件齐全时直接受理，缺件只提示补充。仅限非商用内部研究评估。使用有权处理的原片和单一主角照，自有工厂制作关键帧、逐镜核图并合成，保留商品与原声，不换物、不换声、不外发。只有原账号同组素材与说明已单独核准的关键帧才能在原范围复用。不能满足指定方式、核图未通过或供应商拒绝时停止，不改道。

**处理范围与投诉**　本人可在成员后台查阅《Achoo Engine 用户服务及素材授权协议》、适用处理范围和投诉方式。协议未涵盖或依法另需同意而尚未取得的处理不开放。

只有已开放杭州存储、已签署对应协议且获准的连接才按原申请直传。新选择的素材和工厂成果保存在杭州，新加坡负责订单和交付核对。原单继续使用原位置和版本。待核对时请保留原单号，勿再次制作。请在订单显示的截止时间前保存成果。到期清理不影响已保存的个人副本，重复取件不延长期限。

升级到 2.3.0 请更新完整插件包并重载当前宿主。旧服务或不兼容的客户端只查原单，旧确认按钮不再有效。原连接沿用原权限，在途订单不重发。

正式包在宿主允许时核验同一兼容线的 2.3.x 签名更新，下次启动生效。将 `ACHOO_LOCAL_NO_UPDATE` 设为 `1` 并重启可回到随包运行时。技能、清单和启动器随原渠道升级，新增权限需本人同意。整体回退时保持关闭更新，仅使用能读取现行记录的兼容版本和已核对的配置备份。无法继续访问原单时停止操作，避免重复制作。

</details>
