# H3 写作示例

按素材用途选例子。01–06 不用录音，按图片用途选格式。07–09 演示录音用途和写法。快速 G20、均衡 A0、高质量 D20 均按当次 `reference_audio` 的 `tiers`、工具支持和账号权限选用。快速档可用时，提醒用户节奏还原不稳，可能漏响或多响，尊重用户选择，不擅自换档。这些示例表达创作目标，不能当作模型原厂承诺。实际写作时，按用户给出的素材和要求替换例中假设。每段代码块是一份独立的 `prompt`。标题、图号说明、规格、围栏和中文预览留在稿外。所有例子均按 24 帧/秒编排。

**先看 02 和 05。** 同一张师傅照片，要求“从这里开始”就延续她手上的动作，要求“换地方，还是她”就只保留约定特征。换场景无需把原工作间也带去。没有第二张灯笼图，就不能编造 `<Picture 2>`。

## 01　纯文字 · 扑了个空

**用户想看**　小狐狸扑进雪堆，探头时鼻尖沾着雪。只留风声和踩雪声。

**用图与规格**　无图。均衡，T2VA，124 帧，约 5.17 秒。

**给用户看**　贴着雪面拍全身。小狐狸压低身子跃起，前爪陷进雪堆，尾巴最后落下。等半拍，黑鼻尖顶着一小团白雪冒出来。

```text
integrated_multimodal_description: [Shot 1] Naturalistic wildlife footage in soft winter morning light. A low, medium-wide side view holds a small red fox on the left and a mound of loose snow on the right. There is room above its ears for the jump. The fox tips its head toward the mound, folds its hind legs and springs forward in a short arc. The camera pans a little to the right at the speed of the leap. The front paws break the crust with a muffled crunch. Its muzzle sinks into the powder, the snow dents under its chest and its white-tipped tail swings down last. The camera settles. For a beat only the ears stick out. The fox braces its paws and lifts its head through the same dent. A clump of snow rests on the tip of its black nose as it blinks.

overall_soundscape: A light wind moves steadily across the field. The dry crunch of paws on the crust gives way to a soft shuffle in deep snow.

non_diegetic_music: N/A
```

**写法**　把“灵动、好笑”落在尾巴晚落和半拍停顿上。机位容得下起跳和落地，笑点出现在最后。

## 02　固定首帧 · 灯笼师傅收口

**用户想看**　从照片接着拍。她压好纸带，抬头对我说“这一盏，留给你。”

**用图与规格**　工作间照片登记为 `first`，即 `<Picture 1>`。高质量，I2VA，124 帧，约 5.17 秒。

**给用户看**　沿用窗边构图，桌上的竹圈留在画面下方。她按平纸带才抬头，直视镜头说完原话，指尖还扶着接缝。

```text
For the target video, at 0.00 seconds into the target video, <Picture 1> (from [Shot 1]) is fully referenced.

integrated_multimodal_description: [Shot 1] Intimate live-action workshop footage. Start exactly in the framing of <Picture 1>. The adult lantern maker with straight bangs, a small gap in her left eyebrow and a low bun sits at the wooden bench in her blue-gray apron. Window light from the right falls across her hands and face. Her left fingers steady the bamboo ring while her right thumb is already pressing a narrow strip of red paper onto the rim. The camera stays still. She smooths the last wrinkle with one short stroke of her thumb. The paper lies flat and stays in place. Keeping her fingertips on the seam, she raises her head and meets the lens. In a soft, low voice at an easy pace, the lantern maker (S1) says, <d>[Chinese] 这一盏，留给你。</d> Her lips follow the words and close into a small smile. The bamboo ring remains visible below her chin.

overall_soundscape: The room is quiet with a faint breeze at the window. A short papery rasp subsides before she speaks.

non_diegetic_music: N/A
```

**写法**　从已经接触的指尖开始，省掉“拿起纸带、搬过竹圈”。台词只写一次，嘴形和停顿有空间。

## 03　只固定尾帧 · 初晴书店

**用户想看**　以我给的店面照收尾。帘子升起，最后看清“初晴书店”。整条完全静音。

**用图与规格**　店面照仅登记为 `last`。快速，L2VA，124 帧，约 5.17 秒。只有一张图，尾图就是图 1。

**给用户看**　正面固定机位。帆布帘从下往上卷，先露出门把手，再露出玻璃上的店名。帘边停稳，落到指定照片的构图。

```text
How the reference pictures align with the target video — <Picture 1> (from [Shot 1]) aligns with the 5.17-second mark of the target video.

integrated_multimodal_description: [Shot 1] A quiet, photorealistic street view in clear morning light. The camera faces the bookstore door squarely from across the pavement and holds still. At first a cream canvas blind covers the glass down to the sill. Its wooden lower rail rises steadily, revealing a brass handle, a band of clear glass and then the four painted characters "初晴书店" across the upper pane. The rail slows as the blind rolls into the narrow housing above the door. A slight tremor at one corner settles. Hold on the unobstructed entrance, with the lettering, the door frame and the paving stones aligned to the final view in <Picture 1>. The entire clip is silent.

overall_soundscape: N/A

non_diegetic_music: N/A
```

**写法**　先确定最终画面，再倒推能到达它的合理起点。可见文字需核对成片，无法承诺逐字无误。绝对静音也需核验成片。全静音才在这里同时写两个 `N/A`。

## 04　固定首尾 · 盒中的指南针

**用户想看**　用两张照片把桌上合着的木盒打开，露出指南针。一镜到底，配一点轻音乐。

**用图与规格**　合盖照 `first` 为图 1，开盖照 `last` 为图 2。两张照片的机位、木纹和背部铰链一致。均衡，FL2VA，192 帧，8.00 秒。

**给用户看**　一只手托起盒盖，后侧铰链转开，光线逐渐照到黄铜表圈。手退出，指针轻摆后停住，最后对齐开盖照。

```text
How the reference pictures align with the target video — Picture 1 (from Shot 1) aligns with the 0.00-second mark of the target video; Picture 2 (from Shot 1) aligns with the 8.00-second mark of the target video.

integrated_multimodal_description: [Shot 1] A live-action tabletop close-up in warm side light. The opening matches Picture 1, with a closed walnut box centered on dark linen. The camera holds the same slightly elevated three-quarter view throughout. A hand enters from the right, cups the front lip of the lid and lifts it slowly. The lid rotates around its two rear hinges while the base stays planted on the linen. The narrowing shadow slides off a brass compass bezel and then off the ivory dial. The hinges reach their stop with a light click. The fingers release the lid and withdraw along the right edge. A tiny vibration makes the needle quiver, then settle. Hold the open lid at the angle shown in Picture 2, with the whole compass face visible and the original wood grain aligned to the final frame.

overall_soundscape: A faint cloth rustle accompanies the hand. The short creak of two hinges ends in a small wooden click.

non_diegetic_music: A slow fingerpicked guitar plays three widely spaced notes. The last note fades gently as the needle steadies.
```

**写法**　交代支点、固定部位和遮挡如何消失。两张照片可以属于同一镜，首行两处都是 `Shot 1`。

## 05　人物与物件参考 · 河边亮灯

**用户想看**　还是工作间里那位师傅，穿深绿外套去河边。拉亮第二张照片里的红灯笼，切近景看她的反应。她的画外音说“天还没黑呢。”

**用图与规格**　依次登记两张 `reference`。图 1 是例 02 的工作间照，只取师傅面貌和发式。图 2 是成品照，只取灯笼。快速，Ref2VA，192 帧，8.00 秒。

**给用户看**　暮色河边，师傅拉了一下灯底的短绳，灯笼亮起来。灯还在轻摆时切近景，暖光掠过她的脸。她没开口，旁白说出原话。

```text
subject_definitions:
<Subject 1> is the adult lantern maker from <Picture 1>, identified by her straight bangs, low bun and a small gap in her left eyebrow.
<Subject 2> is the finished round red paper lantern from <Picture 2>, with narrow bamboo ribs, a curved black handle and a short pull cord below the base.

summary:
[reference generation] At dusk by a river, <Subject 1> wears a dark green coat and switches on <Subject 2>. A cut follows the glow from the paper to her face as we hear her private thought.

retention_analysis:
<Subject 1> (appears in [Shot 1], [Shot 2]): fully_preserved - her facial features and hairstyle stay the same in both views.
<Subject 2> (appears in [Shot 1], [Shot 2]): fully_preserved - the red paper, round profile, ribs, handle and cord stay consistent as the light changes.

detailed_description:
Live-action portrait photography at blue hour. Cool skylight on the river contrasts with the warm bulb inside the lantern.
[Shot 1] A steady waist-up view frames <Subject 1> on the left beside a low stone embankment. Her straight bangs sit just above her brows, and her dark hair gathers into a low bun. A dark green coat falls loosely over her shoulders. Behind her, the opposite bank is a soft horizontal line above the rippling water. She faces slightly toward screen right. Her raised left hand holds the black handle of <Subject 2> out from her body on the right side of the frame. The unlit paper looks deep red in the fading daylight. The thin bamboo ribs leave shallow grooves across its surface. The bottom cord hangs clear of her sleeve. The camera holds both the knot and her fingertips in clear view. Watching the cord, she catches the small knot between her right thumb and forefinger. She draws it straight down a few centimeters. The cord goes taut, the switch clicks once and a warm glow spreads through the paper. She lets go. The knot springs back and the lantern swings a little toward her coat. A narrow orange reflection wavers on the water below it.
[Shot 2] At 00:04.000, the camera cuts to an eye-level close-up from the same side of the river path. The edge of <Subject 2> continues its inward swing at the lower right of the frame, slightly out of focus. Its movement carries an amber patch up the left cheek of <Subject 1>. Her eyes track the light. The slight gap in her left eyebrow is visible as she raises her brow. In a low, unhurried voice, <Subject 1> (S1) says in an off-screen voiceover: <d>[Chinese] 天还没黑呢。</d> Her lips remain completely closed. The river continues moving behind her in soft blue bands. She looks up from the lamp toward the remaining daylight over the far bank. The corners of her mouth lift just a little, her lips still together. The swing loses momentum. The amber reflection settles on her cheek and the camera holds her gaze through the end of the shot.

overall_soundscape:
Water laps quietly against the stone bank throughout both shots. Wind brushes through the reeds and lifts the edge of the coat.

non_diegetic_music:
N/A
```

**写法**　同一个人换外套和环境，保留范围只写面貌和发式。切镜前后灯的方向、人物视线、河水声连续。师傅的画外音同时标出主体和发声编号，画内嘴唇闭合。两张来源图都不用单列为起始帧。切点写明拍摄意图，能否切准要看成片。

## 06　同一件物品的两张参考图，另有首尾帧 · 蓝釉壶倒茶

**用户想看**　按给的俯拍首尾构图，用这把壶给杯子倒茶。一个镜头，只听现场声。

**用图与规格**　两张 `reference` 依次提供同一把壶的侧面和顶部。另有 `first` 与 `last` 分别固定开头和结尾。高质量，Ref2VA 加首尾约束，192 帧，8.00 秒。实收四张图，只有两张普通参考图参与编号。

**给用户看**　开场时空杯在左，壶在右，手已握住壶柄。壶嘴移到杯沿上方，茶水入杯。壶扶正后落回软木垫，手松开，茶面涟漪渐平。

```text
subject_definitions:
<Subject 1> is one small blue-glazed teapot. <Picture 1> shows its squat body, short curved spout and loop handle. <Picture 2> shows the same pot from above, with a flat fitted lid and a cream crescent beside the knob.

summary:
[keyframe completion + reference generation] A hand pours tea from <Subject 1> into a white cup. The supplied opening and closing frames fix the arrangement before and after the pour. The two reference views define the same teapot throughout.

retention_analysis:
<Subject 1> (appears in [Shot 1]): fully_preserved - the squat blue body, short spout, handle, lid and cream crescent retain their proportions and positions relative to one another.

detailed_description:
A single overhead product shot in diffuse window light, with natural color and soft contact shadows on a pale ash table.
[Shot 1] Begin with the supplied opening frame. A white cup sits empty on the left. Its small handle points toward the bottom of the frame. The cup stays in the same place for the whole shot. On the right, <Subject 1> rests on a round cork mat with its spout pointing left. The cream crescent on the lid catches a thin highlight. A right hand already holds the loop handle, thumb resting on the lid tab. The camera stays directly above the table. At first a narrow shadow joins the base of the pot to the mat. As the hand begins to lift, a fine band of cork becomes visible beneath the base. The hand lifts the pot clear of the cork and moves it left until the spout is just inside the near rim of the cup. The wrist tilts the pot gradually, keeping the lid seated. A bright reflection moves from the rounded shoulder toward the short spout. The spout hovers just above the rim, leaving a small visible gap between blue glaze and white porcelain. A narrow amber stream hits the bottom of the cup with a hollow patter. The stream thickens and the rising tea curls around the white inner wall. As the tea reaches the level shown in the supplied closing frame, the wrist rolls back. The stream narrows to one last drop. A small ring travels outward across the surface. The hand pauses with the spout over the cup until the surface catches the pale reflection of the window again. Now upright, the pot moves back to the right and descends slowly. The first soft tap marks the instant its base touches the center of the cork mat. Only after the weight has settled do the fingers open. The hand slips out to the right. The highlight returns to the cream crescent. The tea settles as the cup, pot and mat come to rest in the exact arrangement of the supplied closing frame.

overall_soundscape:
The room has a faint, steady air sound. The quiet sound of pouring gives way to one soft tap on cork.

non_diegetic_music:
N/A
```

**写法**　同一把壶的两种视角只定义一个主体。开头和结尾由额外帧图约束，正文不虚构图 3 或图 4。若首图已握壶、尾图无人手，要写清松手和退出方向。

## 07　整轨复用 · 灯跟着录音亮

**用户想看**　照图里这台提示器拍，整条用我给的铃声录音。响就亮，安静就熄，不要添音乐或其他声音。

**素材与规格**　1 张普通参考图，提供奶白机身和中央琥珀灯。1 份与成片时长相符的 PCM16 WAV，含开头、间隙和结尾的静音。图和音频分别从 1 编号。124 帧，约 5.17 秒。没有单独指定首尾帧。

**给用户看**　固定拍提示器正面，尽量保留录音里的起音、余响和停顿，让灯随铃声渐暗，最后停在熄灯的画面。原声还原度需要试听确认。

```text
subject_definitions:
<Subject 1> is the cream electronic chime in <Picture 1>, with a rounded rectangular case and a circular amber indicator in the center of its front panel.
<Audio 1> is the complete original recording of the chime, including the quiet intervals.

summary:
[reference generation + audio reuse] A steady close shot shows <Subject 1> lighting up in time with its own sound. The entire recording in <Audio 1> plays once as the complete soundtrack.

retention_analysis:
<Subject 1> (appears in [Shot 1]): fully_preserved - The cream case, rounded corners, front proportions and central amber lens retain their appearance.
<Audio 1>: fully_copy - The entire original signal supplies the final soundtrack, preserving the pitch, timing, duration and decay of every sound and the silence between sounds.

detailed_description:
A clean studio product shot uses a restrained palette of deep navy, warm cream and amber. Soft frontal light reveals the shape of the case while keeping the surface of the indicator easy to see.
[Shot 1] The camera looks straight at <Subject 1>, a small electronic chime with a smooth cream case and rounded corners. Its face sits square to the lens against a plain navy background. The whole outline is visible with space around every edge. The round amber indicator occupies the center of the face. In the opening quiet its surface has a muted honey color, with a small reflection along the upper rim. The camera holds this framing and focus throughout the shot.

The complete signal from <Audio 1> plays from the beginning of the shot at its original speed. The sound comes directly from <Subject 1>. The tone has the exact pitch and tonal color of the recording, with the same clear onset and the same ringing tail. Its first audible attack coincides with the amber lens lighting up from within. Light spreads evenly across the circular surface, bringing out a translucent golden center and a darker edge. A faint warm reflection falls on the cream panel immediately around the lens. The rest of the case stays still and the background holds its original shade.

As the sound rings out, the light follows the audible envelope. The center is brightest at the attack and gradually loses intensity as the tone decays. When the sound dies away, the glass settles back to its unlit honey color. The quiet interval remains visible as a steady hold on the resting indicator. Each new attack in the recording produces a distinct fresh pulse in that same lens. The spacing of the pulses follows the natural gaps in the original recording. Each glow lasts for the sound that produced it. The circular outline stays sharply defined through every change in brightness.

The last audible tone trails away at its own pace. The amber light fades with it, and the small reflection on the surrounding panel disappears. The final quiet portion of the recording plays over the stationary chime. The shot ends with the unlit lens still clearly visible in the soft studio light.

overall_soundscape:
The complete audio from <Audio 1> is copied unchanged as the sole sound in the scene, from the opening silence through the final decay and trailing silence.

non_diegetic_music:
N/A
```

**写法**　`fully_copy` 只用于一整份录音充当全部最终声音。想在铃声下加雨声时，改用 `partially_copy`，并把新声层写清。复用是目标。需精确保留原波形时，应另行核对原声和后期处理需求。

## 08　借音色和风格 · 让提示器另奏一段

**用户想看**　同一台提示器。保留样音的音色、起音和余韵，换成均匀的新节奏，不使用录音原声。

**素材与规格**　同例 07 的普通图与 1 段铃声样音，124 帧，约 5.17 秒。

**给用户看**　目标是借铃声的质感，换成均匀的节奏，让灯随新声闪动。音色能保留多少、节奏能否换掉，都要听成片确认。

```text
subject_definitions:
<Subject 1> is the cream electronic chime in <Picture 1>, with rounded corners and a circular amber indicator centered on its front panel.
<Audio 1> is the reference for the tonal color, register, attack and ringing quality of the chime.

summary:
[reference generation + audio reference] In a steady close shot, <Subject 1> plays a newly performed, evenly spaced pattern. Its sound takes its timbre and style from <Audio 1>, while the amber indicator follows the new performance.

retention_analysis:
<Subject 1> (appears in [Shot 1]): fully_preserved - Preserve the cream finish, rounded rectangular case and central amber lens.
<Audio 1>: reference - Generate fresh chime sounds with the same characteristic register, balance of overtones, attack texture and decay as the reference. Give them a new regular rhythm independent of the recording. Do not copy the recorded signal.

detailed_description:
A clean studio product shot presents the chime in soft light against a deep navy field. Warm cream and amber stand out against the dark background, with a small steady highlight on the curved surface of the lens.
[Shot 1] The camera looks straight at <Subject 1>, a compact electronic chime with a smooth cream front panel and softly rounded corners. The entire case sits in clear view with space around its edges. The circular amber indicator occupies the center of the panel. In the opening stillness its glass has a muted honey color. The camera holds the same framing and focus as the chime begins to play.

A fresh sequence of electronic chime tones comes directly from <Subject 1>. The performance draws on the sound of <Audio 1> for its distinctive tone color. The body of each new tone sits in the same register as the reference, with a similar balance between the main tone and the finer ringing overtones. The way the sound rises from silence has the same texture as the reference attack. The resonance that follows softens in the same characteristic way as the sound in the reference.

The new performance has a gentle, regular pulse. Equal spaces separate the onsets, giving the sequence a steady pace of its own. Each tone has room to ring out and settle into quiet before the next begins. The amber indicator brightens at the instant the new sound begins, with a warm glow spreading across the circular lens. At the strongest part of the sound a faint reflection appears on the surrounding cream panel. As the resonance diminishes, that reflection recedes and the light softens back to its resting state. The case itself remains still. The even lighting on the background makes each change in the amber center easy to see.

As the last freshly sounded tone fades, the indicator returns to its unlit honey color. The rim stays sharply defined, and the rest of the front panel gradually loses the warm reflected light. The final trace of resonance dies away into silence. The camera keeps the whole device in view for a brief quiet hold, with the small highlight still visible on the glass.

overall_soundscape:
The only audible layer is a newly generated performance by the electronic chime. Its sound character follows <Audio 1> by reference alone. Clear silence separates the ringing tails from the next attacks.

non_diegetic_music:
N/A
```

**写法**　图和录音相同，用户要的声音关系变了。这里用 `audio reference` 和 `reference`，说明借哪些特征、改哪些特征。动作跟随新声，不能同时写“逐拍照搬原音轨”。这是风格意图，不能保证音色一致或完全没有原录音的声音。

## 09　多段顺接 · 最后一段只取开头

**用户想看**　提示器依次响起三段录音。前两段从头播到尾，停顿照留。第三段只听开头那声铃，余响过后安静收尾。

**素材与规格**　同例 07 的普通图。3 份 PCM16 WAV 依次登记，每份 2 秒，参考音频合计 6 秒。第三份开头的铃在 1.17 秒内已响完，目标是略过后续声音。124 帧，成片约 5.17 秒。

**给用户看**　从头到尾不切镜。计划在 2.00 秒接第二段，4.00 秒转入第三段的开头。最后只想留开头那声铃。即使顺序正确，也可能多响一声。若必须只响这一声，请先提供只含目标声、有权使用且符合时长要求的片段。

```text
subject_definitions:
<Subject 1> is the cream electronic chime in <Picture 1>, with rounded corners and a circular amber indicator centered on the front panel.
<Audio 1> supplies the opening portion of the chime soundtrack.
<Audio 2> supplies the middle portion of the same soundtrack.
<Audio 3> supplies the opening ring of its recording for the final portion of the shot.

summary:
[reference generation + audio reuse] A steady product shot shows <Subject 1> glowing in sync with a sequence of original chime recordings. Play <Audio 1> in full, then <Audio 2> in full, then just the opening ring from <Audio 3>.

retention_analysis:
<Subject 1> (appears in [Shot 1]): fully_preserved - Keep the cream case, its rounded profile and the centered amber lens.
<Audio 1>: partially_copy - Copy the whole recording into the opening two seconds of the soundtrack, including its quiet intervals.
<Audio 2>: partially_copy - Copy the whole recording into the next two seconds, preserving its original timing and pauses.
<Audio 3>: partially_copy - Use only the opening ring with its natural onset and decay, starting the recording four seconds into the shot. Keep the rest of the shot silent once this ring fades.

detailed_description:
A clean studio product shot uses a restrained palette of deep navy, warm cream and amber. Soft frontal light reveals the contours of the case and the glass surface of the indicator.
[Shot 1] The camera looks straight at <Subject 1>, a small electronic chime with a smooth cream front and gently rounded corners. The case sits square to the lens against a plain navy background. Its outline is fully visible. The circular amber indicator lies in the middle of the panel, with a small reflection near the upper rim and a translucent honey color when at rest. Framing, exposure and focus stay fixed throughout the shot.

The soundtrack starts with <Audio 1> at its original speed, copied from the very beginning of that recording. The sound seems to come from the chime itself. The amber center lights up at each audible attack. A soft warm glow reaches the cream surface immediately around the rim, then retreats as the ringing dies away. The light follows the actual duration of each sound. During the pauses in the recording the indicator settles back to its resting color. The full opening recording plays through to its end, including any trailing quiet.

At two seconds, <Audio 2> begins at its own starting point. The sound now has the exact tonal character, pitch and spacing of this recording. The light continues to follow the audible signal, picking up the new pattern as it occurs. Every quiet gap in the recording remains audible as silence and visible as a resting lens. The case remains stationary and the camera holds the same view as the recording plays through its final moment.

At four seconds the soundtrack switches cleanly to the beginning of <Audio 3>. Its leading quiet is preserved. The opening ring of this recording sounds clearly with its own attack, pitch and ringing tail. The amber lens brightens with the onset and dims smoothly with the tail. As soon as this ring dies away, the soundtrack settles into silence for the remainder of the shot. The panel stays still, the warm reflection around the lens disappears, and the final frame holds on the unlit indicator.

overall_soundscape:
The sole sound is the chime. The copied recordings play consecutively in the order <Audio 1>, <Audio 2>, then the opening ring of <Audio 3>. Each occupies its own interval with clean joins and the original pauses intact.

non_diegetic_music:
N/A
```

**写法**　三个标签依次对应三份完整输入。前两份虽各自播完，也只占最终音轨的一部分，所以三项均用 `partially_copy`。在同一镜里写目标接点，不额外切镜。第三份按完整 2 秒计，不能把 1.17 秒的短片段单独作为输入，也不擅自裁剪、补静音或改写原件。逐段核听顺序、停顿与末响。精确剪辑需另行处理。
