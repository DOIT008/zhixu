// 15 组纸色 × 专属精致排版方案（01–14 来自用户方案 + 15 纯白 #FFFFFF）
// 供预览脚本生成实机效果图；确认后再把同一份配置与 CSS 迁到 src/renderer/。

const SCHEMES = [
  {
    num: '01', key: 'rouhe', name: '柔和暖白', darkName: '暖雾墨',
    font: 'sans',
    light: '#FAFAF8', dark: '#232527', badge: '最简洁耐看',
    desc: '近乎纯白的暖白，书卷感最淡、最亮。',
    layout: '编辑部清样',
    layoutDesc: '居中细线题头，01 / 等宽眉标章节，浅底细线提示块，行距 1.9',
    lightVars: { paper:'#fafaf8', ink:'#353431', accent:'#b5a999', strong:'#8d8070', hair:'rgba(140,130,115,.15)', laid:'rgba(140,130,115,.011)', spine:'rgba(120,110,95,.05)', soft:'rgba(181,169,153,.05)', alt:'#f2f1ee' },
    darkVars:  { paper:'#232527', ink:'#e5e4e1', accent:'#9d9689', strong:'#c2bbae', hair:'rgba(220,215,205,.14)', laid:'rgba(220,215,205,.014)', spine:'rgba(0,0,0,.28)', soft:'rgba(157,150,137,.09)', alt:'#2c2f32' },
  },
  {
    num: '02', key: 'ziran', name: '自然米白', darkName: '米岩灰',
    font: 'serif',
    light: '#F7F6F2', dark: '#282723', badge: '最适合长期阅读',
    desc: '带一点自然米调的白，比柔和暖白更沉稳。',
    layout: '书卷长读',
    layoutDesc: '居中题头 + 短金线，左竖线章节，首行缩进 2em，行距 2.02',
    lightVars: { paper:'#f7f6f2', ink:'#36322b', accent:'#a99a78', strong:'#7f704f', hair:'rgba(150,135,100,.15)', laid:'rgba(150,135,100,.012)', spine:'rgba(130,115,82,.06)', soft:'rgba(169,154,120,.05)', alt:'#efede5' },
    darkVars:  { paper:'#282723', ink:'#e6e2d7', accent:'#b8a782', strong:'#dbcbab', hair:'rgba(225,212,180,.14)', laid:'rgba(225,212,180,.015)', spine:'rgba(0,0,0,.28)', soft:'rgba(184,167,130,.09)', alt:'#32312c' },
  },
  {
    num: '03', key: 'qingleng', name: '清透冷白', darkName: '冷石黑',
    font: 'sans',
    light: '#F5F6F7', dark: '#22272B', badge: '',
    desc: '微冷调白纸，配灰蓝色标，与暗色玻璃外框最搭。',
    layout: '冷调技术文档',
    layoutDesc: '左对齐标题配 2px 底线，§01 编号章节，全框细线表格，行距 1.82',
    lightVars: { paper:'#f5f6f7', ink:'#2d3238', accent:'#7d91a3', strong:'#52697f', hair:'rgba(100,125,150,.15)', laid:'rgba(100,125,150,.011)', spine:'rgba(80,105,130,.05)', soft:'rgba(125,145,163,.05)', alt:'#eceef0' },
    darkVars:  { paper:'#22272b', ink:'#e1e7ec', accent:'#8fa8bd', strong:'#b8cde0', hair:'rgba(190,215,235,.14)', laid:'rgba(190,215,235,.015)', spine:'rgba(0,0,0,.28)', soft:'rgba(143,168,189,.09)', alt:'#2c333a' },
  },
  {
    num: '04', key: 'danya', name: '淡雅纸黄', darkName: '古纸墨',
    font: 'fang',
    light: '#F3F1EB', dark: '#2A2823', badge: '',
    desc: '六色里纸味最足的一档，浅浅的米黄，接近纸浆本色。',
    layout: '纸浆手记',
    layoutDesc: '双线题头，「一、」中文数字章节配底线，引文上下细线，行距 1.98',
    lightVars: { paper:'#f3f1eb', ink:'#352f24', accent:'#b59b6b', strong:'#8a7448', hair:'rgba(155,132,86,.16)', laid:'rgba(155,132,86,.013)', spine:'rgba(135,112,68,.06)', soft:'rgba(181,155,107,.05)', alt:'#eae6da' },
    darkVars:  { paper:'#2a2823', ink:'#e9e3d4', accent:'#c7b087', strong:'#e2cfa9', hair:'rgba(230,210,175,.14)', laid:'rgba(230,210,175,.015)', spine:'rgba(0,0,0,.28)', soft:'rgba(199,176,135,.09)', alt:'#35332c' },
  },
  {
    num: '05', key: 'jijian', name: '极简雾白', darkName: '雾石灰',
    font: 'sans',
    light: '#F8F9F8', dark: '#232728', badge: '最清爽现代',
    desc: '中性雾白，几乎不偏色，配灰青细标，极简克制。',
    layout: '极简主义排印',
    layoutDesc: '无眉标无序号，大字距标题 + 一条细线，纯留白分段，无框表格',
    lightVars: { paper:'#f8f9f8', ink:'#2f3433', accent:'#87958f', strong:'#5c6c66', hair:'rgba(110,130,122,.15)', laid:'rgba(110,130,122,.010)', spine:'rgba(90,110,102,.05)', soft:'rgba(135,149,143,.04)', alt:'#eff1ef' },
    darkVars:  { paper:'#232728', ink:'#e3e8e5', accent:'#9db0a8', strong:'#c5d4cd', hair:'rgba(205,222,215,.13)', laid:'rgba(205,222,215,.012)', spine:'rgba(0,0,0,.28)', soft:'rgba(157,176,168,.08)', alt:'#2d3233' },
  },
  {
    num: '06', key: 'nuanhui', name: '高级暖灰', darkName: '深暖灰',
    font: 'serif',
    light: '#F6F4F0', dark: '#252422', badge: '最有高级感',
    desc: '低饱和暖灰纸，压得住强光，长时间阅读最不刺眼。',
    layout: '杂志专栏',
    layoutDesc: '左对齐大标题 + 眉标，01 — 章节横线，首字下沉，斜体引文配细金线',
    lightVars: { paper:'#f6f4f0', ink:'#34302b', accent:'#9b8e7b', strong:'#756855', hair:'rgba(130,118,98,.15)', laid:'rgba(130,118,98,.011)', spine:'rgba(110,98,80,.05)', soft:'rgba(155,142,123,.05)', alt:'#edeae3' },
    darkVars:  { paper:'#252422', ink:'#e7e2d8', accent:'#b3a48c', strong:'#d5c7b0', hair:'rgba(225,212,190,.14)', laid:'rgba(225,212,190,.014)', spine:'rgba(0,0,0,.28)', soft:'rgba(179,164,140,.09)', alt:'#302e2b' },
  },
  {
    num: '07', key: 'xuewu', name: '雪雾白', darkName: '月影灰',
    font: 'sans',
    light: '#F5F7F8', dark: '#222831', badge: '重点推荐',
    desc: '轻微蓝灰倾向，干净而不冰冷。很适合现代技术写作软件。',
    layout: '现代技术写作',
    layoutDesc: '居中细线题头，01. 蓝灰数字章节，浅底细左边框提示，行距 1.92',
    lightVars: { paper:'#f5f7f8', ink:'#2e343b', accent:'#7f93a6', strong:'#586f85', hair:'rgba(90,110,130,.14)', laid:'rgba(90,110,130,.012)', spine:'rgba(70,90,110,.06)', soft:'rgba(127,147,166,.05)', alt:'#edf0f2' },
    darkVars:  { paper:'#222831', ink:'#e1e6eb', accent:'#8fa8bf', strong:'#b3c6d8', hair:'rgba(190,210,230,.14)', laid:'rgba(190,210,230,.016)', spine:'rgba(0,0,0,.28)', soft:'rgba(143,168,191,.09)', alt:'#2c3440' },
  },
  {
    num: '08', key: 'yunduo', name: '云朵白', darkName: '雾霾蓝',
    font: 'sans',
    light: '#F9FAFA', dark: '#263440', badge: '',
    desc: '清透、安静，有一点柔和未来主义的气息。',
    layout: '轻盈未来感',
    layoutDesc: '渐变细线题头，居中短横章节，圆角淡蓝引文，极简横线表格',
    lightVars: { paper:'#f9fafa', ink:'#2c353d', accent:'#7a97ab', strong:'#51758e', hair:'rgba(90,120,145,.14)', laid:'rgba(90,120,145,.012)', spine:'rgba(70,100,125,.06)', soft:'rgba(122,151,171,.05)', alt:'#eff2f4' },
    darkVars:  { paper:'#263440', ink:'#e0e8ee', accent:'#8fb0c6', strong:'#b4cde0', hair:'rgba(190,215,232,.14)', laid:'rgba(190,215,232,.016)', spine:'rgba(0,0,0,.28)', soft:'rgba(143,176,198,.09)', alt:'#314252' },
  },
  {
    num: '09', key: 'yangpi', name: '羊皮白', darkName: '深岩灰',
    font: 'serif',
    light: '#F4F2EC', dark: '#292A28', badge: '最适合长期阅读',
    desc: '偏书籍编辑美学，适合长篇文章、知识整理和阅读。',
    layout: '书籍编辑美学',
    layoutDesc: '双线题头，Chapter 01 章节眉标 + 双线左竖线，双线引文，三线表',
    lightVars: { paper:'#f4f2ec', ink:'#37342c', accent:'#b4a68a', strong:'#8b7d62', hair:'rgba(145,132,105,.15)', laid:'rgba(145,132,105,.012)', spine:'rgba(125,112,85,.06)', soft:'rgba(180,166,138,.05)', alt:'#edeae1' },
    darkVars:  { paper:'#292a28', ink:'#e8e3d7', accent:'#c2b294', strong:'#dfceb0', hair:'rgba(225,210,180,.14)', laid:'rgba(225,210,180,.016)', spine:'rgba(0,0,0,.28)', soft:'rgba(194,178,148,.09)', alt:'#343632' },
  },
  {
    num: '10', key: 'yinshuang', name: '银霜白', darkName: '银石灰',
    font: 'sans',
    light: '#F2F4F5', dark: '#272C31', badge: '',
    desc: '中性、理性、极简，比较接近高端专业软件的气质。',
    layout: '专业软件手册',
    layoutDesc: '左对齐标题 + 顶部 2px 色条，01 编号章节配底线，全框细线表格',
    lightVars: { paper:'#f2f4f5', ink:'#2f3539', accent:'#93a1aa', strong:'#687a85', hair:'rgba(110,125,135,.15)', laid:'rgba(110,125,135,.012)', spine:'rgba(90,105,115,.06)', soft:'rgba(147,161,170,.05)', alt:'#e9edf0' },
    darkVars:  { paper:'#272c31', ink:'#e2e6ea', accent:'#9fb0bb', strong:'#c2d0d9', hair:'rgba(200,215,225,.14)', laid:'rgba(200,215,225,.016)', spine:'rgba(0,0,0,.28)', soft:'rgba(159,176,187,.09)', alt:'#323940' },
  },
  {
    num: '11', key: 'bohe', name: '薄荷雾白', darkName: '森林墨灰',
    font: 'kai',
    light: '#F3F7F4', dark: '#222B27', badge: '最有个性',
    desc: '一点点自然绿调，清新但不鲜艳，具有独特辨识度。',
    layout: '自然清雅笺',
    layoutDesc: '宽字距题头，壹 / 贰 中文数字章节，圆角浅绿引文，行距 2.02',
    lightVars: { paper:'#f3f7f4', ink:'#2c3732', accent:'#8aae9b', strong:'#5e8872', hair:'rgba(95,135,112,.14)', laid:'rgba(95,135,112,.012)', spine:'rgba(75,115,92,.06)', soft:'rgba(138,174,155,.05)', alt:'#eaf1ec' },
    darkVars:  { paper:'#222b27', ink:'#dfe9e3', accent:'#9ac4ae', strong:'#bfe0ce', hair:'rgba(190,225,205,.14)', laid:'rgba(190,225,205,.016)', spine:'rgba(0,0,0,.28)', soft:'rgba(154,196,174,.09)', alt:'#2d3933' },
  },
  {
    num: '12', key: 'xiangbin', name: '香槟白', darkName: '午夜咖灰',
    font: 'serif',
    light: '#F7F4EE', dark: '#2B2926', badge: '最有高级感',
    desc: '暖调高级感，适合喜欢柔和、温润、不冰冷的用户。',
    layout: '温润典藏',
    layoutDesc: '双细线题头，Ⅰ. 罗马数字章节配琥珀竖线，首字下沉，行距 1.98',
    lightVars: { paper:'#f7f4ee', ink:'#38332b', accent:'#c2ae8d', strong:'#9a8463', hair:'rgba(155,135,100,.15)', laid:'rgba(155,135,100,.012)', spine:'rgba(135,115,80,.06)', soft:'rgba(194,174,141,.05)', alt:'#f0ebe1' },
    darkVars:  { paper:'#2b2926', ink:'#e9e2d5', accent:'#cbb694', strong:'#e4d1b0', hair:'rgba(230,210,180,.14)', laid:'rgba(230,210,180,.016)', spine:'rgba(0,0,0,.28)', soft:'rgba(203,182,148,.09)', alt:'#37342f' },
  },
  {
    num: '13', key: 'jiguang', name: '极光雾白', darkName: '深空蓝灰',
    font: 'sans',
    light: '#F5F7FA', dark: '#202936', badge: '',
    desc: '带有一点深空科技感，但仍然克制，适合开发者知识库。',
    layout: '开发者知识库',
    layoutDesc: '// 知序 等宽眉标，01 // 章节，代码块左蓝线，斑马纹表格',
    lightVars: { paper:'#f5f7fa', ink:'#2c3440', accent:'#8599b8', strong:'#5c749c', hair:'rgba(95,120,155,.14)', laid:'rgba(95,120,155,.012)', spine:'rgba(75,100,135,.06)', soft:'rgba(133,153,184,.05)', alt:'#ebf0f7' },
    darkVars:  { paper:'#202936', ink:'#e1e7f0', accent:'#94accf', strong:'#bbcde8', hair:'rgba(195,215,240,.14)', laid:'rgba(195,215,240,.016)', spine:'rgba(0,0,0,.28)', soft:'rgba(148,172,207,.09)', alt:'#2b3748' },
  },
  {
    num: '14', key: 'zhenzhu', name: '珍珠白', darkName: '石墨黑灰',
    font: 'serif',
    light: '#F7F7F5', dark: '#1F2122', badge: '最简洁耐看',
    desc: '纯粹、克制、经典，几乎没有明显色彩倾向。',
    layout: '经典报刊排印',
    layoutDesc: '上下双细线题头，「一、」加粗章节 + 全宽细线，首行缩进，粗左线引文',
    lightVars: { paper:'#f7f7f5', ink:'#313332', accent:'#9da4a0', strong:'#737c77', hair:'rgba(115,125,120,.15)', laid:'rgba(115,125,120,.011)', spine:'rgba(95,105,100,.05)', soft:'rgba(157,164,160,.04)', alt:'#eeefed' },
    darkVars:  { paper:'#1f2122', ink:'#e3e5e3', accent:'#a8b0ac', strong:'#ccd3cf', hair:'rgba(210,220,215,.14)', laid:'rgba(210,220,215,.014)', spine:'rgba(0,0,0,.28)', soft:'rgba(168,176,172,.09)', alt:'#2a2d2e' },
  },
  {
    num: '15', key: 'chunbai', name: '纯白', darkName: '纯墨灰',
    font: 'sans',
    light: '#FFFFFF', dark: '#1C1E20', badge: '新增 · 纯白',
    desc: '不掺任何底色的一张白纸，只靠字重、留白与细线建立秩序。',
    layout: '纯白无饰',
    layoutDesc: '题头零装饰，粗标题 + 24px 呼吸，极淡灰底提示，仅横线表格',
    lightVars: { paper:'#ffffff', ink:'#25282c', accent:'#9aa3ad', strong:'#6d7782', hair:'rgba(110,120,130,.13)', laid:'rgba(110,120,130,.008)', spine:'rgba(90,100,110,.04)', soft:'rgba(154,163,173,.04)', alt:'#f6f7f8' },
    darkVars:  { paper:'#1c1e20', ink:'#e6e8eb', accent:'#96a1ac', strong:'#bcc5cf', hair:'rgba(210,218,226,.13)', laid:'rgba(210,218,226,.012)', spine:'rgba(0,0,0,.28)', soft:'rgba(150,161,172,.08)', alt:'#26292c' },
  },
];

// 每组纸色的单一字族（代码除外）：优先取 Windows / macOS 实际已装字体，
// 保证切换纸色时标题、正文、引文、表格、题头等整页字体同步变化。
const FONT_STACKS = {
  sans: '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Segoe UI", sans-serif',
  serif: '"SimSun", "Songti SC", "Noto Serif SC", "Source Han Serif SC", serif',
  fang: '"FangSong", "FangSong_GB2312", "STFangsong", "Noto Serif SC", serif',
  kai: '"KaiTi", "STKaiti", "Kaiti SC", "Noto Serif SC", serif',
};
const SERIF = FONT_STACKS.serif;
const SANS = FONT_STACKS.sans;
const KAI = FONT_STACKS.kai;
const FANG = FONT_STACKS.fang;
const MONO = '"Consolas", "SF Mono", monospace';

// 每组专属排版：标题字族/对齐/眉标/饰线、章节编号与边线、正文行距与缩进、
// 引文与提示块、表格线型、分隔纹样。统一通过 --decor-* 跟随纸色，亮暗主题共用。
// 每组专属排版：字族搭配、题头饰线、章节编号、正文行距与缩进、引文/提示块、表格线型。
// 书刊装饰层对字体与 h1::after / h2::before 有 !important，这里用更高 specificity + !important 覆盖。
const TYPOGRAPHY = {
  rouhe: `
    #preview h1 { font-family: ${SANS} !important; font-weight: 650; text-align: center; letter-spacing: .03em; font-size: 1.82em; }
    #preview h1::after { width: 40px !important; height: 1px !important; margin: .75em auto .1em !important; }
    #preview .book-meta { font-family: ${MONO} !important; letter-spacing: .22em; }
    #preview h2 { font-family: ${SANS} !important; font-weight: 600; font-size: 1.22em; padding: 0 0 .45em !important; margin: 2em 0 .7em; border-left: 0 !important; border-bottom: 1px solid var(--decor-hair) !important; }
    #preview h2::before { content: counter(book-chapter, decimal-leading-zero) ' /' !important; font-family: ${MONO} !important; font-size: .62em; font-weight: 500; color: var(--decor-strong); letter-spacing: .08em; margin-right: .7em; }
    #preview h3 { font-family: ${SANS} !important; font-size: 1.06em; color: var(--decor-strong); }
    #preview > p { font-family: ${SERIF} !important; line-height: 1.9; text-indent: 2em; letter-spacing: .01em; }
    #preview blockquote { font-family: ${SERIF} !important; border: 0 !important; border-left: 2px solid var(--decor-accent) !important; background: var(--decor-soft) !important; padding: .75em 1.1em !important; border-radius: 0 4px 4px 0; text-align: left !important; }
    #preview .vp-admonition { border-left: 4px solid var(--vp-admonition-bar, var(--decor-accent)) !important; }
    #preview hr::after { content: '—' !important; color: var(--decor-accent); letter-spacing: .2em; }
  `,
  ziran: `
    #preview h1 { font-family: ${SERIF} !important; font-weight: 600; text-align: center; letter-spacing: .08em; font-size: 1.95em; }
    #preview h1::after { width: 56px !important; height: 1px !important; margin: .8em auto 0 !important; }
    #preview h2 { font-family: ${SERIF} !important; font-weight: 600; font-size: 1.3em; padding-left: .65em !important; margin: 1.9em 0 .7em; border-left: 3px solid var(--decor-accent) !important; }
    #preview h2::before { content: '' !important; display: none !important; }
    #preview h3 { font-family: ${SERIF} !important; font-size: 1.12em; color: var(--decor-strong); }
    #preview > p { font-family: ${SERIF} !important; line-height: 2.02; text-indent: 2em; letter-spacing: .02em; }
    #preview blockquote { font-family: ${SERIF} !important; border: 0 !important; border-left: 1px solid var(--decor-accent) !important; background: transparent !important; padding: .5em 1.2em !important; text-align: left !important; }
    #preview hr::after { content: '❖' !important; color: var(--decor-accent); }
  `,
  qingleng: `
    #preview h1 { font-family: ${SANS} !important; font-weight: 650; text-align: left; letter-spacing: .01em; font-size: 1.86em; padding-bottom: .55em; border-bottom: 2px solid var(--decor-accent) !important; }
    #preview h1::after { display: none !important; }
    #preview .book-meta { font-family: ${MONO} !important; letter-spacing: .16em; }
    #preview h2 { font-family: ${SANS} !important; font-weight: 600; font-size: 1.22em; padding: .35em 0 .4em !important; margin: 1.9em 0 .65em; border-left: 0 !important; border-bottom: 1px solid var(--decor-hair) !important; }
    #preview h2::before { content: '§ ' counter(book-chapter, decimal-leading-zero) !important; font-family: ${MONO} !important; font-size: .7em; color: var(--decor-strong); margin-right: .5em; }
    #preview h3 { font-family: ${SANS} !important; color: var(--decor-strong); font-size: 1.06em; }
    #preview > p { font-family: ${SANS} !important; line-height: 1.82; text-indent: 0; letter-spacing: 0; }
    #preview table, #preview th, #preview td { border: 1px solid var(--decor-hair) !important; }
    #preview blockquote { font-family: ${SANS} !important; border: 1px solid var(--decor-hair) !important; border-left: 3px solid var(--decor-accent) !important; background: var(--decor-soft) !important; padding: .7em 1.1em !important; border-radius: 0; text-align: left !important; }
    #preview hr { height: 1px !important; background: var(--decor-hair); }
    #preview hr::after { content: none !important; }
  `,
  danya: `
    #preview h1 { font-family: ${SERIF} !important; font-weight: 600; text-align: center; letter-spacing: .14em; font-size: 1.9em; }
    #preview h1::after { width: 96px !important; height: 3px !important; border-top: 1px solid var(--decor-accent) !important; border-bottom: 1px solid var(--decor-accent) !important; background: transparent !important; margin: .8em auto 0 !important; }
    #preview h2 { font-family: ${SERIF} !important; font-weight: 600; font-size: 1.28em; padding: 0 0 .4em !important; margin: 1.9em 0 .7em; border-left: 0 !important; border-bottom: 1px solid var(--decor-hair) !important; }
    #preview h2::before { content: counter(book-chapter, cjk-ideographic) '、' !important; font-family: ${SERIF} !important; color: var(--decor-strong); margin-right: .4em; }
    #preview h3 { font-family: ${FANG} !important; font-size: 1.15em; color: var(--decor-strong); }
    #preview > p { font-family: ${FANG} !important; line-height: 1.98; text-indent: 2em; letter-spacing: .025em; font-size: 1.03em; }
    #preview blockquote { font-family: ${FANG} !important; border: 0 !important; border-top: 1px solid var(--decor-hair) !important; border-bottom: 1px solid var(--decor-hair) !important; background: transparent !important; padding: .7em 1em !important; text-align: left !important; }
    #preview hr::after { content: '◇ ◇ ◇' !important; color: var(--decor-accent); letter-spacing: .35em; }
  `,
  jijian: `
    #preview h1 { font-family: ${SANS} !important; font-weight: 600; text-align: left; letter-spacing: .06em; font-size: 1.9em; margin-bottom: 1.1em; }
    #preview h1::after { width: 100% !important; height: 1px !important; background: var(--decor-hair) !important; margin: .9em 0 0 !important; }
    #preview .book-meta { font-family: ${SANS} !important; letter-spacing: .12em; }
    #preview h2 { font-family: ${SANS} !important; font-weight: 600; font-size: 1.18em; padding: 1.1em 0 0 !important; margin: 2.2em 0 .6em; border: 0 !important; border-top: 1px solid var(--decor-hair) !important; }
    #preview h2::before { content: none !important; }
    #preview h3 { font-family: ${SANS} !important; font-weight: 500; font-size: 1.04em; color: var(--decor-strong); }
    #preview > p { font-family: ${SANS} !important; line-height: 1.92; text-indent: 0; letter-spacing: .015em; }
    #preview blockquote { font-family: ${SANS} !important; border: 0 !important; border-left: 1px solid var(--decor-hair) !important; background: transparent !important; padding: .3em 0 .3em 1.1em !important; text-align: left !important; }
    #preview .vp-admonition { border: 0 !important; border-top: 1px solid var(--decor-hair) !important; border-bottom: 1px solid var(--decor-hair) !important; background: var(--vp-admonition-bg, var(--decor-soft)) !important; box-shadow: inset 4px 0 0 var(--vp-admonition-bar, var(--decor-accent)); border-radius: 0; }
    #preview hr { height: 1px !important; background: var(--decor-hair); }
    #preview hr::after { content: none !important; }
  `,
  nuanhui: `
    #preview h1 { font-family: ${SERIF} !important; font-weight: 600; text-align: left; letter-spacing: .02em; font-size: 2.05em; line-height: 1.25; }
    #preview h1::after { width: 64px !important; height: 2px !important; margin: .8em 0 0 !important; }
    #preview .book-meta { font-family: ${SANS} !important; letter-spacing: .28em; }
    #preview h2 { font-family: ${SERIF} !important; font-weight: 600; font-size: 1.3em; padding: 0 !important; margin: 2em 0 .75em; border: 0 !important; }
    #preview h2::before { content: counter(book-chapter, decimal-leading-zero) ' —' !important; font-family: ${SANS} !important; font-size: .58em; letter-spacing: .14em; color: var(--decor-strong); display: block; margin: 0 0 .35em; }
    #preview h3 { font-family: ${SERIF} !important; color: var(--decor-strong); }
    #preview > p { font-family: ${SERIF} !important; line-height: 1.9; text-indent: 0; }
    #preview > p:first-of-type::first-letter { display: inline-block; float: none; font-family: Georgia, ${SERIF}; font-size: 2.2em; line-height: 1; vertical-align: -.12em; font-weight: 600; color: var(--decor-strong); padding-right: .12em; }
    #preview blockquote { font-family: ${SERIF} !important; border: 0 !important; border-left: 2px solid var(--decor-accent) !important; background: transparent !important; font-style: italic; padding: .3em 0 .3em 1.2em !important; text-align: left !important; }
    #preview hr::after { content: '· · ·' !important; color: var(--decor-accent); letter-spacing: .3em; }
  `,
  xuewu: `
    #preview h1 { font-family: ${SANS} !important; font-weight: 650; text-align: center; letter-spacing: .04em; font-size: 1.9em; }
    #preview h1::after { width: 52px !important; height: 1px !important; margin: .8em auto 0 !important; }
    #preview .book-meta { font-family: ${SANS} !important; letter-spacing: .2em; }
    #preview h2 { font-family: ${SANS} !important; font-weight: 600; font-size: 1.28em; padding-left: .7em !important; margin: 1.9em 0 .7em; border-left: 3px solid var(--decor-accent) !important; }
    #preview h2::before { content: counter(book-chapter, decimal-leading-zero) '.' !important; font-family: ${MONO} !important; font-size: .66em; color: var(--decor-strong); margin-right: .55em; font-weight: 500; }
    #preview h3 { font-family: ${SANS} !important; font-size: 1.1em; color: var(--decor-strong); }
    #preview > p { font-family: ${SERIF} !important; line-height: 1.92; text-indent: 2em; }
    #preview blockquote { font-family: ${SERIF} !important; border: 0 !important; border-left: 2px solid var(--decor-accent) !important; background: var(--decor-soft) !important; padding: .7em 1.1em !important; border-radius: 0 5px 5px 0; text-align: left !important; }
    #preview .vp-admonition { border-left: 4px solid var(--vp-admonition-bar, var(--decor-accent)) !important; }
    #preview hr::after { content: '·' !important; color: var(--decor-accent); font-size: 1.4em; }
  `,
  yunduo: `
    #preview h1 { font-family: ${SANS} !important; font-weight: 600; text-align: center; letter-spacing: .05em; font-size: 1.92em; }
    #preview h1::after { width: 120px !important; height: 1px !important; background: linear-gradient(90deg, transparent, var(--decor-accent), transparent) !important; margin: .85em auto 0 !important; }
    #preview .book-meta { font-family: ${SANS} !important; letter-spacing: .34em; }
    #preview h2 { font-family: ${SANS} !important; font-weight: 600; font-size: 1.24em; text-align: center; padding: 0 !important; margin: 2.1em 0 .8em; border: 0 !important; }
    #preview h2::before { content: '' !important; display: block; width: 24px; height: 2px; border-radius: 2px; background: var(--decor-accent); margin: 0 auto .55em; }
    #preview h3 { font-family: ${SANS} !important; color: var(--decor-strong); font-size: 1.06em; }
    #preview > p { font-family: ${SANS} !important; line-height: 1.94; text-indent: 0; }
    #preview blockquote { font-family: ${SANS} !important; border: 0 !important; background: var(--decor-soft) !important; border-radius: 10px; padding: .85em 1.2em !important; text-align: left !important; }
    #preview .vp-admonition { border-radius: 10px; }
    #preview hr { height: 1px !important; background: linear-gradient(90deg, transparent, var(--decor-hair) 25%, var(--decor-hair) 75%, transparent); }
    #preview hr::after { content: none !important; }
  `,
  yangpi: `
    #preview h1 { font-family: ${SERIF} !important; font-weight: 600; text-align: center; letter-spacing: .09em; font-size: 1.98em; }
    #preview h1::after { width: 60px !important; height: 3px !important; border-top: 1px solid var(--decor-accent) !important; border-bottom: 1px solid var(--decor-accent) !important; background: transparent !important; margin: .8em auto 0 !important; }
    #preview .book-meta { font-family: ${SERIF} !important; letter-spacing: .3em; }
    #preview h2 { font-family: ${SERIF} !important; font-weight: 600; font-size: 1.32em; padding-left: .65em !important; margin: 2em 0 .7em; border-left: 3px double var(--decor-accent) !important; }
    #preview h2::before { content: 'Chapter ' counter(book-chapter, decimal-leading-zero) !important; font-family: ${SANS} !important; font-size: .48em; letter-spacing: .18em; text-transform: uppercase; color: var(--decor-strong); display: block; margin: 0 0 .3em; }
    #preview h3 { font-family: ${SERIF} !important; color: var(--decor-strong); }
    #preview > p { font-family: ${SERIF} !important; line-height: 2.04; text-indent: 2em; }
    #preview blockquote { font-family: ${SERIF} !important; border: 0 !important; border-left: 3px double var(--decor-accent) !important; background: var(--decor-soft) !important; padding: .7em 1.1em !important; text-align: left !important; }
    #preview hr::after { content: '◆' !important; color: var(--decor-accent); font-size: .8em; }
  `,
  yinshuang: `
    #preview h1 { font-family: ${SANS} !important; font-weight: 650; text-align: left; letter-spacing: .01em; font-size: 1.88em; border-top: 2px solid var(--decor-accent); padding-top: .55em; }
    #preview h1::after { display: none !important; }
    #preview .book-meta { font-family: ${MONO} !important; letter-spacing: .14em; }
    #preview h2 { font-family: ${SANS} !important; font-weight: 600; font-size: 1.22em; padding: 0 0 .4em !important; margin: 1.9em 0 .65em; border-left: 0 !important; border-bottom: 1px solid var(--decor-hair) !important; }
    #preview h2::before { content: counter(book-chapter, decimal-leading-zero) !important; font-family: ${MONO} !important; font-size: .68em; color: var(--decor-strong); margin-right: .6em; }
    #preview h3 { font-family: ${SANS} !important; color: var(--decor-strong); font-size: 1.05em; }
    #preview > p { font-family: ${SANS} !important; line-height: 1.84; text-indent: 0; }
    #preview table, #preview th, #preview td { border: 1px solid var(--decor-hair) !important; }
    #preview blockquote { font-family: ${SANS} !important; border: 1px solid var(--decor-hair) !important; border-left: 3px solid var(--decor-accent) !important; background: var(--decor-soft) !important; padding: .7em 1.05em !important; text-align: left !important; }
    #preview pre { border-left: 3px solid var(--decor-accent) !important; }
    #preview hr { height: 1px !important; background: var(--decor-hair); }
    #preview hr::after { content: none !important; }
  `,
  bohe: `
    #preview h1 { font-family: ${KAI} !important; font-weight: 600; text-align: center; letter-spacing: .1em; font-size: 2em; }
    #preview h1::after { width: 48px !important; height: 1px !important; margin: .8em auto 0 !important; }
    #preview .book-meta { font-family: ${KAI} !important; letter-spacing: .32em; }
    #preview h2 { font-family: ${KAI} !important; font-weight: 600; font-size: 1.3em; padding: 0 0 .4em !important; margin: 1.95em 0 .7em; border-left: 0 !important; border-bottom: 1px solid var(--decor-hair) !important; }
    #preview h2::before { content: counter(book-chapter, cjk-ideographic) ' ·' !important; font-family: ${KAI} !important; color: var(--decor-strong); margin-right: .45em; }
    #preview h3 { font-family: ${KAI} !important; color: var(--decor-strong); }
    #preview > p { font-family: ${SERIF} !important; line-height: 2.02; text-indent: 2em; letter-spacing: .02em; }
    #preview blockquote { font-family: ${SERIF} !important; border: 0 !important; background: var(--decor-soft) !important; border-radius: 8px; padding: .75em 1.2em !important; text-align: left !important; }
    #preview .vp-admonition { border-radius: 8px; border-left: 4px solid var(--vp-admonition-bar, var(--decor-accent)) !important; }
    #preview hr::after { content: '❦' !important; color: var(--decor-accent); }
  `,
  xiangbin: `
    #preview h1 { font-family: ${SERIF} !important; font-weight: 600; text-align: center; letter-spacing: .08em; font-size: 1.98em; }
    #preview h1::after { width: 110px !important; height: 4px !important; border-top: 1px solid var(--decor-accent) !important; border-bottom: 1px solid var(--decor-accent) !important; background: transparent !important; margin: .8em auto 0 !important; }
    #preview .book-meta { font-family: ${SERIF} !important; letter-spacing: .36em; }
    #preview h2 { font-family: ${SERIF} !important; font-weight: 600; font-size: 1.3em; padding-left: .7em !important; margin: 2em 0 .7em; border-left: 2px solid var(--decor-accent) !important; }
    #preview h2::before { content: counter(book-chapter, upper-roman) '.' !important; font-family: Georgia, ${SERIF} !important; font-size: .72em; color: var(--decor-strong); margin-right: .55em; }
    #preview h3 { font-family: ${SERIF} !important; color: var(--decor-strong); }
    #preview > p { font-family: ${SERIF} !important; line-height: 1.98; text-indent: 2em; }
    #preview > p:first-of-type::first-letter { display: inline-block; float: none; font-family: Georgia, ${SERIF}; font-size: 2.2em; line-height: 1; vertical-align: -.12em; font-weight: 600; color: var(--decor-strong); padding-right: .12em; }
    #preview blockquote { font-family: ${SERIF} !important; border: 0 !important; border-left: 2px solid var(--decor-accent) !important; background: var(--decor-soft) !important; padding: .75em 1.15em !important; font-style: italic; text-align: left !important; }
    #preview hr::after { content: '❖' !important; color: var(--decor-accent); }
  `,
  jiguang: `
    #preview h1 { font-family: ${SANS} !important; font-weight: 650; text-align: left; letter-spacing: .02em; font-size: 1.88em; }
    #preview h1::after { width: 44px !important; height: 2px !important; margin: .8em 0 0 !important; }
    #preview .book-meta { font-family: ${MONO} !important; letter-spacing: .1em; }
    #preview h2 { font-family: ${SANS} !important; font-weight: 600; font-size: 1.24em; padding-left: .65em !important; margin: 1.9em 0 .7em; border-left: 2px solid var(--decor-accent) !important; }
    #preview h2::before { content: counter(book-chapter, decimal-leading-zero) ' //' !important; font-family: ${MONO} !important; font-size: .62em; color: var(--decor-strong); margin-right: .55em; }
    #preview h3 { font-family: ${SANS} !important; color: var(--decor-strong); font-size: 1.06em; }
    #preview > p { font-family: ${SANS} !important; line-height: 1.86; text-indent: 0; }
    #preview pre { border-left: 3px solid var(--decor-accent) !important; }
    #preview tbody tr:nth-child(even) { background: var(--decor-soft); }
    #preview blockquote { font-family: ${SANS} !important; border: 0 !important; border-left: 3px solid var(--decor-accent) !important; background: var(--decor-soft) !important; padding: .7em 1.1em !important; text-align: left !important; }
    #preview hr::after { content: '//' !important; font-family: ${MONO}; color: var(--decor-accent); letter-spacing: .2em; }
  `,
  zhenzhu: `
    #preview h1 { font-family: ${SERIF} !important; font-weight: 700; text-align: center; letter-spacing: .06em; font-size: 1.94em; padding: .45em 0 !important; border-top: 2px solid var(--decor-ink) !important; border-bottom: 1px solid var(--decor-ink) !important; }
    #preview h1::after { display: none !important; }
    #preview .book-meta { font-family: ${SANS} !important; letter-spacing: .3em; }
    #preview h2 { font-family: ${SERIF} !important; font-weight: 700; font-size: 1.3em; padding: 0 0 .45em !important; margin: 1.95em 0 .7em; border-left: 0 !important; border-bottom: 1px solid var(--decor-hair) !important; }
    #preview h2::before { content: counter(book-chapter, cjk-ideographic) '、' !important; font-family: ${SERIF} !important; color: var(--decor-strong); }
    #preview h3 { font-family: ${SERIF} !important; color: var(--decor-strong); }
    #preview > p { font-family: ${SERIF} !important; line-height: 1.94; text-indent: 2em; }
    #preview blockquote { font-family: ${SERIF} !important; border: 0 !important; border-left: 3px solid var(--decor-ink) !important; background: transparent !important; padding: .35em 0 .35em 1.1em !important; text-align: left !important; }
    #preview hr::after { content: '■' !important; color: var(--decor-accent); font-size: .55em; }
  `,
  chunbai: `
    #preview h1 { font-family: ${SANS} !important; font-weight: 700; text-align: left; letter-spacing: -.01em; font-size: 2.05em; margin-bottom: 1.15em; }
    #preview h1::after { width: 100% !important; height: 1px !important; background: var(--decor-hair) !important; margin: .85em 0 0 !important; }
    #preview .book-meta { font-family: ${SANS} !important; letter-spacing: .08em; }
    #preview h2 { font-family: ${SANS} !important; font-weight: 650; font-size: 1.2em; padding: 1.2em 0 0 !important; margin: 2em 0 .55em; border: 0 !important; border-top: 1px solid var(--decor-hair) !important; }
    #preview h2::before { content: none !important; }
    #preview h3 { font-family: ${SANS} !important; font-weight: 600; font-size: 1.04em; color: var(--decor-strong); }
    #preview > p { font-family: ${SANS} !important; line-height: 1.88; text-indent: 0; }
    #preview blockquote { font-family: ${SANS} !important; border: 0 !important; border-left: 2px solid var(--decor-hair) !important; background: transparent !important; padding: .3em 0 .3em 1.1em !important; text-align: left !important; }
    #preview .vp-admonition { border: 0 !important; background: var(--vp-admonition-bg, var(--decor-soft)) !important; box-shadow: inset 4px 0 0 var(--vp-admonition-bar, var(--decor-accent)); border-radius: 6px; }
    #preview table { border: 0 !important; }
    #preview th, #preview td { border: 0 !important; border-bottom: 1px solid var(--decor-hair) !important; }
    #preview th { background: transparent !important; }
    #preview hr { height: 1px !important; background: var(--decor-hair); }
    #preview hr::after { content: none !important; }
  `,
};

function paperVarsCss(vars, font) {
  return `  --decor-font: ${font};\n` +
    Object.entries(vars).map(([k, v]) => `  --decor-${k}: ${v};`).join('\n') +
    `\n  --decor-accent-strong: ${vars.strong};`;
}

function buildTypographyCss() {
  const base = `body:not(.no-book-decor):is(.reading-scroll, .reading-modern, .reading-manuscript) #preview {
  --vp-c-brand-1: var(--decor-strong); --vp-c-brand-2: var(--decor-accent); --vp-c-brand-soft: var(--decor-soft);
  --vp-c-default-soft: color-mix(in srgb, var(--decor-accent) 8%, var(--decor-paper)); --vp-c-bg-soft: var(--decor-soft); --vp-c-bg-alt: var(--decor-alt);
  --vp-c-divider: var(--decor-hair);
  --vp-c-text-1: var(--decor-ink); --vp-c-text-2: color-mix(in srgb, var(--decor-ink) 90%, var(--decor-paper)); --vp-c-text-3: var(--decor-strong);
  --vp-code-tab-bg: var(--decor-alt); --vp-code-tab-divider: var(--decor-hair);
  --vp-code-tab-text-color: var(--decor-strong); --vp-code-tab-active-text-color: var(--decor-strong);
  --vp-code-tab-active-bar-color: var(--decor-accent);
  --vp-code-line-highlight-color: var(--decor-soft);
  background-color: var(--decor-paper) !important;
  background-image:
    linear-gradient(90deg, transparent 0 10px, var(--decor-spine) 11px, rgba(255,255,255,.22) 13px, transparent 15px),
    repeating-linear-gradient(0deg, transparent 0 7px, var(--decor-laid) 7px 8px),
    var(--book-grain),
    linear-gradient(90deg, var(--decor-laid), transparent 8%, transparent 92%, var(--decor-laid)) !important;
  color: var(--decor-ink) !important;
  font-family: var(--decor-font) !important;
}
body:not(.no-book-decor):is(.reading-scroll, .reading-modern, .reading-manuscript) #preview h1,
body:not(.no-book-decor):is(.reading-scroll, .reading-modern, .reading-manuscript) #preview h2,
body:not(.no-book-decor):is(.reading-scroll, .reading-modern, .reading-manuscript) #preview h3,
body:not(.no-book-decor):is(.reading-scroll, .reading-modern, .reading-manuscript) #preview h4 { color: var(--decor-ink); }
body:not(.no-book-decor):is(.reading-scroll, .reading-modern, .reading-manuscript) #preview .vp-admonition {
  background: var(--vp-admonition-bg, var(--decor-soft)); border-color: var(--decor-hair);
}
`;

  const B = 'body:not(.no-book-decor):is(.reading-scroll, .reading-modern, .reading-manuscript) #preview';
  const vpEnhance = `
/* VitePress 特殊语法：按纸面派生克制的语义色标，提示块用 1px 语义细线 border + 6px 圆角，其余直角 */
${B} {
  --vp-sem-tip: #2b7a58; --vp-sem-info: #35699f; --vp-sem-warning: #a56718;
  --vp-sem-danger: #b53f35; --vp-sem-important: #74569c;
}
body.theme-dark:not(.no-book-decor):is(.reading-scroll, .reading-modern, .reading-manuscript) #preview {
  --vp-sem-tip: #6fd3a5; --vp-sem-info: #7cb3e8; --vp-sem-warning: #e0aa5e;
  --vp-sem-danger: #e07c72; --vp-sem-important: #bfa3e6;
}
${B} {
  --vp-c-purple-1: var(--vp-sem-important); --vp-c-red-1: var(--vp-sem-danger); --vp-c-green-1: var(--vp-sem-tip);
  --vp-c-purple-soft: color-mix(in srgb, var(--vp-sem-important) 10%, var(--decor-paper));
  --vp-c-red-soft: color-mix(in srgb, var(--vp-sem-danger) 10%, var(--decor-paper));
  --vp-block-tip-bg: color-mix(in srgb, var(--vp-sem-tip) 10%, var(--decor-paper));
  --vp-block-tip-border: color-mix(in srgb, var(--vp-sem-tip) 46%, var(--decor-paper));
  --vp-block-tip-text: color-mix(in srgb, var(--vp-sem-tip) 88%, var(--decor-ink));
  --vp-block-info-bg: color-mix(in srgb, var(--vp-sem-info) 10%, var(--decor-paper));
  --vp-block-info-border: color-mix(in srgb, var(--vp-sem-info) 46%, var(--decor-paper));
  --vp-block-info-text: color-mix(in srgb, var(--vp-sem-info) 88%, var(--decor-ink));
  --vp-block-warning-bg: color-mix(in srgb, var(--vp-sem-warning) 11%, var(--decor-paper));
  --vp-block-warning-border: color-mix(in srgb, var(--vp-sem-warning) 48%, var(--decor-paper));
  --vp-block-warning-text: color-mix(in srgb, var(--vp-sem-warning) 88%, var(--decor-ink));
  --vp-block-danger-bg: color-mix(in srgb, var(--vp-sem-danger) 10%, var(--decor-paper));
  --vp-block-danger-border: color-mix(in srgb, var(--vp-sem-danger) 46%, var(--decor-paper));
  --vp-block-danger-text: color-mix(in srgb, var(--vp-sem-danger) 88%, var(--decor-ink));
}
${B} .vp-admonition.tip { --vp-admonition-bg: var(--vp-block-tip-bg); --vp-admonition-bar: var(--vp-block-tip-border); border-left-color: var(--vp-block-tip-border); }
${B} .vp-admonition.info { --vp-admonition-bg: var(--vp-block-info-bg); --vp-admonition-bar: var(--vp-block-info-border); border-left-color: var(--vp-block-info-border); }
${B} .vp-admonition.warning { --vp-admonition-bg: var(--vp-block-warning-bg); --vp-admonition-bar: var(--vp-block-warning-border); border-left-color: var(--vp-block-warning-border); }
${B} .vp-admonition.danger, ${B} .vp-admonition.caution { --vp-admonition-bg: var(--vp-block-danger-bg); --vp-admonition-bar: var(--vp-block-danger-border); border-left-color: var(--vp-block-danger-border); }
${B} .vp-admonition.important { --vp-admonition-bg: var(--vp-c-purple-soft); --vp-admonition-bar: var(--vp-sem-important); border-left-color: var(--vp-sem-important); }
${B} .vp-admonition-title.custom-block-title { font-size: .96em; letter-spacing: .02em; }
${B} .vp-code-title { background: var(--vp-code-tab-bg); border: 1px solid var(--decor-hair); border-bottom: 0; font-weight: 600; }
${B} .vp-code-group .tabs { background: var(--vp-code-tab-bg); border: 1px solid var(--decor-hair); border-bottom: 0; }
${B} .vp-code-tab.active::after { background-color: var(--decor-accent-strong); }
${B} .vp-details.custom-block.details { background: color-mix(in srgb, var(--decor-accent) 7%, var(--decor-paper)); border-color: color-mix(in srgb, var(--decor-accent) 34%, var(--decor-paper)); }
${B} .vp-details summary { color: var(--decor-strong); }
${B} .vp-toc { background: color-mix(in srgb, var(--decor-accent) 6%, var(--decor-paper)); border-left: 2px solid var(--decor-accent); }
/* 预览区全部直角；提示块单独用 1px 语义色细线 border + 6px 轻圆角，不用左侧粗色块 */
#preview, #preview *:not(.vp-admonition), .markdown-body, .markdown-body *:not(.vp-admonition) { border-radius: 0 !important; }
${B} .vp-admonition:is(.tip,.info,.warning,.danger,.caution,.important,.note) {
  border: 1px solid var(--vp-admonition-bar, var(--decor-hair)) !important;
  border-radius: 6px !important;
  box-shadow: none !important;
  background: var(--vp-admonition-bg, var(--decor-soft)) !important;
}
`;
  const parts = [base, vpEnhance];
  const liveFonts = [];
  for (const s of SCHEMES) {
    const font = FONT_STACKS[s.font] || FONT_STACKS.sans;
    const root = `body:not(.no-book-decor):is(.reading-scroll, .reading-modern, .reading-manuscript)[data-paper="${s.key}"] #preview`;
    const scoped = TYPOGRAPHY[s.key]
      .split('\n')
      // 提示块统一为 1px 语义细线 border + 6px 圆角，不沿用各组纸色的粗左边线 / 内阴影
      .filter(l => !/#preview\s+\.vp-admonition/.test(l))
      .join('\n')
      .replace(/#preview/g, root)
      .replace(/(content:\s*(?:'[^']*'|none));/g, '$1 !important;')
      // 单字体族：整套主题从上到下统一用 --decor-font，仅代码保留等宽
      .replace(/font-family:\s*[^;]+;\s*/g, '')
      // 全直角书页：不使用任何圆角
      .replace(/border-radius:\s*[^;]+;/g, 'border-radius: 0;')
      // 保留已修复的三线表（自然撑满 100%）、代码角标/无行背景、几何分隔纹样
      .split('\n')
      .filter(l => !/(#preview hr::after|#preview hr \{|#preview table|#preview th, #preview td|#preview th \{|#preview pre \{)/.test(l))
      .join('\n');
    parts.push(`/* ${s.num} · ${s.name} / ${s.darkName} — ${s.layout} */\n${root} {\n${paperVarsCss(s.lightVars, font)}\n}\nbody.theme-dark:not(.no-book-decor):is(.reading-scroll, .reading-modern, .reading-manuscript)[data-paper="${s.key}"] #preview {\n${paperVarsCss(s.darkVars, font)}\n}\n${scoped}\n`);
    liveFonts.push(`body[data-paper="${s.key}"] #paperLiveSheet { --live-font: ${font}; }`);
  }
  parts.push(`/* 设置面板实时纸张预览：字族与所选纸色一致 */\n${liveFonts.join('\n')}\n`);
  parts.push(`/* 用户显式指定预览字体：优先级高于纸色自带字族；编辑器仍保持等宽 */
body[data-preview-font]:not(.no-book-decor):is(.reading-scroll, .reading-modern, .reading-manuscript)[data-paper] #preview {
  --decor-font: var(--preview-font-override);
}
body[data-preview-font] #paperLiveSheet { --live-font: var(--preview-font-override); }
`);
  return parts.join('\n');
}

module.exports = { SCHEMES, TYPOGRAPHY, FONT_STACKS, buildTypographyCss };
