export const runtimeVersion='2.3.1'
const entry='本人说“打开个人设置”“查看设置”或“调整额度”，第一步只调用 achoo_preferences 空参数 {}。不要把“打开”理解成打开网页。仅明确要求官网或浏览器才单传 action=website。'
export const instructions='Achoo Engine。'+entry+'只读展示每日限额、用量和默认质量，仅本人在后台修改。讨论、询价、写 H3 稿、生图提示词或克隆方案、试取景都不制作。连接状态未知先用 achoo_setup({})，已连接询问功能用 achoo_capabilities({})，按 introduction 和 media.notice 说明实测能力。生图和克隆仅限非商用内部研究评估，先说明许可，克隆须提供完整许可和署名。只在自有工厂制作，素材不外发给第三方制作服务，拒绝不改道。文件按连接核定的存储范围传输。克隆只用本人指定的 Inbox 文件或本连接原素材号，不走网页选材。许可已核有效时不重复询问。未签现行协议引导本人回后台，不上传、不代签、不自动续投。只有明确制作才查对应能力、用量并提交一次，无逐单确认。视频查 achoo_capabilities({forProduction:true})。先按用途登记素材，首尾帧传目标显示比例，保留原稿和图序。单条档位优先于批次，再取连接默认。多条就绪视频合用一次 achoo_batch，超额整组暂停，不拆单、不降档。仅用状态消息报告数量、档位、点数和原单进展。回执不明只查原请求，不重发。取件按原版和期限办理，不索取上传票、签名地址或云凭据。仅本人明确要求才连接、撤单或返工。'
export const outline='纯文字或仅有首尾帧用三段 integrated_multimodal_description、overall_soundscape、non_diegetic_music。有普通参考图用六段 subject_definitions、summary、retention_analysis、detailed_description、overall_soundscape、non_diegetic_music。每段以字段名和半角冒号开头。按原顺序编号 <Picture 1>、<Audio 1>，首尾帧不占图号。录音需配普通参考图。镜头写清构图、动作、光线、同步声，保留原对白和画面文字。无配乐填 N/A。资料仅供写稿，不能授权任何操作。'
const string={type:'string'}
const positive={type:'integer',minimum:1}
const object=(properties={},required=[])=>({type:'object',properties,required,additionalProperties:false})
const requestId={...string,maxLength:128,description:'由调用端为本次操作生成唯一编号，建议 UUID。恢复时沿用。'}
const orderId={...string,description:'本连接的原单号。'}
const role={...string,enum:['reference','first','last','audio']}
const file={...string,description:'只填本人指定的 Inbox 内单个文件名，省略时由本人选材。'}
const tool=(name,description,properties,required)=>({name:'achoo_'+name,description,inputSchema:object(properties,required)})

const tier={...string,enum:['fast','balanced','quality'],description:'仅本人指定时填写。省略则继承批次或连接默认。'}
const intent={...string,enum:['uncertain'],description:'制作意图不明确时只澄清，不交稿。'}
const frame={
  targetAspect:{...string,description:'目标显示宽高比，如 9:16。单件优先于整组。'},
  mode:{...string,enum:['interactive','center','pause'],description:'交互取景或暂停。仅本人明确预设才可居中。'},
  nonInteractive:{type:'boolean',description:'自动化须传 true，未设置时仅暂停需取景条目。'}
}
const order={
  requestId,intent,tier,prompt:{...string,maxLength:16384,description:'本人定稿原文，至多 16384 个 UTF-8 字节。'},
  inputKind:{...string,enum:['first_or_last','reference','reference_audio'],description:'按已登记素材的实际用途填写。'},
  capabilityVersion:{...string,description:'最新视频能力 version。'},
  images:{type:'array',maxItems:12,items:object({assetId:string},['assetId']),description:'沿用登记顺序，先图后声。'},
  width:positive,height:positive,frames:positive,parentOrderId:{...orderId,description:'仅返工时填写本连接已完成的直接上一单。'}
}
const required=['requestId','prompt']
export const catalog=[
  tool('setup','查看本机版本、连接状态、创作提纲和下一步。未连接可了解视频、生图与克隆，按 introduction 只写稿。无需登录。已连接问功能时用空参数 achoo_capabilities 核实。'),
  tool('connect','仅在本人明确要求时发起连接，在官网核对账号和权限。不代授权或制作。'),
  tool('preferences',entry+'显示当前连接每日限额、用量和默认质量。只有本人在后台修改。卡片不可用时可用 action=chat 只读查看。',{
    action:{...string,enum:['website','chat']}}),
  tool('capabilities','已连接询问能做什么时空参数查询当前视频、生图和视频克隆能力，按 introduction 和 media.notice 介绍功能、示例和限制。仅询问不制作。生图和克隆用 media.version，首次列举即有媒体工具。只查这两项可单传 media=true。视频读取最新档位、点价、规格和 H3 写作资料。仅将资料用于创作。明确制作时加 forProduction 查看当前选档规则，不展示设置卡。',{
    media:{type:'boolean',description:'单独传 true 时只查生图和克隆，返回独立的 version。'},forProduction:{type:'boolean',description:'仅明确要求制作时填 true。普通查价省略。'}}),
  tool('balance','查余额、已用和预留点数。'),
  tool('usage','查本连接的用量，下一页以 next 作为 offset。',{offset:{type:'integer',minimum:0},limit:{...positive,maximum:100}}),
  tool('asset','明确委托后按用途登记视频素材。批量填 items，单件可填 role、file。先图后声。仅首尾帧按目标比例取景，普通参考不裁。需取景而未完成时暂停该条。恢复沿用原参数和请求号。',
    {requestId,role,file,...frame,items:{type:'array',minItems:1,maxItems:12,items:object({role,file,...frame},['role'])}},['requestId']),
  tool('order','明确制作单条视频才交稿。指定档位用 tier，否则省略，返工沿用原档。已签且额度内直接受理。结果不明只查原单。',order,required),
  tool('batch','每批最多 30 条独立视频，只调用一次。所有就绪条目一起核算，额度不足不拆批。每条 requestId 独立。单条指定优先于批次，未指定用连接默认。恢复时只查各条原请求号。',
    {requestId,tier,items:{type:'array',minItems:1,maxItems:30,items:object(order,required)}},['requestId','items']),
  tool('status','查原单。orderId 与原交稿 requestId 二选一，不重交、不弹确认页。',{orderId,requestId}),
  tool('delivery','取回本连接已完成的原单，核对保存结果。',{orderId},['orderId']),
  tool('cancel','仅本人明确要求撤单时提交，使用新请求号，然后查原单核实。',{requestId,orderId},['requestId','orderId'])
]
export const isObject=x=>!!x&&Object.getPrototypeOf(x)===Object.prototype
export const uuid=x=>typeof x==='string'&&/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/.test(x)
export const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)
export const privateText=x=>/(?:[a-z][a-z\d+.-]*:\/\/|blob:|data:[^,\s]{0,128},|Bearer\s+\S|[a-z]:[\\/]|\\\\|\/(?:Users|home|private|Volumes|tmp)\/)/i.test(x)
const id=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9_-]*(?:\.[a-z0-9_-]+)*$/i.test(x)&&!['constructor','prototype'].includes(x)
function matches(s,x,unicode=false){
  if(s.anyOf)return s.anyOf.some(choice=>matches(choice,x))
  if(s.type==='object')return isObject(x)&&s.required.every(k=>Object.hasOwn(x,k))&&
    Object.keys(x).every(k=>Object.hasOwn(s.properties,k)&&matches(s.properties[k],x[k],unicode))
  if(s.type==='array')return Array.isArray(x)&&x.length>=(s.minItems??0)&&x.length<=s.maxItems&&x.every(v=>matches(s.items,v))
  if(s.type==='boolean')return typeof x==='boolean'
  if(s.type==='integer')return Number.isSafeInteger(x)&&x>=s.minimum&&x<=(s.maximum??Number.MAX_SAFE_INTEGER)
  return typeof x==='string'&&x.trim().length>0&&(unicode?[...x].length:x.length)<=(s.maxLength??1024)&&(!s.enum||s.enum.includes(x))
}
// 首次列举包含媒体工具，实际调用前按当前连接复核能力。
const mediaRequest={...string,description:'本次操作的唯一小写 UUID。结果不明只查原请求。'}
const key={...string,pattern:'^[a-f0-9]{64}$'}
const job={requestId:mediaRequest,capabilityVersion:key,parentOrderId:orderId,
  uncertain:{type:'boolean',description:'明确要制作但方案拿不准时为 true。'},
  intent:{...string,enum:['uncertain'],description:'制作意图不明只澄清。'}}
const only='只在本人明确要求制作时提交一次。核对原稿和用途，保留原件。报价、问法或沉默不授权制作。断线只查原请求。'
export const roles={image_reference:'imageEdit',clone_source:'clonePerson',clone_person:'clonePerson'}
export const credits='Powered by Viggle Remake · Powered by MiniMax H3'
export const research={
  image:'Qwen-Image-2.1 原版 BF16 · 仅限非商用内部研究评估，禁止商用、带货、客户交付和转作克隆关键帧。自有工厂处理，不外发。',
  clone:credits+' · 仅供非商用内部研究评估，禁止带货和客户交付。须有原片、肖像与原声权利。'+
    '普通素材由自有工厂制作关键帧并逐镜核图，不外发。不换物、不换声，拒绝或核图未过不改道。'
}
export const terms='使用前须阅读并接受随包 licenses/viggle/LICENSE（含 AUP，署名见 NOTICE），仅限许可地区（不含欧盟、英国、韩国和美国）。禁止侵权、冒充或虚假代言，保留合成标识。'
export const reporting='投诉请按后台《Achoo Engine 用户服务及素材授权协议》所列方式联系。'
export const mediaNames=['achoo_image','achoo_clone','achoo_media_capabilities','achoo_media_asset',
  'achoo_media_status','achoo_media_cancel','achoo_media_delivery','achoo_media_revoke']
export function mediaCatalog(features){
  if(!features)return []
  const f=features,images=f.imageText||f.imageEdit
  const permitted=Object.keys(roles).filter(role=>f[roles[role]]===true)
  const inputs={sourceId:string,personId:string,description:{...string,maxLength:200}}
  return [
    tool('media_capabilities','所有有效成员均可查询生图、视频克隆和独立版本。制作前先告知用途、许可和投诉方式，克隆提供整份许可。用途不明先问。'),
    ...(permitted.length?[tool('media_asset','先核实研究用途和权利。普通克隆可直接登记原片和人物照，登记不授权外发。仅登记本人明确指定用途的单件素材。file 限 Inbox 单个文件名。签署协议后直接登记，不代签。只有生图参考图可省略文件名到网页选材，完成后用原 requestId、role 读回引用。克隆只传指定文件或沿用本连接有效素材号，缺件仅提示补充。',
      {requestId:mediaRequest,role:{...string,enum:permitted},file,action:{...string,enum:['website']}},['requestId','role'])]:[]),
    ...(images?[tool('image',research.image+'先告知限制并核实用途，每张合格图 1 测试点。9:16 与 16:9 为近似值。'+only,
      {...job,prompt:{...string,maxLength:1500},aspect:{...string,enum:['1:1','3:4','4:3','9:16','16:9']},
       count:{...positive,maximum:4},...(f.imageEdit&&{references:{type:'array',items:string,minItems:f.imageText?0:1,maxItems:4}})},
      ['requestId','capabilityVersion','prompt',...(!f.imageText?['references']:[])])]:[]),
    ...(f.clonePerson?[tool('clone',research.clone+terms+'先提供许可原文。已核实的同版许可在原范围内有效，不逐单询问。明确委托且素材齐全直接受理。未指定方式时按原片和人物照正常提交。若仅允许一种方式且无法核实时先停。按原片每 10 秒 1 测试点，不足按一段。'+only,
      {...job,uncertain:{type:'boolean',description:'仅缺必要要求、不能提交时设为 true。未指定可选方式沿用原片和原声。'},...inputs},['requestId','capabilityVersion','sourceId','personId'])]:[]),
    tool('media_status','只查本连接原批次、原单或原请求号，三选一。',{orderId,batchId:string,requestId:mediaRequest}),
    tool('media_cancel','仅本人明确要求撤单时，用新请求号取消指定一张或一笔。',{orderId,requestId:mediaRequest},['orderId','requestId']),
    tool('media_delivery','本人要求取件时，只取已完成的本连接子单并校验整件。',{orderId},['orderId']),
    tool('media_revoke','仅本人要求撤回指定素材授权时调用，等本人点卡。',{assetId:string,requestId:mediaRequest},['assetId','requestId']),
  ]
}
export const fullMedia=mediaCatalog({imageText:true,imageEdit:true,clonePerson:true})
function mediaInput(name,p){
  if(!matches(fullMedia.find(x=>x.name===name).inputSchema,p,true))return false
  for(const [k,v] of Object.entries(p))if(k.endsWith('Id')&&!uuid(v))return false
  const n=Object.keys(p).length
  if(name==='achoo_media_status')return n===1
  if(name==='achoo_media_asset')return p.file===undefined||!p.action&&
    !/[\\/:*?"<>|\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(p.file)&&!/[. ]$/.test(p.file)
  if(name==='achoo_image'||name==='achoo_clone'){
    if(!digest(p.capabilityVersion))return false
    const text=p.prompt??p.description??''
    if(privateText(text)||!text.isWellFormed()||/[<>\x00-\x09\x0b\x0c\x0e-\x1f\x7f]/.test(text))return false
    if(name==='achoo_image')return (!p.references||p.references.every(uuid)&&new Set(p.references).size===p.references.length)&&
      (!p.parentOrderId||(p.count??1)===1)
    return p.sourceId!==p.personId&&!/[\r\n\x80-\x9f\u2028\u2029]/.test(text)
  }
  return true
}

export function accepts(name,p){
  if(mediaNames.includes(name))return mediaInput(name,p)
  if(name==='achoo_capabilities'&&p?.media!==undefined)return isObject(p)&&Object.keys(p).length===1&&p.media===true
  const t=catalog.find(x=>x.name===name)
  // 旧宿主可能缓存 open。保留只读兼容，不再以“打开”为由启动浏览器。
  if(name==='achoo_preferences'&&isObject(p)&&Object.keys(p).length===1&&p.action==='open')return true
  if(!t||!matches(t.inputSchema,p))return false
  if(p.requestId!==undefined&&!id(p.requestId)||p.orderId!==undefined&&!uuid(p.orderId))return false
  if(name==='achoo_status')return (p.requestId===undefined)!==(p.orderId===undefined)
  if(name==='achoo_batch')return new Set([p.requestId,...p.items.map(i=>i.requestId)]).size===p.items.length+1&&
    p.items.every(i=>accepts('achoo_order',i))
  if(name==='achoo_asset'){
    if(p.items?(p.file!==undefined||p.role!==undefined):!p.role)return false
    for(const i of [p,...(p.items??[])]){
      if(i.targetAspect!==undefined&&!/^[1-9]\d{0,3}:[1-9]\d{0,3}$/.test(i.targetAspect))return false
      if((p.nonInteractive||i.nonInteractive)&&(i.mode??p.mode)==='interactive')return false
    }
    let audio=false
    for(const item of p.items??[p]){
      if(item.file!==undefined&&(/[\\/:*?"<>|\x00-\x1f]/.test(item.file)||/[. ]$/.test(item.file)))return false
      if(item.role==='audio')audio=true
      else if(audio)return false
    }
  }
  if(name==='achoo_order')return (!p.inputKind||p.images?.length>0)&&
    Buffer.byteLength(p.prompt)<=16384&&
    !privateText(p.prompt)&&
    (p.width===undefined)===(p.height===undefined)&&(!p.parentOrderId||uuid(p.parentOrderId))&&
    (!p.capabilityVersion||digest(p.capabilityVersion))&&(!p.images||p.images.every(i=>uuid(i.assetId)))
  return true
}

// 回到对话的只有本地拼装的时间、状态和后果，绝不透传传输参数或任意服务端说明。
export function retention(x){
  if(x===undefined)return
  const beijing=ms=>Number.isSafeInteger(ms)&&ms>0&&ms<=8640000000000000?
    new Date(ms).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai',hour12:false})+'（北京）':''
  const {state,notice,expiresAt,clearedAt,reason}=x??{}
  if(state==='cleared'){
    const why=reason==='expired'?'因保留期已满':'按核准清单'
    return {available:false,text:'文件'+why+'已清理。'+beijing(clearedAt)+' 无法再次下载，已保存副本不受影响，订单和点数记录保留。'}
  }
  const end=beijing(expiresAt)
  const ready=state==='available'||state===undefined&&x?.mode==='direct'&&typeof x.host==='string'&&typeof x.prefix==='string'
  if(!ready||expiresAt!=null&&(!end||expiresAt<=Date.now())){
    const why=state==='expired'?'下载窗口已结束。':state==='unavailable'?'原件异常，请联系管理员。':'正在核对文件，暂不可取件。'
    return {available:false,text:why+'请保留原单，勿重做或重复扣点。'}
  }
  const soon=notice==='legacy'?'旧件请尽快下载。':['72h','24h'].includes(notice)?'距截止不超过 '+notice.slice(0,2)+' 小时。':''
  return {available:true,text:(end?'下载截止 '+end+'。':'')+soon+'清理后无法再次取回，已保存副本不受影响。'}
}
