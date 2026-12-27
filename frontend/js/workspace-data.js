/* 工作台扩展数据：承接首页 window.LENSPIN_DATA，
   提供联合选点候选、双向量光影、300m 剧组后勤、AI 分镜参考卡、对标风格画像、剧播后打卡闭环与 Spatial Trace。 */
window.LENSPIN_WORKSPACE = {
  cityPresets: [
    {
      id: "shanghai",
      label: "上海 · 外滩晨昏",
      title: "外滩晨昏",
      city: "上海",
      province: "上海",
      areaText: "黄浦区",
      scriptText:
        "第1幕 黄昏 · 外白渡桥相遇（强光影窗）\n" +
        "【外景 · 外白渡桥 · 17:15 黄昏】\n" +
        "低角度黄金逆光穿透钢铁桁架，把苏州河面切成明暗两半，晚霞把桥身镀成琥珀色，轮渡汽笛从远处低沉传来。\n" +
        "苏晚拎着牛皮纸档案袋快步穿过桥中段，风吹起她的风衣下摆。林深从对向人流里斜插过来，伸手拦在桥栏前，逆光让他的轮廓泛起一道亮金边。\n" +
        "林深：“这本旧账一旦交出去，十年前那条船的事就再也压不住了。”\n" +
        "苏晚停住脚步，看着他身后迅速下沉的落日：“我就是为了等这一天，才回到上海的。”\n" +
        "拍摄提示：本场强依赖太阳低仰角逆光与桥梁桁架投影，必须严格卡在日落黄金窗，跨过天黑无法补救。\n\n" +
        "第2幕 清晨 · 外滩观景平台独白（回忆倒叙 · 强光影窗）\n" +
        "【外景 · 外滩观景平台 · 06:05 清晨 · 叙事跳回十年前】\n" +
        "薄雾还没散尽，黄浦江面微微起浪，对岸浦东天际线刚透出第一道冷暖交接的金边，石栏上凝着夜露，只有三两晨跑的人影。\n" +
        "十年前的林深背着帆布包沿石栏逆光狂奔，跑过钟楼下方时猛地刹住脚步，双手撑在冰凉的石栏上剧烈喘息。他从口袋掏出一张被折皱的渡轮票，对着江面看了很久，终于把它塞进风衣内袋。\n" +
        "林深（画外音）：“那天早上江风很大，我以为只要跑得够快，就能把名字留在对岸。”\n" +
        "拍摄提示：按剧情序本场排在黄昏之后，但实拍只能卡清晨日出窗口；若按剧情硬拍必须拆到第二天。\n\n" +
        "第3幕 白天 · 九江路复古茶馆（宽时间窗）\n" +
        "【内景 · 九江路老式茶馆 · 11:20 白天 · 营业 11:00–14:00、17:00–21:00】\n" +
        "老式木格窗把午前的柔光切成条状，落在深色八仙桌和白瓷盖碗上。角落里吊扇缓慢旋转，茶水滚沸的轻响盖过了街面车流。\n" +
        "苏晚把牛皮纸档案袋拆开，几页发黄的货运单据摊在紫砂壶边。老掌柜端着一碟松子糕走过，目光在单据上的红印章停了半秒，没说话，顺手把茶壶添满水。\n" +
        "苏晚指尖点住其中一行编号：“九江路的老账房早就拆了，但当年签字的印章，还留在茶馆后屋。”\n" +
        "林深低头抿了一口茶，脸色沉下来：“难怪你约在午市开档前见面——这地方不绑死光线，却躲不开耳目。”\n" +
        "拍摄提示：室内宽时间窗，不绑死太阳方位，需避开停业空档，可灵活插进午市窗口，同时可兼顾雨天室内保底。\n\n" +
        "第4幕 夜间 · 黄河路霓虹夜话（强夜景窗）\n" +
        "【外景/半内景 · 黄河路苔圣园酒家街口 · 19:30 夜间 · 营业至 21:30】\n" +
        "华灯初上，黄河路两侧高悬的霓虹灯牌次第亮起，暖琥珀与冷青色光线倒映在刚洒过水的柏油路面上，街口飘着本帮菜的油烟与人声。\n" +
        "苔圣园门廊下，林深靠着铸铁栏杆点燃半支烟却没抽，只是盯着马路对面陆续进场的包厢客人。苏晚从人群边缘走近，递给他一把老式黄铜钥匙。\n" +
        "苏晚：“今晚九点半打烊前，二楼包厢里的人会换一次手。你要么现在转身走，要么跟我进去把话说完。”\n" +
        "林深接过钥匙攥进掌心，霓虹在他镜片上晃过一道红光：“走吧，债总要当面算清。”\n" +
        "拍摄提示：必须排在日落蓝调之后、酒家 21:30 打烊之前；周边餐饮车流密集，需提前核对 300m 剧组停车与撤场通道。\n\n" +
        "第5幕 白天 · 福州路旧书店（宽时间窗）\n" +
        "【内景 · 福州路旧书店 · 13:15 白天 · 营业 09:30–18:00】\n" +
        "午后斜射的日光穿过高挑的玻璃窗，在顶天立地的旧木书架之间扬起细小微尘。店里很静，只有翻动纸页的沙沙声与老式挂钟的滴答。\n" +
        "林深站在地方志专架一侧，苏晚站在书架另一侧，隔着半排发黄的线装书低声对质。林深抽出一本 1998 年的《上海港务年鉴》，从书脊夹层里滑出一张手绘码头草图。\n" +
        "林深：“你早就知道那枚印章指向哪座桥，为什么拖到现在才拿出来？”\n" +
        "苏晚隔着书缝望向他：“因为我想确认，你这次是来替他们灭口，还是来替自己翻案。”\n" +
        "拍摄提示：室内书店宽时间窗，09:30–18:00 均可拍摄，适合安排在清晨场与午市茶馆之间，减少跨区折返。\n\n" +
        "第6幕 黄昏 · 乍浦路桥重逢（强光影窗）\n" +
        "【外景 · 乍浦路桥河口同侧 · 17:35 黄昏】\n" +
        "同一轮落日即将沉到高楼背后，苏州河口染上一层深橘与暮蓝交错的晚霞，水面浮光被风揉碎，远处陆家嘴的玻璃幕墙开始点亮第一批灯光。\n" +
        "林深和苏晚一前一后走上桥西侧步道。所有证据已经装进密封袋，两人并肩停在桥栏边，谁也没有先开口。晚风吹散最后一丝云层，苏晚把那张保存了十年的渡轮票递回林深手里。\n" +
        "苏晚：“天黑之前，这件事算有个交代了。”\n" +
        "林深把船票折好收起，望向河口远处：“明天太阳升起来的时候，我们再从头走一遍这条路。”\n" +
        "拍摄提示：与第 1 幕共享同一日落黄昏窗口；通过改到外白渡桥相邻同侧的乍浦路桥收束，免去跨桥绕行，才能把全部 6 幕压缩在一天拍完。",
    },
    {
      id: "chongqing",
      label: "重庆 · 雾城信使",
      title: "雾城信使",
      city: "重庆",
      province: "重庆",
      areaText: "渝中区",
      scriptText:
        "第1幕 清晨 · 朝天门江雾交接（强光影窗）\n" +
        "【外景 · 朝天门广场江岸平台 · 06:25 清晨】\n" +
        "嘉陵江与长江交汇处浮着一层乳白色晨雾，江轮汽笛在雾里拖出长长的回声，东侧天际透出淡淡鱼肚白，阶梯与护栏还带着夜雨后的潮气。\n" +
        "信使程野戴着鸭舌帽，手里提着一只铝制防水箱，沿着湿滑的石阶快步走下观江平台。接头人周明站在最靠近江面的石柱旁，只递出一张写着门牌号的湿纸条。\n" +
        "周明：“雾散之前把箱子送到山城步道，别走主干道，有人在索道口盯梢。”\n" +
        "程野把纸条攥进手心，回头看了一眼雾气翻涌的江面，转身钻进通往半山的石梯。\n" +
        "拍摄提示：强依赖清晨江雾与低角度冷暖晨光，须排在全天第一场。\n\n" +
        "第2幕 白天 · 山城步道老茶社（宽时间窗）\n" +
        "【内景/半外景 · 山城步道临崖茶社 · 10:40 白天 · 营业 09:00–19:00】\n" +
        "悬在半山腰的老木茶社四面通透，竹椅挨着临崖栏杆，脚下是层层叠叠的屋顶和江面。茶客不多，只有水壶在煤炉上咕嘟作响。\n" +
        "程野把防水箱藏在长凳下方，要了一碗沱茶，目光紧盯着步道拐角。十分钟后，穿灰色雨衣的女人林岚坐到他对面，从袖口滑出一枚刻着编号的黄铜筹码。\n" +
        "林岚：“你比约定晚了二十分钟。箱子里的胶片，现在值两条命。”\n" +
        "程野推过半碗热茶：“山城的路上下九层，直线三百米要爬十五分钟——能甩掉尾巴已经算快了。”\n" +
        "拍摄提示：半开放茶社宽时间窗，09:00–19:00 可拍，避开午后旅游团高峰即可，亦适合阴雨天调度。\n\n" +
        "第3幕 白天 · 十八梯旧书肆（回忆倒叙 · 宽时间窗）\n" +
        "【内景 · 十八梯阶梯巷旧书肆 · 14:10 白天 · 营业 10:00–18:30 · 闪回三年前】\n" +
        "叙事切回三年前的雨后午后。十八梯青石阶两侧的老墙长满苔藓，旧书肆门面窄小，日光斜斜照进成排泛黄的旧地图册和报刊合订本。\n" +
        "年轻时的程野和周明蹲在最里侧的木箱前，用放大镜比对一张 1986 年的渝中区地下防空洞手绘图。窗外突然掠过一把黑伞的影子，两人立刻合上图册屏住呼吸。\n" +
        "周明压低声音：“记住这条从书肆通到江边的暗梯，以后哪天走投无路，就来这里找钥匙。”\n" +
        "拍摄提示：室内宽时间窗，与山城步道距离近、可顺路衔接，不依赖室外直射光。\n\n" +
        "第4幕 黄昏 · 千厮门大桥对峙（强光影窗）\n" +
        "【外景 · 千厮门大桥人行步道 · 17:45 黄昏】\n" +
        "夕阳把嘉陵江面照成熔金，红色斜拉索在晚霞里拉出锐利的几何线条，桥面晚高峰车流轰鸣，对岸摩天楼群的玻璃幕墙反射出橙红余晖。\n" +
        "程野拎着空防水箱被三名黑衣人逼停在桥中段步道。江风把他的衣领吹得猎猎作响，他背靠桥栏，不紧不慢地把箱扣弹开——里面只剩一张空白车票。\n" +
        "程野：“你们沿着平地追了一下午，忘了重庆的路是立体的。真东西这会儿已经在江底那一层了。”\n" +
        "话音刚落，他顺着桥头引道台阶纵身跃下，身影很快没入暮色与人群。\n" +
        "拍摄提示：强黄昏逆光与桥体结构剪影窗，须赶在日落前 40 分钟开拍，并提前避开桥面 17:00 后最拥堵车流。\n\n" +
        "第5幕 夜间 · 洪崖洞吊脚楼巷口（强夜景窗）\n" +
        "【外景 · 洪崖洞临崖石阶巷口 · 20:00 夜间】\n" +
        "夜色彻底降临，吊脚楼群的暖金色灯火顺着陡峭崖壁层层亮起，倒映在深沉的嘉陵江水里，潮湿的石阶与霓虹招牌交织出迷宫般的空间层次。\n" +
        "林岚独自站在避开游客主通道的背街石阶上，怀里紧抱着真正装有胶片的铁盒。程野气喘吁吁地从上方台阶走下来，肩头沾着江雾的水汽，朝她轻轻点了一下头。\n" +
        "林岚把铁盒放进帆布袋：“胶片安全了。接下来去哪？”\n" +
        "程野望向江面上缓缓驶过的夜游船灯火：“等天亮，第一班轮渡离港。”\n" +
        "拍摄提示：强夜景灯光窗，须在 19:30 亮灯后拍摄；景点核心区客流极大，机位应落在外侧背街石阶并预留撤离路线。",
    },
    {
      // 真人剧 · 苏州 6 幕乱序样板（与 comicPresets 里的 4 场漫剧 id:"suzhou" 区分，CLI 里用 --preset suzhou-live）。
      // 这份剧本故意不写具体地名，只写场景类型（河边的古桥 / 老式茶馆 / 旧书店 / 老街……），用来演示「以剧找景」：
      // 由高德按场景类型召回每幕候选并打分推荐，而不是核验剧本里已经写死的地点。上海、重庆样板写了明确地名，对应「核验 + 同风格备选 + 排期」用法。
      // 取景范围限定在姑苏区，保证各幕候选落在同一片古城区内，联合选点才有可比的路网耗时。
      id: "suzhou-live",
      label: "苏州 · 江南灯影",
      title: "江南灯影",
      city: "苏州",
      province: "江苏",
      areaText: "姑苏区",
      scriptText:
        "第1幕 黄昏 · 河边的古桥相遇（强光影窗）\n" +
        "【外景 · 河边的古桥 · 17:10 黄昏】\n" +
        "低角度夕照斜斜铺在河面，白墙黛瓦的影子被拉得很长，石拱桥的桥洞把水面分成一半金红、一半靛蓝，沿河的竹编灯笼刚刚亮起第一盏。\n" +
        "沈岚抱着一只旧木匣快步走上桥顶，程远从桥另一端逆着人流走来，抬手拦住她的去路，夕阳把他的轮廓勾出一圈暖金边。\n" +
        "程远：“匣子里的东西，外婆当年交代过，只能在灯会之前交给我。”\n" +
        "沈岚看着河面上渐渐沉下去的落日：“我等了十年，就是为了今天这一道光。”\n" +
        "拍摄提示：强依赖日落前低角度侧逆光与桥洞水面反光，必须卡在日落黄金窗，天黑后无法补拍。\n\n" +
        "第2幕 清晨 · 河边的步道独白（回忆倒叙 · 强光影窗）\n" +
        "【外景 · 河边的步道 · 06:10 清晨 · 叙事跳回十年前】\n" +
        "晨雾还贴着河面，沿街门板尚未卸下，青石板路带着夜露，远处第一缕天光把雾气染成淡淡的粉金色，只有早起的船娘在桥下收缆。\n" +
        "十年前的沈岚背着书包沿着河岸奔跑，在一座石桥下猛地停住，把一张折皱的车票按在石栏上，回头望了一眼身后空荡荡的长街。\n" +
        "沈岚（画外音）：“那天的雾很大，我以为只要不回头，就不用说再见。”\n" +
        "拍摄提示：按剧情序本场排在黄昏之后，实拍只能卡清晨日出窗口；若按剧情硬拍必须拆到第二天。\n\n" +
        "第3幕 白天 · 老式茶馆（宽时间窗）\n" +
        "【内景 · 老式茶馆 · 11:20 白天 · 营业 10:00–12:00、14:00–21:00】\n" +
        "雕花木窗把午前的柔光切成细格，落在红木方桌与青花盖碗上，台上琵琶声若有若无，吴侬软语的评弹从里间飘出来。\n" +
        "沈岚把旧木匣放在桌面，轻轻打开，里面是一叠泛黄的灯谜笺和半枚铜钥匙。茶博士添水经过，目光在铜钥匙上停了半秒，没有多问。\n" +
        "沈岚：“外婆说这把钥匙只开一扇门，门在城墙脚下，河水往东流的地方。”\n" +
        "拍摄提示：室内宽时间窗，不绑死太阳方位，需避开午间停业空档，可兼顾雨天室内保底。\n\n" +
        "第4幕 夜间 · 老街夜话（强夜景窗）\n" +
        "【外景 · 老街 · 19:30 夜间 · 营业至 22:00】\n" +
        "临河的老街两侧挂满暖红的灯笼，石板路被灯火映成一条蜿蜒的金线，晚风里夹着桂花糕和糖炒栗子的香气，画舫缓缓划过漆黑的河面。\n" +
        "程远靠着石栏，把一枚钥匙放进沈岚手心。她低头看着掌心里的钥匙，河面的灯光在她眼底碎成一片碎金。\n" +
        "程远：“明天日落之前，把该还的东西还回去。”\n" +
        "拍摄提示：必须排在亮灯蓝调之后、沿街商铺 22:00 打烊之前；夜间客流集中，机位应避开主通道并预留撤离路线。\n\n" +
        "第5幕 白天 · 旧书店（宽时间窗）\n" +
        "【内景 · 旧书店 · 13:15 白天 · 营业 09:30–18:00】\n" +
        "午后斜射的日光穿过高挑的玻璃窗，在顶天立地的旧木书架之间扬起细小微尘，店里很静，只有翻页声和老式挂钟的滴答。\n" +
        "程远站在地方志专架一侧，沈岚站在书架另一侧，隔着半排书脊低声对质。他抽出一册旧年鉴，从书页夹层里滑出一张手绘的城门草图。\n" +
        "程远：“你早就知道这张图指向哪座城门，为什么拖到现在才拿出来？”\n" +
        "拍摄提示：室内书店宽时间窗，09:30–18:00 均可拍摄，适合排在清晨场与午市茶馆之间，减少跨区折返。\n\n" +
        "第6幕 黄昏 · 河边的小桥重逢（强光影窗）\n" +
        "【外景 · 河边的小桥 · 17:35 黄昏】\n" +
        "同一轮落日即将沉到屋脊背后，青灰色的石桥在斜阳里显出粗糙温厚的纹理，河面浮光被风揉碎，对岸的灯笼一盏盏亮起。\n" +
        "沈岚和程远沿着河岸走到桥头，两人并肩停在栏杆边，谁也没有先开口。沈岚把那半枚铜钥匙递回程远手里。\n" +
        "沈岚：“天黑之前，这扇门总算找到了。”\n" +
        "拍摄提示：与第 1 幕共享同一日落黄昏窗口；两座桥应尽量选在同一片区，才能把全部场次收拢在同一天拍完。",
    },
  ],

  comicPresets: [
    {
      id: "suzhou",
      label: "苏州 · 水巷灯笺",
      title: "水巷灯笺",
      sunDay: "09-23", // 光影日期：剧本时刻按秋分前后的日落写，冬至前后 17:40 太阳已落山
      // 剧本页场次卡片的分镜配图（AI 生成），顺序与场次一致
      art: ["assets/img/comic-suzhou-1.jpg", "assets/img/comic-suzhou-2.jpg", "assets/img/comic-suzhou-3.jpg", "assets/img/comic-suzhou-4.jpg"],
      city: "苏州",
      province: "江苏",
      areaText: "",
      // 内置样例：坐标取自高德检索用于首次浏览，这里没有写死 poi_id（离线无法逐个核对），所以首屏不会默认公开，也不会写进专属地图。
      // 页面连上高德 JS API 后，workspace.js 会用 enrichSeedScenes 按名称检索并写入真实 poiId，同时用真实周边数据覆盖 capacityInputs 的示意值。
      // capacityInputs 是四维承接（餐饮/住宿/公共交通/停车公厕）的示意输入，等级由 capacityScore 计算，和 capacity 字母一致。
      // mix 是 500m 六类业态占比 [咖啡茶饮, 餐饮街区, 公园风景, 商务写字楼, 住宅小区, 文化场馆]，openProxy / capacity / district 是示意值。
      // 剧本只写场景类型、不写地名，由检索推荐地点（以剧找景）。第 3 场「湖边步道」会同时召回护城河步道和园区金鸡湖，
      // 改选金鸡湖就会隔行政区、步行过久，画布亮穿帮红线；下面 scenes 是离线样例，仍保留这组风险数据。
      scriptText:
        "第1场 黄昏 · 捡到灯笺（老城水巷）\n" +
        "【水巷石板岸 · 16:40 黄昏 · 低角度西晒侧逆光】\n" +
        "建立镜头：姑苏老城水巷在晚霞里泛着温润的蜜金色，白墙黛瓦倒映在微皱的河水中，石拱桥与垂柳框出纵深构图，几盏竹编灯笼刚在屋檐下点起暖光。\n" +
        "正打中近景：十六岁的少女阿禾蹲在水巷的青石板驳岸边，伸手从飘满柳絮的河面捞起一张半湿的宣纸灯笺。水珠顺着她的指尖滴落，纸面上用淡墨勾勒着一扇残缺的古城门轮廓，角落还有半枚褪色的朱砂印。\n" +
        "阿禾（轻声自语）：“这扇门……好像就在河水往东流的方向。”\n" +
        "分镜提示：强暖色逆光勾勒发丝与水面反光，保留江南老街青砖河道的空间质感，作为全片开场锚点。\n\n" +
        "第2场 黄昏 · 沿河寻门（古城墙）\n" +
        "【城墙外护城河步道 · 17:05 黄昏 · 夕阳余晖】\n" +
        "跟拍中景：阿禾沿着水巷一路步行向东，穿过石桥转角，高大的青灰色古城墙赫然出现在画面右侧，城砖在斜阳下显出粗糙而温厚的纹理。\n" +
        "过肩主观镜：阿禾停下脚步，把湿润的灯笺迎着夕阳缓缓举高。半透明宣纸上的墨线与远处的真实城门飞檐一点点重合，风从护城河面吹过，纸角轻轻颤动，光线穿过纸面在她眼底映出琥珀色光斑。\n" +
        "阿禾（眼睛亮起）：“对上了——纸上画的不是幻觉，外婆说的那扇城门真的还在这里。”\n" +
        "分镜提示：与第 1 场步行衔接顺滑，保持同一黄昏时段与西向逆光方向，确保人物发色与城墙光比连续。\n\n" +
        "第3场 黄昏 · 灯笺入水（湖边步道）\n" +
        "【开阔滨水岸边 · 17:40 黄昏 · 日落前暮色】\n" +
        "全景拉镜：阿禾走到宽阔的湖岸边，夕阳已沉到水平线边缘，天空转为紫粉与深蓝交界。她蹲下身，小心翼翼地把折成小船模样的灯笺轻轻放进水里。\n" +
        "特写与倒影：灯笺里的微弱烛光在水波里晃动着飘向远处，对岸亮起的灯火倒映在湖面，隐约拼出纸上那扇城门的轮廓。阿禾屏住呼吸目送纸船远去，风把她的围巾吹向肩后。\n" +
        "阿禾（低语）：“如果水能通到去年秋天，就帮我把回信带给她吧。”\n" +
        "分镜提示：水面要开阔、能看到对岸灯火；与上一场保持步行可达，周边尽量不要出现现代商务楼。\n\n" +
        "第4场 夜间 · 灯下的约定（夜市）\n" +
        "【古街灯会水岸 · 19:20 夜间 · 闪回去年中秋】\n" +
        "转场闪回：水面的烛光晕开成一片温暖的虚焦光斑，画面切回去年中秋夜的灯会夜市。沿河长廊挂满成串的暖红纸灯笼，石桥上人影攒动，画舫缓缓划开漆黑的河面。\n" +
        "双人中近景：外婆牵着年少一岁的阿禾站在灯笼摊前，亲手把这张刚写好的灯笺折成四方递到她掌心。暖色灯火柔和地打在两人脸上，把夜色衬得格外安宁。\n" +
        "外婆（微笑）：“以后不管走丢在哪条巷子里，只要顺着水声和灯光走，总能找到回家的城门。”\n" +
        "分镜提示：明确闪回切场（cut），色温由黄昏逆光转为夜间暖红实景实用光与深蓝夜空冷暖对比。",
      scenes: [
        { id: "pingjiang", place: "平江路", ll: [120.634556, 31.313969], time: "16:40", period: "黄昏", slot: "dusk", name: "捡到灯笺", beat: "少女阿禾在平江路的石板岸边捡到一张湿透的灯笺，纸上画着一扇城门。",
          typeLabel: "历史街区", mix: [26, 28, 6, 4, 18, 18], openProxy: 80, capacity: "A+", capacityInputs: { foodN: 18, foodRatedN: 9, foodHighN: 6, hotelN: 5, transitN: 5, parkN: 1, toiletN: 1 }, district: "姑苏区", business: ["平江路"], cameraSpecs: [
          { name: "河道西向参考", bearing: 90, meters: 35 },
          { name: "沿街南向参考", bearing: 0, meters: 45 },
        ] },
        { id: "xiangmen", place: "相门古城墙", ll: [120.640261, 31.312978], time: "17:05", period: "黄昏", slot: "dusk", name: "沿河寻门", beat: "阿禾沿河走到相门古城墙外，把灯笺举起，对照纸上的城门轮廓。",
          typeLabel: "古迹", mix: [8, 10, 40, 2, 30, 10], openProxy: 100, capacity: "B", capacityInputs: { foodN: 4, foodRatedN: 3, foodHighN: 1, hotelN: 1, transitN: 2, parkN: 0, toiletN: 1 }, district: "姑苏区", business: ["平江路"], cameraSpecs: [
          { name: "城墙西向参考", bearing: 90, meters: 45 },
        ] },
        { id: "jinji", place: "金鸡湖畔", ll: [120.7235, 31.3190], time: "17:40", period: "黄昏", slot: "dusk", name: "灯笺入水", beat: "阿禾走到湖边，把灯笺放进水里，对岸的灯光倒映成纸上城门的轮廓。",
          typeLabel: "滨水公共空间", mix: [14, 8, 26, 42, 4, 6], openProxy: 100, capacity: "A", capacityInputs: { foodN: 9, foodRatedN: 5, foodHighN: 3, hotelN: 2, transitN: 2, parkN: 1, toiletN: 1 }, district: "工业园区", business: ["金鸡湖"], cameraSpecs: [
          { name: "湖岸西向参考", bearing: 270, meters: 40 },
        ],
          alts: [
            { place: "相门护城河步道", ll: [120.639380, 31.311650], typeLabel: "滨水公共空间", mix: [10, 12, 38, 4, 28, 8], openProxy: 80, capacity: "B", capacityInputs: { foodN: 3, foodRatedN: 2, foodHighN: 1, hotelN: 1, transitN: 2, parkN: 0, toiletN: 1 }, district: "姑苏区", business: ["平江路"], cameraSpecs: [
              { name: "河岸西向参考", bearing: 270, meters: 35 },
            ] },
          ] },
        { id: "shantang", place: "山塘街", ll: [120.598286, 31.320884], time: "19:20", period: "夜间", slot: "night", name: "灯下的约定", transition: "cut", beat: "闪回到去年灯会。山塘街灯笼渐次亮起，外婆把折好的灯笺递给阿禾。",
          typeLabel: "历史街区", mix: [22, 30, 8, 3, 20, 17], openProxy: 80, capacity: "A", capacityInputs: { foodN: 16, foodRatedN: 8, foodHighN: 5, hotelN: 3, transitN: 3, parkN: 1, toiletN: 0 }, district: "姑苏区", business: ["山塘街"], cameraSpecs: [
          { name: "沿街东北向参考", bearing: 225, meters: 30 },
        ] },
      ],
    },
    {
      id: "shanghai",
      label: "上海 · 屋顶风筝邮差",
      title: "屋顶风筝邮差",
      sunDay: "09-23", // 光影日期：剧本时刻按秋分前后的日落写，冬至前后 17:40 太阳已落山
      // 剧本页场次卡片的分镜配图（AI 生成），顺序与场次一致
      art: ["assets/img/comic-kite-1.jpg", "assets/img/comic-kite-2.jpg", "assets/img/comic-kite-3.jpg", "assets/img/comic-kite-4.jpg"],
      city: "上海",
      province: "上海",
      areaText: "杨浦区",
      scriptText:
        "第1场 白天 · 风筝脱线（杨浦滨江）\n" +
        "【滨江工业遗迹步道 · 15:10 白天 · 晴朗斜阳侧光】\n" +
        "建立广角：铁锈红色的老塔吊与水泥栈道沿黄浦江铺开，高空云层洁白通透，江风把岸边芦苇吹得一片倾倒。\n" +
        "动态跟拍：少年小满背着绿色邮差帆布包，举着空线轴在杨浦滨江栈道上全力奔跑。头顶十米高的天空里，一只贴着旧邮票的白色纸鸢突然挣断风筝线，尾巴上夹着的蓝色明信片迎风翻卷，朝着下游江岸飘去。\n" +
        "小满（大喊着跃过阶梯）：“别往江心飞啊——那张地址我还没抄下来！”\n" +
        "分镜提示：开阔滨水工业风貌，明快高饱和日间侧光，突出人物奔跑速度感与天空留白。\n\n" +
        "第2场 白天 · 船厂拾信（复兴岛公园）\n" +
        "【老船厂绿荫步道 · 16:05 白天 · 斑驳树影光】\n" +
        "中景推移：纸鸢挂在复兴岛高大的香樟树梢上轻轻晃动，阳光透过枝叶在老厂房红砖墙面洒下跳动的光斑，安静得只听见蝉鸣与远处江水拍岸。\n" +
        "正反打近景：小满爬上矮墙，小心取下那张明信片。背面没有门牌号，只画着一座双塔斜拉大桥的剪影，写着一行稚嫩的铅笔字：“请交给每天五点在桥下画船的人。”守园老伯在树下仰头笑着指了指西边。\n" +
        "老伯：“往大桥方向走，天黑前还能赶上江风最稳的那一阵。”\n" +
        "分镜提示：自然树影与老工业红砖过渡，光线略微偏暖，衔接下游滨水空间动线。\n\n" +
        "第3场 黄昏 · 桥下送信（杨浦大桥）\n" +
        "【大桥下滨江广场 · 17:10 黄昏 · 黄金逆光】\n" +
        "大仰角建立：巨大的杨浦大桥主塔与钢索在落日余晖里显得巍峨壮阔，金色阳光穿过桥墩投下长长斜影，江面货轮拖出亮橘色尾波。\n" +
        "双人中景：小满跑到桥下石阶前，看见一位头发花白的老船工正支着画板速写。小满把明信片双手递过去，老人翻看背面时眼眶忽然泛红，从画袋里拿出一枚铜制风筝铃铛回赠给他。\n" +
        "老船工：“这是我外孙女搬去外地前寄出的第一封信……谢谢你把它带到桥下。”\n" +
        "分镜提示：强黄金逆光剪影与大桥结构线条，与前两场形成由明快日间向温暖黄昏的情绪递增。\n\n" +
        "第4场 夜间 · 纸鸢起飞（北外滩滨江绿地）\n" +
        "【临江夜景平台 · 19:40 夜间 · 闪回与尾声】\n" +
        "切场夜景（cut）：夜风微凉，对岸陆家嘴灯火璀璨如星河，水面浮光流转。画面短暂闪回五年前小满第一次放飞纸鸢的夜晚，随即切回当下——小满把新的铜铃系在风筝尾巴上，迎着江风松开手。\n" +
        "升格特写：带着暖色小灯的白色纸鸢缓缓升入深蓝夜空，铃声清脆地飘过江面，仿佛把整座城市的晚安都寄了出去。\n" +
        "分镜提示：明确切场（cut），深蓝夜空搭配对岸璀璨城市灯火与前景暖光灯饰，收束全片治愈情绪。",
    },
  ],

  project: {
    title: "外滩晨昏",
    city: "上海",
    cityTag: "都市怀旧",
    weatherClear: "晴 18°C",
    weatherRain: "小雨 15°C · 室内备选已启用",
    recordedAt: "",
    apiCallCount: 46,
    peakStart: 10,
    peakEnd: 17,
    peakSource: "片区避峰配置（可调）",
    mapPointLimit: 8,
    scriptText: "", // 运行时与 cityPresets[0].scriptText 同步，保持单一数据源
  },

  // 先选省份，再展开该省城市；不一次列出全国城市。列表之外仍可直接填写
  provinces: [
    { name: "北京", cities: ["北京"] },
    { name: "天津", cities: ["天津"] },
    { name: "上海", cities: ["上海"] },
    { name: "重庆", cities: ["重庆"] },
    { name: "河北", cities: ["石家庄", "唐山", "秦皇岛", "邯郸", "邢台", "保定", "张家口", "承德", "沧州", "廊坊", "衡水"] },
    { name: "山西", cities: ["太原", "大同", "阳泉", "长治", "晋城", "朔州", "晋中", "运城", "忻州", "临汾", "吕梁"] },
    { name: "内蒙古", cities: ["呼和浩特", "包头", "乌海", "赤峰", "通辽", "鄂尔多斯", "呼伦贝尔", "巴彦淖尔", "乌兰察布", "兴安盟", "锡林郭勒", "阿拉善"] },
    { name: "辽宁", cities: ["沈阳", "大连", "鞍山", "抚顺", "本溪", "丹东", "锦州", "营口", "阜新", "辽阳", "盘锦", "铁岭", "朝阳", "葫芦岛"] },
    { name: "吉林", cities: ["长春", "吉林", "四平", "辽源", "通化", "白山", "松原", "白城", "延边"] },
    { name: "黑龙江", cities: ["哈尔滨", "齐齐哈尔", "鸡西", "鹤岗", "双鸭山", "大庆", "伊春", "佳木斯", "七台河", "牡丹江", "黑河", "绥化", "大兴安岭"] },
    { name: "江苏", cities: ["南京", "无锡", "徐州", "常州", "苏州", "南通", "连云港", "淮安", "盐城", "扬州", "镇江", "泰州", "宿迁"] },
    { name: "浙江", cities: ["杭州", "宁波", "温州", "嘉兴", "湖州", "绍兴", "金华", "衢州", "舟山", "台州", "丽水"] },
    { name: "安徽", cities: ["合肥", "芜湖", "蚌埠", "淮南", "马鞍山", "淮北", "铜陵", "安庆", "黄山", "滁州", "阜阳", "宿州", "六安", "亳州", "池州", "宣城"] },
    { name: "福建", cities: ["福州", "厦门", "莆田", "三明", "泉州", "漳州", "南平", "龙岩", "宁德"] },
    { name: "江西", cities: ["南昌", "景德镇", "萍乡", "九江", "新余", "鹰潭", "赣州", "吉安", "宜春", "抚州", "上饶"] },
    { name: "山东", cities: ["济南", "青岛", "淄博", "枣庄", "东营", "烟台", "潍坊", "济宁", "泰安", "威海", "日照", "临沂", "德州", "聊城", "滨州", "菏泽"] },
    { name: "河南", cities: ["郑州", "开封", "洛阳", "平顶山", "安阳", "鹤壁", "新乡", "焦作", "濮阳", "许昌", "漯河", "三门峡", "南阳", "商丘", "信阳", "周口", "驻马店", "济源"] },
    { name: "湖北", cities: ["武汉", "黄石", "十堰", "宜昌", "襄阳", "鄂州", "荆门", "孝感", "荆州", "黄冈", "咸宁", "随州", "恩施", "仙桃", "潜江", "天门", "神农架"] },
    { name: "湖南", cities: ["长沙", "株洲", "湘潭", "衡阳", "邵阳", "岳阳", "常德", "张家界", "益阳", "郴州", "永州", "怀化", "娄底", "湘西"] },
    { name: "广东", cities: ["广州", "韶关", "深圳", "珠海", "汕头", "佛山", "江门", "湛江", "茂名", "肇庆", "惠州", "梅州", "汕尾", "河源", "阳江", "清远", "东莞", "中山", "潮州", "揭阳", "云浮"] },
    { name: "广西", cities: ["南宁", "柳州", "桂林", "梧州", "北海", "防城港", "钦州", "贵港", "玉林", "百色", "贺州", "河池", "来宾", "崇左"] },
    { name: "海南", cities: ["海口", "三亚", "三沙", "儋州", "五指山", "琼海", "文昌", "万宁", "东方"] },
    { name: "四川", cities: ["成都", "自贡", "攀枝花", "泸州", "德阳", "绵阳", "广元", "遂宁", "内江", "乐山", "南充", "眉山", "宜宾", "广安", "达州", "雅安", "巴中", "资阳", "阿坝", "甘孜", "凉山"] },
    { name: "贵州", cities: ["贵阳", "六盘水", "遵义", "安顺", "毕节", "铜仁", "黔西南", "黔东南", "黔南"] },
    { name: "云南", cities: ["昆明", "曲靖", "玉溪", "保山", "昭通", "丽江", "普洱", "临沧", "楚雄", "红河", "文山", "西双版纳", "大理", "德宏", "怒江", "迪庆"] },
    { name: "西藏", cities: ["拉萨", "日喀则", "昌都", "林芝", "山南", "那曲", "阿里"] },
    { name: "陕西", cities: ["西安", "铜川", "宝鸡", "咸阳", "渭南", "延安", "汉中", "榆林", "安康", "商洛"] },
    { name: "甘肃", cities: ["兰州", "嘉峪关", "金昌", "白银", "天水", "武威", "张掖", "平凉", "酒泉", "庆阳", "定西", "陇南", "临夏", "甘南"] },
    { name: "青海", cities: ["西宁", "海东", "海北", "黄南", "海南州", "果洛", "玉树", "海西"] },
    { name: "宁夏", cities: ["银川", "石嘴山", "吴忠", "固原", "中卫"] },
    { name: "新疆", cities: ["乌鲁木齐", "克拉玛依", "吐鲁番", "哈密", "昌吉", "博尔塔拉", "巴音郭楞", "阿克苏", "克孜勒苏", "喀什", "和田", "伊犁", "塔城", "阿勒泰", "石河子", "阿拉尔", "图木舒克", "五家渠", "北屯", "铁门关", "双河", "可克达拉", "昆玉", "胡杨河", "新星"] },
    { name: "香港", cities: ["香港"] },
    { name: "澳门", cities: ["澳门"] },
    { name: "台湾", cities: ["台北", "新北", "桃园", "台中", "台南", "高雄", "基隆", "新竹", "嘉义"] },
  ],

  // 6 幕按剧情序存放。拍摄顺序由联合选点 + 时间窗排程重排，不按清晨→夜晚天然递增。
  scenes: [
    {
      id: "waibaidu",
      scriptNo: 1,
      no: 1,
      matchKey: "外白渡",
      scriptOrder: "原第 1 幕 · 强黄昏",
      name: "外白渡桥",
      poiId: "B00155IL1T",
      storyTime: "17:15",
      time: "17:15",
      light: "黄昏逆光",
      slot: "dusk",
      dur: 0.34,
      color: "#5b4dff",
      photo: "assets/img/spot-waibaidu-bridge.jpg",
      status: "已约",
      openHours: "00:00–24:00",
      phone: "苏州河口开阔机位 · 已报备",
      crowdHot: true,
      targetName: "外白渡桥主跨",
      targetLnglat: [121.4907, 31.2439],
      logistics: { grade: "A", parking: "3 处 · 120m", food: "18 家", toilet: "2 处", capacity: "A+" },
      continuity: { dist: "距上镜 1.4 km", walk: "车程 6 分", tone: "苏州河口钢铁历史风貌", pass: true },
      mood: "水面金色反光与钢架剪影",
      beat: "林深在桥中段拦住苏晚",
      beatEn: "Lin stops Su at the middle of the bridge",
      geoMeta: { district: "黄浦区", businessAreas: ["外滩", "北外滩"] },
      landmarks: [
        { name: "外白渡桥钢桁架", bearing: 210, meters: 45 },
        { name: "上海大厦红砖立面", bearing: 250, meters: 320 },
        { name: "邮政钟楼", bearing: 290, meters: 460 },
        { name: "陆家嘴天际线", bearing: 125, meters: 1100 },
        { name: "东方明珠", bearing: 110, meters: 1400 },
      ],
      shortLabel: "原1 黄昏",
      selectedCandidate: 0,
      rainCandidate: 2,
      candidates: [
        { id: "waibaidu", name: "外白渡桥 · 苏州河口", poiId: "B00155IL1T", lnglat: [121.49006, 31.242896], photo: "assets/img/spot-waibaidu-bridge.jpg", photoPos: "center 45%", tag: "最佳逆光机位", openHours: "00:00–24:00", phone: "公共桥梁 · 无需预约", indoor: false, publicSpace: true, crowdHot: true, logistics: { grade: "A", parking: "3 处 · 120m", food: "18 家", toilet: "2 处", capacity: "A+" }, scores: { fit: 96, route: 90, rep: 78, logistics: 86 } },
        { id: "zhapu-south", name: "乍浦路桥南岸", poiId: "B0FFF7M0EA", lnglat: [121.487653, 31.243871], photo: "assets/img/spot-waibaidu-bridge.jpg", photoPos: "center 70%", tag: "低人流同侧替代", openHours: "00:00–24:00", phone: "公共桥梁 · 无需预约", indoor: false, publicSpace: true, crowdHot: false, logistics: { grade: "A-", parking: "2 处 · 210m", food: "11 家", toilet: "1 处", capacity: "B+" }, scores: { fit: 88, route: 94, rep: 70, logistics: 80 } },
        { id: "post-museum", name: "上海邮政博物馆廊厅", poiId: "B00155F9RW", lnglat: [121.484749, 31.244286], photo: "assets/img/spot-nanjing-road.jpg", photoPos: "center 30%", tag: "雨天室内备选", openHours: "09:00–17:00", phone: "021-6393-6666", indoor: true, publicSpace: false, crowdHot: false, logistics: { grade: "A", parking: "1 处 · 80m", food: "9 家", toilet: "2 处", capacity: "B" }, scores: { fit: 76, route: 88, rep: 82, logistics: 90 } }
      ]
    },
    {
      id: "bund",
      scriptNo: 2,
      no: 2,
      matchKey: "外滩",
      scriptOrder: "原第 2 幕 · 倒叙清晨",
      transition: "cut",
      name: "外滩观景平台",
      poiId: "B0FFFR6GDS",
      storyTime: "06:10",
      time: "06:00",
      light: "晨光逆光",
      slot: "dawn",
      dur: 0.7,
      color: "#2f6af0",
      photo: "assets/img/spot-bund.jpg",
      status: "可拍",
      openHours: "00:00–24:00",
      phone: "公共开放空间 · 无需预约",
      crowdHot: true,
      targetName: "浦东天际线",
      targetLnglat: [121.4938, 31.2401],
      logistics: { grade: "A", parking: "3 处 · 160m", food: "14 家", toilet: "2 处", capacity: "A+" },
      continuity: { dist: "距上镜 0.4 km", walk: "步行 8 分", tone: "万国建筑滨水风貌", pass: true },
      mood: "薄雾金色轮廓光，历史滨水石栏杆",
      beat: "苏晚沿石栏逆光奔跑",
      beatEn: "Su runs along the stone rail into the backlight",
      geoMeta: { district: "黄浦区", businessAreas: ["外滩"] },
      landmarks: [
        { name: "外滩石栏", bearing: 270, meters: 30 },
        { name: "上海大厦", bearing: 310, meters: 420 },
        { name: "陆家嘴天际线", bearing: 90, meters: 220 },
        { name: "东方明珠", bearing: 75, meters: 480 },
      ],
      shortLabel: "原2 晨光",
      selectedCandidate: 0,
      rainCandidate: 2,
      candidates: [
        { id: "bund", name: "外滩观景平台", poiId: "B0FFFR6GDS", lnglat: [121.490926, 31.240821], photo: "assets/img/spot-bund.jpg", photoPos: "center 40%", tag: "清晨低峰", openHours: "00:00–24:00", phone: "公共开放空间 · 无需预约", indoor: false, publicSpace: true, crowdHot: true, logistics: { grade: "A", parking: "3 处 · 160m", food: "14 家", toilet: "2 处", capacity: "A+" }, scores: { fit: 97, route: 86, rep: 80, logistics: 84 } },
        { id: "bund-north", name: "北外滩滨江绿地", poiId: "B00156NZVG", lnglat: [121.499372, 31.247461], photo: "assets/img/spot-bund.jpg", photoPos: "center 15%", tag: "同朝向 · 人流更低", openHours: "00:00–24:00", phone: "滨江公共空间", indoor: false, publicSpace: true, crowdHot: true, logistics: { grade: "B+", parking: "1 处 · 280m", food: "6 家", toilet: "1 处", capacity: "B" }, scores: { fit: 90, route: 78, rep: 72, logistics: 76 } },
        { id: "bund-art", name: "外滩源室内廊", poiId: "B00156R4JP", lnglat: [121.488837, 31.242365], photo: "assets/img/spot-nanjing-road.jpg", photoPos: "center 55%", tag: "雨天室内备选", openHours: "10:00–22:00", phone: "外滩源33", indoor: true, publicSpace: false, crowdHot: false, logistics: { grade: "A", parking: "2 处 · 90m", food: "12 家", toilet: "2 处", capacity: "A" }, scores: { fit: 74, route: 92, rep: 84, logistics: 93 } }
      ]
    },
    {
      id: "teahouse",
      scriptNo: 3,
      no: 3,
      matchKey: "茶馆",
      scriptOrder: "原第 3 幕 · 宽窗午市",
      name: "九江路复古茶馆",
      poiId: "B0JKA5GUMN",
      storyTime: "12:00",
      time: "11:30",
      light: "日间侧光",
      slot: "wide",
      dur: 1.15,
      color: "#0f9f8f",
      photo: "assets/img/spot-taishengyuan.jpg",
      status: "需联系",
      openHours: "11:00–14:00, 17:00–21:00",
      phone: "021-6329-XXXX（九江路店）",
      crowdHot: false,
      targetName: "九江路骑楼",
      targetLnglat: [121.4798, 31.2342],
      logistics: { grade: "A", parking: "2 处 · 140m", food: "22 家", toilet: "1 处", capacity: "A" },
      continuity: { dist: "距上镜 1.3 km", walk: "车程 6 分", tone: "海派茶馆街区", pass: true },
      mood: "紫砂壶、木格窗与午后侧光，室内可排宽窗",
      beat: "旧账摊在紫砂壶旁",
      beatEn: "an old ledger spread beside a clay teapot",
      geoMeta: { district: "黄浦区", businessAreas: ["人民广场", "南京东路"] },
      landmarks: [
        { name: "九江路骑楼", bearing: 270, meters: 35 },
        { name: "紫砂茶座", bearing: 250, meters: 18 },
        { name: "南京路步行街", bearing: 80, meters: 280 },
      ],
      shortLabel: "原3 茶馆",
      selectedCandidate: 0,
      rainCandidate: 1,
      candidates: [
        { id: "jiujiang-tea", name: "九江路老式茶馆", poiId: "B0JKA5GUMN", lnglat: [121.475839, 31.23432], photo: "assets/img/spot-taishengyuan.jpg", photoPos: "center 35%", tag: "分段营业午市", openHours: "11:00–14:00, 17:00–21:00", phone: "宝粤楼广式点心茶楼", indoor: true, publicSpace: false, crowdHot: false, logistics: { grade: "A", parking: "2 处 · 140m", food: "22 家", toilet: "1 处", capacity: "A" }, scores: { fit: 94, route: 91, rep: 86, logistics: 88 } },
        { id: "hankou-tea", name: "汉口路全天茶楼", poiId: "B0FFKU9KIP", lnglat: [121.478505, 31.23339], photo: "assets/img/spot-taishengyuan.jpg", photoPos: "center 60%", tag: "全天营业 · 可提前", openHours: "09:00–21:00", phone: "君安棋牌茶馆", indoor: true, publicSpace: false, crowdHot: false, logistics: { grade: "A-", parking: "2 处 · 180m", food: "15 家", toilet: "1 处", capacity: "B+" }, scores: { fit: 86, route: 93, rep: 80, logistics: 84 } },
        { id: "bundyuan-terrace", name: "外滩源露台茶座", poiId: "B0K2RCDBXW", lnglat: [121.487844, 31.236347], photo: "assets/img/spot-bund.jpg", photoPos: "center 65%", tag: "出片但白天拥挤", openHours: "10:00–22:00", phone: "云古里茶馆外滩店", indoor: false, publicSpace: false, crowdHot: true, logistics: { grade: "B", parking: "1 处 · 240m", food: "8 家", toilet: "0 处", capacity: "C+" }, scores: { fit: 90, route: 70, rep: 88, logistics: 64 } }
      ]
    },
    {
      id: "taishengyuan",
      scriptNo: 4,
      no: 4,
      matchKey: "黄河",
      scriptOrder: "原第 4 幕 · 夜景窗",
      name: "苔圣园 · 黄河路",
      poiId: "B00153C454",
      storyTime: "19:20",
      time: "19:10",
      light: "华灯初上",
      slot: "night",
      dur: 1.35,
      color: "#f08a1e",
      photo: "assets/img/spot-taishengyuan.jpg",
      status: "需联系",
      openHours: "11:00–14:00, 17:00–21:30",
      phone: "021-6327-XXXX（黄河路店）",
      crowdHot: false,
      targetName: "黄河路霓虹招牌",
      targetLnglat: [121.4705, 31.2346],
      logistics: { grade: "B+", parking: "2 处 · 180m", food: "27 家", toilet: "2 处", capacity: "A+" },
      continuity: { dist: "距上镜 0.6 km", walk: "同片区", tone: "90 年代海派霓虹夜街", pass: true },
      mood: "暖琥珀色霓虹灯牌与湿润路面反光，90 年代海派烟火气",
      beat: "两人在霓虹招牌下夜话",
      beatEn: "two people talking under the neon sign",
      geoMeta: { district: "黄浦区", businessAreas: ["人民广场", "南京东路"] },
      landmarks: [
        { name: "黄河路霓虹招牌", bearing: 290, meters: 28 },
        { name: "国际饭店", bearing: 250, meters: 180 },
        { name: "南京路灯火", bearing: 100, meters: 240 },
      ],
      shortLabel: "原4 夜景",
      selectedCandidate: 0,
      rainCandidate: 2,
      comicCandidate: 3,
      candidates: [
        { id: "taishengyuan", name: "苔圣园 · 黄河路", poiId: "B00153C454", lnglat: [121.47116, 31.234005], photo: "assets/img/spot-taishengyuan.jpg", photoPos: "center 42%", tag: "原味霓虹", openHours: "11:00–14:00, 17:00–21:30", phone: "021-6327-XXXX", indoor: false, publicSpace: false, crowdHot: false, logistics: { grade: "B+", parking: "2 处 · 180m", food: "27 家", toilet: "2 处", capacity: "A+" }, scores: { fit: 95, route: 84, rep: 88, logistics: 80 } },
        { id: "yunnan", name: "云南南路夜市街口", poiId: "BZAFR0024G", lnglat: [121.481056, 31.22723], photo: "assets/img/spot-nanjing-road.jpg", photoPos: "center 80%", tag: "同风貌易外联", openHours: "00:00–24:00", phone: "公共街口 · 商户另约", indoor: false, publicSpace: true, crowdHot: false, logistics: { grade: "B", parking: "1 处 · 220m", food: "19 家", toilet: "1 处", capacity: "A" }, scores: { fit: 86, route: 90, rep: 74, logistics: 78 } },
        { id: "peace-bar", name: "南京东路复古爵士廊", poiId: "B0FFF5VNSV", lnglat: [121.47949, 31.23598], photo: "assets/img/spot-taishengyuan.jpg", photoPos: "center 18%", tag: "雨天室内夜戏", openHours: "17:00–23:00", phone: "南京路步行街", indoor: true, publicSpace: false, crowdHot: false, logistics: { grade: "A-", parking: "2 处 · 100m", food: "14 家", toilet: "2 处", capacity: "A" }, scores: { fit: 82, route: 88, rep: 90, logistics: 86 } },
        {
          id: "chedun-nanjing",
          name: "车墩影视基地 · 南京路街景",
          poiId: "B00155L2Y6",
          lnglat: [121.226685, 31.011052],
          photo: "assets/img/spot-nanjing-road.jpg",
          photoPos: "center 40%",
          tag: "跨区影视城 · 漫剧初始锚定",
          openHours: "09:00–17:00",
          phone: "松江车墩影视基地",
          indoor: false,
          publicSpace: true,
          crowdHot: false,
          comicOnly: true,
          geoMeta: { district: "松江区", businessAreas: ["车墩"] },
          targetName: "南京路街景牌坊",
          targetLnglat: [121.22705, 31.01148],
          cameraSpecs: [
            { name: "街景东侧", bearing: 90, meters: 70 },
            { name: "街景北侧", bearing: 10, meters: 80 },
            { name: "城门回望", bearing: 200, meters: 90 },
          ],
          landmarks: [
            { name: "南京路街景牌坊", bearing: 270, meters: 40 },
            { name: "石库门骑楼", bearing: 230, meters: 85 },
            { name: "影视城城门", bearing: 90, meters: 160 },
          ],
          logistics: { grade: "B", parking: "片区内", food: "6 家", toilet: "1 处", capacity: "B" },
          scores: { fit: 40, route: 8, rep: 70, logistics: 40 },
        }
      ]
    },
    {
      id: "bookstore",
      scriptNo: 5,
      no: 5,
      matchKey: "书店",
      scriptOrder: "原第 5 幕 · 宽窗上午",
      name: "福州路旧书店",
      poiId: "B0FFLPX4S0",
      storyTime: "10:00",
      time: "09:40",
      light: "日间侧光",
      slot: "wide",
      dur: 1.1,
      color: "#3f78ff",
      photo: "assets/img/spot-nanjing-road.jpg",
      status: "可拍",
      openHours: "09:30–18:00",
      phone: "021-6322-XXXX（福州路店）",
      crowdHot: false,
      targetName: "福州路旧书店门头",
      targetLnglat: [121.4826, 31.2322],
      logistics: { grade: "A", parking: "2 处 · 90m", food: "16 家", toilet: "1 处", capacity: "B+" },
      continuity: { dist: "距上镜 1.1 km", walk: "步行 16 分", tone: "文化街区木书架", pass: true },
      mood: "木书架缝里的日光，海派旧书铺纪实",
      beat: "隔着书架对质一句地名",
      beatEn: "confronting each other through a gap in the shelves",
      geoMeta: { district: "黄浦区", businessAreas: ["人民广场"] },
      landmarks: [
        { name: "福州路旧书店门头", bearing: 260, meters: 25 },
        { name: "木书架", bearing: 240, meters: 12 },
        { name: "福州路文化街", bearing: 70, meters: 180 },
      ],
      shortLabel: "原5 书店",
      selectedCandidate: 0,
      rainCandidate: 0,
      candidates: [
        { id: "fuzhou-book", name: "福州路旧书店", poiId: "B0FFLPX4S0", lnglat: [121.481479, 31.23332], photo: "assets/img/spot-nanjing-road.jpg", photoPos: "center 72%", tag: "09:30 开门", openHours: "09:30–18:00", phone: "上海书城福州路店", indoor: true, publicSpace: false, crowdHot: false, logistics: { grade: "A", parking: "2 处 · 90m", food: "16 家", toilet: "1 处", capacity: "B+" }, scores: { fit: 93, route: 92, rep: 84, logistics: 82 } },
        { id: "shandong-book", name: "山东路古籍书店", poiId: "B00153CA7F", lnglat: [121.482752, 31.233777], photo: "assets/img/spot-nanjing-road.jpg", photoPos: "center 28%", tag: "更早开门", openHours: "09:00–18:00", phone: "上海古籍书店", indoor: true, publicSpace: false, crowdHot: false, logistics: { grade: "B+", parking: "1 处 · 150m", food: "11 家", toilet: "1 处", capacity: "B" }, scores: { fit: 88, route: 90, rep: 80, logistics: 79 } },
        { id: "fuzhou-indoor", name: "福州路文创阅读室", poiId: "B0FFHK7W1H", lnglat: [121.482951, 31.234079], photo: "assets/img/spot-nanjing-road.jpg", photoPos: "center 50%", tag: "室内 · 营业更晚", openHours: "10:00–21:00", phone: "外文书店福州路总店", indoor: true, publicSpace: false, crowdHot: false, logistics: { grade: "A", parking: "2 处 · 70m", food: "13 家", toilet: "2 处", capacity: "B+" }, scores: { fit: 84, route: 89, rep: 78, logistics: 86 } }
      ]
    },
    {
      id: "reunion",
      scriptNo: 6,
      no: 6,
      matchKey: "重逢",
      scriptOrder: "原第 6 幕 · 强黄昏",
      name: "苏州河重逢",
      poiId: "B0IATO6B5M",
      storyTime: "17:40",
      time: "18:00",
      light: "黄昏逆光",
      slot: "dusk",
      dur: 0.48,
      color: "#7c3aed",
      photo: "assets/img/spot-waibaidu-bridge.jpg",
      status: "可拍",
      openHours: "00:00–24:00",
      phone: "公共桥梁 · 无需预约",
      crowdHot: false,
      targetName: "苏州河河口",
      targetLnglat: [121.4888, 31.2432],
      logistics: { grade: "A-", parking: "2 处 · 200m", food: "11 家", toilet: "1 处", capacity: "B+" },
      continuity: { dist: "距上镜 1.6 km", walk: "车程 7 分", tone: "苏州河同岸滨水", pass: true },
      mood: "同一日落里的河面重逢，与桥上那场同侧收束",
      beat: "河口再次碰面",
      beatEn: "they meet again at the river mouth",
      geoMeta: { district: "黄浦区", businessAreas: ["北外滩", "外滩"] },
      landmarks: [
        { name: "乍浦路桥", bearing: 250, meters: 40 },
        { name: "苏州河河口", bearing: 220, meters: 120 },
        { name: "陆家嘴天际线", bearing: 80, meters: 900 },
        { name: "东方明珠", bearing: 95, meters: 1100 },
      ],
      shortLabel: "原6 重逢",
      selectedCandidate: 0,
      rainCandidate: 2,
      candidates: [
        { id: "zhapu-bridge", name: "乍浦路桥 · 同岸", poiId: "B0IATO6B5M", lnglat: [121.487771, 31.244224], photo: "assets/img/spot-waibaidu-bridge.jpg", photoPos: "center 58%", tag: "与桥场同侧", openHours: "00:00–24:00", phone: "公共桥梁 · 无需预约", indoor: false, publicSpace: true, crowdHot: false, logistics: { grade: "A-", parking: "2 处 · 200m", food: "11 家", toilet: "1 处", capacity: "B+" }, scores: { fit: 88, route: 96, rep: 72, logistics: 84 } },
        { id: "lujiazui", name: "陆家嘴滨江步道", poiId: "B001533722", lnglat: [121.49596, 31.23670], photo: "assets/img/spot-bund.jpg", photoPos: "center 50%", tag: "剧情序对岸 · 要过江", openHours: "00:00–24:00", phone: "滨江公共空间", indoor: false, publicSpace: true, crowdHot: true, logistics: { grade: "B", parking: "4 处 · 300m", food: "20 家", toilet: "3 处", capacity: "A" }, scores: { fit: 97, route: 38, rep: 92, logistics: 58 } },
        { id: "river-cafe", name: "四川路河滨咖啡馆", poiId: "B0HDLMVTDX", lnglat: [121.489792, 31.235373], photo: "assets/img/spot-taishengyuan.jpg", photoPos: "center 48%", tag: "雨天室内备选", openHours: "08:00–22:00", phone: "Dugout Coffee", indoor: true, publicSpace: false, crowdHot: false, logistics: { grade: "A", parking: "1 处 · 60m", food: "9 家", toilet: "1 处", capacity: "B" }, scores: { fit: 80, route: 90, rep: 84, logistics: 91 } }
      ]
    }
  ],

  // 剧播后高德 personal_map 顺路插值商户
  nearbyMerchants: [
    { name: "杏花楼（福州路总店）", category: "本帮老字号", rating: "4.7", near: "距书店 240m", bind: "bookstore", bearing: 40, meters: 240, poiId: "B00154DFBW", ll: [121.483811, 31.234096] },
    { name: "和平饭店老年爵士酒吧", category: "复古酒廊", rating: "4.8", near: "距外滩 190m", bind: "bund", bearing: 200, meters: 190, poiId: "B00154DRA8", ll: [121.489233, 31.239098] },
    { name: "国际饭店西饼屋", category: "人气甜点", rating: "4.8", near: "距黄河路 150m", bind: "taishengyuan", bearing: 80, meters: 150, poiId: "B00155R1GE", ll: [121.471513, 31.233654] },
  ],

  // 相对主候选的方位和距离。接 maps_around_search 后可整表替换。
  aroundPois: {
    waibaidu: [
      { kind: "parking", name: "外白渡桥下停车", bearing: 150, meters: 120 },
      { kind: "food", name: "北岸咖啡补给", bearing: 210, meters: 180 },
      { kind: "toilet", name: "北岸公厕", bearing: 15, meters: 90 },
      { kind: "hotel", name: "外滩附近酒店", bearing: 250, meters: 420 },
    ],
    bund: [
      { kind: "parking", name: "中山东路停车", bearing: 190, meters: 160 },
      { kind: "food", name: "外滩源简餐", bearing: 280, meters: 140 },
      { kind: "toilet", name: "观景平台公厕", bearing: 70, meters: 80 },
      { kind: "hotel", name: "和平饭店", bearing: 210, meters: 190 },
      { kind: "food", name: "沿岸餐厅", bearing: 120, meters: 360 },
    ],
    teahouse: [
      { kind: "parking", name: "九江路停车", bearing: 100, meters: 140 },
      { kind: "food", name: "茶馆隔壁面馆", bearing: 40, meters: 70 },
      { kind: "toilet", name: "商场卫生间", bearing: 220, meters: 110 },
      { kind: "hotel", name: "南京路商务酒店", bearing: 300, meters: 380 },
    ],
    taishengyuan: [
      { kind: "parking", name: "黄河路停车", bearing: 160, meters: 180 },
      { kind: "food", name: "夜宵补给", bearing: 30, meters: 90 },
      { kind: "toilet", name: "街口公厕", bearing: 250, meters: 130 },
      { kind: "hotel", name: "国际饭店", bearing: 90, meters: 150 },
    ],
    bookstore: [
      { kind: "parking", name: "福州路停车", bearing: 120, meters: 90 },
      { kind: "food", name: "书店旁咖啡", bearing: 200, meters: 60 },
      { kind: "toilet", name: "文化街公厕", bearing: 10, meters: 150 },
      { kind: "hotel", name: "福州路旅馆", bearing: 300, meters: 340 },
    ],
    reunion: [
      { kind: "parking", name: "四川路桥下停车", bearing: 140, meters: 200 },
      { kind: "food", name: "河滨简餐", bearing: 260, meters: 160 },
      { kind: "toilet", name: "步道公厕", bearing: 40, meters: 110 },
      { kind: "hotel", name: "北外滩酒店", bearing: 20, meters: 460 },
    ],
  },

  // 对标剧参考（可计算风格画像 + 防幻觉核验）
  reference: {
    mode: "drama", // drama | landmark
    query: "《繁花》黄河路夜戏 · 苏州河黄昏",
    presets: [
      { label: "《繁花》黄河路夜戏", mode: "drama", query: "《繁花》黄河路夜戏 · 苏州河黄昏" },
      { label: "外白渡桥 · 滨水钢桥", mode: "landmark", query: "外白渡桥（手动对标地标 · B00155IL1T）" },
    ],
    verifiedSpots: [
      { name: "黄河路苔圣园原址", poiId: "B00153C454", state: "样例地点", stateTone: "ok", note: "样例里的地点编号，不是这次检索" },
      { name: "外白渡桥北岸步道", poiId: "B00155IL1T", state: "样例地点", stateTone: "ok", note: "样例里的滨水机位，适合黄昏逆光" },
      { name: "至真园三楼包间内景", poiId: "—", state: "无实景坐标", stateTone: "warn", note: "无实景坐标，不建议外拍" },
    ],
    styleMetrics: [
      { label: "6 位 typecode 类目匹配", value: 96, desc: "餐饮街区 050100 / 历史桥梁 110202" },
      { label: "500m 业态向量余弦相似度", value: 91, desc: "老字号 38% · 咖啡茶饮 24% · 文化场馆 19%" },
      { label: "200m 开阔 / 滨水代理指标", value: 100, desc: "水系 + 桥梁 + 观景步道均命中" },
    ],
    substitutes: [
      { id: "sub-zhapu", targetScene: "waibaidu", candIdx: 1, name: "乍浦路桥南岸", sim: "93%", why: "同为历史钢桥机位，晚高峰人流更低，可替换外白渡桥这一幕" },
      { id: "sub-yunnan", targetScene: "taishengyuan", candIdx: 1, name: "云南南路夜市街口", sim: "89%", why: "周边餐饮老字号接近，外联难度更低" },
    ],
    // 输入关键词命中后切换整套原址、替代点与地图圈；余弦相似度由两侧 mix 现算
    profiles: [
      {
        id: "fanhua",
        title: "《繁花》黄河路夜戏",
        keywords: ["繁花", "黄河路"],
        typecode: { value: 96, desc: "餐饮街区 050100 / 历史桥梁 110202" },
        openIndex: { value: 100, desc: "水系 + 桥梁 + 观景步道均命中" },
        verifiedSpots: [
          { name: "黄河路苔圣园原址", poiId: "B00153C454", state: "样例地点", stateTone: "ok", note: "样例里的地点编号，不是这次检索" },
          { name: "外白渡桥北岸步道", poiId: "B00155IL1T", state: "样例地点", stateTone: "ok", note: "样例里的滨水机位，适合黄昏逆光，不表示原剧拍摄时刻" },
          { name: "至真园三楼包间内景", poiId: "—", state: "无实景坐标", stateTone: "warn", note: "无实景坐标，不建议外拍" },
        ],
        pairs: [
          { originScene: "taishengyuan", originCand: 0, originName: "黄河路苔圣园原址", subScene: "taishengyuan", subCand: 1, why: "老字号餐饮占比接近，外联难度更低，可替换黄河路这一幕" },
          { originScene: "waibaidu", originCand: 0, originName: "外白渡桥", subScene: "waibaidu", subCand: 1, why: "同为历史钢桥机位，晚高峰人流更低，可替换外白渡桥这一幕" },
        ],
      },
      {
        id: "waibaidu-landmark",
        title: "外白渡桥 · 滨水钢桥",
        keywords: ["外白渡", "滨水钢桥"],
        typecode: { value: 98, desc: "历史桥梁 110202 精准匹配" },
        openIndex: { value: 100, desc: "200m 内水系、桥梁、观景步道均命中" },
        verifiedSpots: [
          { name: "外白渡桥", poiId: "B00155IL1T", state: "样例地点", stateTone: "ok", note: "样例里的地点编号，不是这次检索" },
          { name: "乍浦路桥南岸", poiId: "B0FFF7M0EA", state: "高德地点", stateTone: "ok", note: "对应乍浦路桥实景点" },
          { name: "车墩影视钢桥布景", poiId: "—", state: "无实景坐标", stateTone: "warn", note: "无实景坐标，不建议外拍" },
        ],
        pairs: [
          { originScene: "waibaidu", originCand: 0, originName: "外白渡桥", subScene: "waibaidu", subCand: 1, why: "同侧历史钢桥，距河口更近，客流低于外白渡桥" },
        ],
      },
    ],
  },

  tradeLabels: ["咖啡茶饮", "餐饮街区", "公园风景", "商务写字楼", "住宅小区", "文化场馆"],

  sceneMeta: {
    waibaidu: { typecode: "110202", typecodeLabel: "历史桥梁", openProxy: 100 },
    bund: { typecode: "110000", typecodeLabel: "风景名胜", openProxy: 100 },
    teahouse: { typecode: "050100", typecodeLabel: "餐饮街区", openProxy: 24 },
    taishengyuan: { typecode: "050100", typecodeLabel: "餐饮街区", openProxy: 36 },
    bookstore: { typecode: "140000", typecodeLabel: "科教文化", openProxy: 18 },
    reunion: { typecode: "110202", typecodeLabel: "历史桥梁", openProxy: 100 },
  },

  // 500m 六类业态占比，顺序与 tradeLabels 一致，各项之和为 100
  mixByCandidate: {
    waibaidu: [8, 12, 36, 6, 8, 30],
    "zhapu-south": [14, 18, 28, 10, 14, 16],
    "post-museum": [12, 10, 8, 18, 14, 38],
    bund: [22, 14, 28, 18, 6, 12],
    "bund-north": [16, 20, 18, 22, 14, 10],
    "bund-art": [20, 16, 6, 28, 10, 20],
    "jiujiang-tea": [26, 34, 4, 12, 10, 14],
    "hankou-tea": [22, 30, 4, 14, 16, 14],
    "bundyuan-terrace": [18, 22, 20, 16, 8, 16],
    taishengyuan: [24, 38, 6, 8, 5, 19],
    yunnan: [16, 32, 5, 14, 20, 13],
    "peace-bar": [20, 24, 2, 18, 12, 24],
    "fuzhou-book": [12, 8, 4, 10, 14, 52],
    "shandong-book": [10, 12, 4, 8, 18, 48],
    "fuzhou-indoor": [16, 10, 2, 14, 16, 42],
    "zhapu-bridge": [10, 14, 34, 6, 10, 26],
    lujiazui: [8, 6, 22, 42, 4, 18],
    "river-cafe": [28, 18, 16, 14, 8, 16],
    "chedun-nanjing": [6, 8, 14, 4, 18, 50],
  },

  // bearing：从主地标指向机位的方位角（度）；meters：离主地标的距离
  cameraSpecs: {
    waibaidu: [
      { name: "东岸步道", bearing: 75, meters: 160 },
      { name: "北岸观景", bearing: 350, meters: 180 },
      { name: "桥西桥头", bearing: 250, meters: 130 },
    ],
    bund: [
      { name: "外滩石栏", bearing: 260, meters: 240 },
      { name: "北外滩绿带", bearing: 330, meters: 200 },
      { name: "陆家嘴回头", bearing: 90, meters: 170 },
    ],
    teahouse: [
      { name: "对街东侧", bearing: 90, meters: 80 },
      { name: "街口北侧", bearing: 10, meters: 90 },
      { name: "街口西侧", bearing: 260, meters: 85 },
    ],
    taishengyuan: [
      { name: "招牌对街", bearing: 110, meters: 70 },
      { name: "路口北侧", bearing: 20, meters: 80 },
      { name: "路口西侧", bearing: 250, meters: 75 },
    ],
    bookstore: [
      { name: "门前东侧", bearing: 80, meters: 65 },
      { name: "福州路北侧", bearing: 350, meters: 70 },
      { name: "书店西侧", bearing: 250, meters: 60 },
    ],
    reunion: [
      { name: "同岸东侧", bearing: 70, meters: 150 },
      { name: "同岸北侧", bearing: 340, meters: 160 },
      { name: "对岸机位", bearing: 120, meters: 220 },
    ],
  },

  // Spatial Trace 可追溯决策日志（在可叠加抽屉中展示）
  traces: [
    {
      sceneId: "bund",
      step: "01",
      stage: "避峰重排 × 开阔机位",
      api: "maps_around_search · 200m",
      ms: "142ms",
      result: "锁定 B0FFFR6GDS（外滩观景平台）",
      reason: "剧情序把清晨倒叙放在开场黄昏之后。避峰权重把热门外滩从白天高峰挪到 06:00，机位望向浦东天际线。",
      eliminated: "淘汰候选 C（滨江码头施工围挡，开阔度不足）"
    },
    {
      sceneId: "bookstore",
      step: "02",
      stage: "宽窗插空 × 营业时间",
      api: "Web API 2.0 POI 详情 · business",
      ms: "156ms",
      result: "锁定上海书城福州路店（B0FFLPX4S0）",
      reason: "书店 09:30–18:00。清晨场结束后插入上午宽窗，避免拖到黄昏强光影窗。",
      eliminated: "淘汰 18:00 后才开门的候选，盖不住上午档"
    },
    {
      sceneId: "teahouse",
      step: "03",
      stage: "分段营业窗",
      api: "Web API 2.0 POI 详情 · business",
      ms: "168ms",
      result: "锁定九江路老式茶馆（B0JKA5GUMN）",
      reason: "分段营业 11:00–14:00、17:00–21:00。午市窗口紧接书店，不占用 17:15 逆光窗。",
      eliminated: "外滩源露台茶座白天落入 10:00–17:00 避峰带，默认不选"
    },
    {
      sceneId: "waibaidu",
      step: "04",
      stage: "双向量光影耦合",
      api: "开阔机位拓扑 × 本地 GCJ-02 太阳几何",
      ms: "94ms",
      result: "锁定 B00155IL1T（外白渡桥）",
      reason: "机位指向桥主跨。17:15 太阳方位与视线夹角落在黄昏逆光窗，并避开外滩 10:00–17:00 客流高峰。",
      eliminated: "淘汰 17:00 闭馆、盖不住逆光窗的室内候选（晴天）"
    },
    {
      sceneId: "reunion",
      step: "05",
      stage: "同侧收束 × 过江惩罚",
      api: "路径规划 2.0",
      ms: "188ms",
      result: "锁定乍浦路桥同岸机位（B0IATO6B5M）",
      reason: "剧情序贪心会选陆家嘴对岸，过江把第二个黄昏拆到第二天。同岸桥位可接在外白渡桥后 10 分钟内。",
      eliminated: "陆家嘴滨江步道剧情契合更高，但过江耗时超黄金转场圈"
    },
    {
      sceneId: "taishengyuan",
      step: "06",
      stage: "夜景窗 × 联合求解",
      api: "路径规划 2.0 × 联合选点",
      ms: "210ms",
      result: "锁定 B00153C454（苔圣园 · 黄河路）",
      reason: "分段营业到 21:30。排在两场黄昏之后，全天从跨 2 天收成 1 天，热门点留在避峰窗外。",
      eliminated: "「至真园三楼包间」无实景坐标，不建议外拍"
    }
  ],
};

// 与主样例共用同一份剧本文本，保证默认载入与选择「上海 · 外滩晨昏」完全一致
window.LENSPIN_WORKSPACE.project.scriptText = window.LENSPIN_WORKSPACE.cityPresets[0].scriptText;

