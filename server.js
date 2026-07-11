const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'academic-navigator-secret-key-2024';
const USERS_FILE = path.join(__dirname, 'users.json');

// Ensure users.json exists as array
if (!fs.existsSync(USERS_FILE)) {
  fs.writeFileSync(USERS_FILE, '[]', 'utf8');
} else {
  // Migrate old format (object) to new format (array) if needed
  try {
    const raw = fs.readFileSync(USERS_FILE, 'utf8').trim();
    if (raw.startsWith('{')) {
      const oldData = JSON.parse(raw);
      const newData = Object.values(oldData);
      fs.writeFileSync(USERS_FILE, JSON.stringify(newData, null, 2), 'utf8');
      console.log('Migrated users.json from object to array format');
    }
  } catch(e) { console.error('Migration check:', e.message); }
}

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(express.static('public'));

// ======================================================================
// Helper: read/write users (array format)
// ======================================================================
function readUsers() {
  try {
    const raw = fs.readFileSync(USERS_FILE, 'utf8');
    const data = JSON.parse(raw);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function writeUsers(users) {
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf8');
}

// ======================================================================
// Auth Middleware
// ======================================================================
function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: '未登录，请先登录' });
  }
  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: '登录已过期，请重新登录' });
  }
}

// ======================================================================
// AUTH ROUTES
// ======================================================================

// POST /api/auth/register
app.post('/api/auth/register', async (req, res) => {
  try {
    const { email, password, name } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: '请提供邮箱和密码' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: '密码至少6位' });
    }
    const users = readUsers();
    if (users.find(u => u.email === email)) {
      return res.status(409).json({ error: '该邮箱已被注册' });
    }
    const hashedPassword = await bcrypt.hash(password, 10);
    const userId = uuidv4();
    const newUser = {
      id: userId,
      email,
      password: hashedPassword,
      name: name || email.split('@')[0],
      createdAt: new Date().toISOString(),
      profileData: {
        hollandType: null,
        mbti: 'INTJ',
        targetCountry: 'US',
        targetTier: 'selective',
        gradeLevel: '10',
        studyHabit: 'medium',
        subjectRows: [],
        gradeHistory: []
      }
    };
    users.push(newUser);
    writeUsers(users);
    const token = jwt.sign(
      { id: userId, email: newUser.email, name: newUser.name },
      JWT_SECRET,
      { expiresIn: '7d' }
    );
    res.json({ success: true, token, user: { id: userId, email: newUser.email, name: newUser.name } });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: '注册失败' });
  }
});

// POST /api/auth/login
app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ error: '请提供邮箱和密码' });
    }
    const users = readUsers();
    const user = users.find(u => u.email === email);
    if (!user) {
      return res.status(401).json({ error: '邮箱或密码错误' });
    }
    const valid = await bcrypt.compare(password, user.password);
    if (!valid) {
      return res.status(401).json({ error: '邮箱或密码错误' });
    }
    const token = jwt.sign(
      { id: user.id, email: user.email, name: user.name },
      JWT_SECRET,
      { expiresIn: '7d' }
    );
    res.json({ success: true, token, user: { id: user.id, email: user.email, name: user.name } });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: '登录失败' });
  }
});

// GET /api/auth/verify — 验证 token 并返回用户信息
app.get('/api/auth/verify', authMiddleware, (req, res) => {
  const users = readUsers();
  const user = users.find(u => u.id === req.user.id);
  if (!user) {
    return res.status(404).json({ error: '用户不存在' });
  }
  res.json({
    success: true,
    id: user.id,
    email: user.email,
    name: user.name || user.email
  });
});

// ======================================================================
// USER DATA ROUTES
// ======================================================================

// GET /api/user/profile
app.get('/api/user/profile', authMiddleware, (req, res) => {
  const users = readUsers();
  const user = users.find(u => u.id === req.user.id);
  if (!user) {
    return res.status(404).json({ error: '用户不存在' });
  }
  res.json({
    success: true,
    user: { id: user.id, email: user.email, name: user.name },
    profileData: user.profileData || {
      hollandType: null, mbti: 'INTJ', targetCountry: 'US',
      targetTier: 'selective', gradeLevel: '10', studyHabit: 'medium',
      subjectRows: [], gradeHistory: []
    }
  });
});

// PUT /api/user/profile
app.put('/api/user/profile', authMiddleware, (req, res) => {
  const users = readUsers();
  const idx = users.findIndex(u => u.id === req.user.id);
  if (idx === -1) {
    return res.status(404).json({ error: '用户不存在' });
  }
  // Save full profile object (frontend sends it directly)
  users[idx].profileData = req.body;
  users[idx].lastUpdated = new Date().toISOString();
  writeUsers(users);
  res.json({ success: true, message: '数据已保存到服务器' });
});

// ======================================================================
// KNOWLEDGE BASE (embedded data for other APIs)
// ======================================================================
const KB = {};

KB.uniRankings = {
  "US_T20": { name: "美国 Top 20 名校", tier: "Reach", flag: "🇺🇸", country: "US" },
  "US_T50": { name: "美国 Top 50 大学", tier: "Mid", flag: "🇺🇸", country: "US" },
  "US_T100": { name: "美国 Top 100 大学", tier: "Safety", flag: "🇺🇸", country: "US" },
  "UK_G5": { name: "英国 G5 超级精英大学", tier: "Reach", flag: "🇬🇧", country: "UK" },
  "UK_T20": { name: "英国 Top 20 大学 (Russell Group)", tier: "Mid", flag: "🇬🇧", country: "UK" },
  "HK_Top3": { name: "香港 Top 3", tier: "Reach", flag: "🇭🇰", country: "HK" },
  "AU_Go8": { name: "澳洲八大 (Go8)", tier: "Mid", flag: "🇦🇺", country: "AU" },
  "CA_Top3": { name: "加拿大 Top 3 (UoT/UBC/McGill)", tier: "Reach", flag: "🇨🇦", country: "CA" },
  "SG_Top2": { name: "新加坡 Top 2 (NUS/NTU)", tier: "Reach", flag: "🇸🇬", country: "SG" }
};

KB.countryRules = {
  US: {
    requirements: "GPA 3.8+ (unweighted), SAT 1500+/ACT 34+, TOEFL 110+/IELTS 7.5+",
    application: "Common App / Coalition / UC, ED/EA截止11月, RD截止1月",
    admissionStyle: "Holistic Review -- 综合评估",
    essay: "Common App主文书650词 + 各校Supplemental Essays",
    activities: "10个活动 + 5个奖项",
    timeline: "G9:探索 -> G10:深化 -> G11:冲刺 -> G12:申请季",
    key: "GPA全科最高难度 + 有亮点的课外活动 + 真实文书",
    topSchools: "MIT(4%), Harvard(3.2%), Stanford(3.7%), Yale(4.5%)"
  },
  UK: {
    requirements: "IELTS 7.5 (单项7.0) for G5, A*A*A - A*AA",
    application: "UCAS系统，牛剑截止10.15，其他1.29，只能选5所",
    admissionStyle: "学术导向 -- 主要看考试成绩",
    essay: "Personal Statement 4000字符",
    timeline: "G10:确定方向 -> G11:全力学术 -> G12:UCAS申请",
    key: "学术成绩第一位，Personal Statement展示学术热情",
    topSchools: "Cambridge, Oxford, Imperial, UCL, LSE"
  },
  HK: {
    requirements: "IELTS 7.0+, IB 38+ or 高考一本线+, 面试",
    application: "各校直接申请，10月-3月滚动",
    admissionStyle: "学术成绩为主，面试评估",
    key: "IB高分比背景提升重要得多，面试表现关键",
    topSchools: "HKU(17th), CUHK(36th), HKUST(47th)"
  },
  AU: {
    requirements: "IELTS 6.5-7.0, ATAR 90+ or equivalent",
    application: "各校直接申请，Sem1:8-11月，Sem2:3-5月",
    admissionStyle: "主要看ATAR/学术成绩",
    key: "灵活的入学时间，可同时申请多所",
    topSchools: "Melbourne(13th), Sydney(18th), UNSW(19th)"
  },
  CA: {
    requirements: "IELTS 6.5-7.5, 高中成绩单",
    application: "OUAC / 各校直接申请，截止1-3月",
    admissionStyle: "综合评估，学术成绩为主",
    key: "安省大学使用OUAC系统",
    topSchools: "Toronto(25th), McGill(29th), UBC(38th)"
  },
  SG: {
    requirements: "IELTS 7.0+, 高中成绩优异",
    application: "各校直接申请，截止10月-3月",
    admissionStyle: "学术成绩为主",
    key: "NUS/NTU世界排名极高，竞争激烈",
    topSchools: "NUS(8th), NTU(15th)"
  }
};

KB.holland = {
  R: { label: "现实型 Realistic", desc: "动手实践、户外活动、机械操作", careers: "工程、建筑、体育、农林牧渔", subjects: "物理、数学、体育、设计技术" },
  I: { label: "研究型 Investigative", desc: "分析思考、科学探索", careers: "数学、物理、化学、生物、医学研究", subjects: "数学、物理、化学、生物" },
  A: { label: "艺术型 Artistic", desc: "创意表达、审美敏感", careers: "设计、写作、音乐、电影、戏剧", subjects: "文学、艺术、音乐、戏剧" },
  S: { label: "社会型 Social", desc: "助人教育、沟通协调", careers: "教育、心理、社工、护理、法律", subjects: "心理学、社会学、历史" },
  E: { label: "企业型 Enterprising", desc: "领导决策、商业洞察", careers: "金融、管理、创业、市场营销", subjects: "经济学、商科、政治" },
  C: { label: "常规型 Conventional", desc: "组织条理、数据处理", careers: "会计、审计、数据分析", subjects: "数学、会计、经济" }
};

KB.mbtiMap = {
  "INTJ": { name: "建筑师", traits: "战略思维、高标准、独立", majors: "计算机、金融、物理、哲学", careers: "投资分析师、产品经理、研究员" },
  "INTP": { name: "逻辑学家", traits: "分析思考、创新、理论", majors: "工程、商科、政治学", careers: "工程师、管理咨询" },
  "ENTJ": { name: "指挥官", traits: "果断、战略、领导力", majors: "金融、管理、法律", careers: "CEO、管理咨询、律师" },
  "INFJ": { name: "提倡者", traits: "理想主义、共情力", majors: "教育、社工、心理学", careers: "心理咨询师、社工" },
  "ENFJ": { name: "主人公", traits: "感染力、组织力", majors: "教育、心理学、传媒", careers: "培训师、咨询师" },
  "ISTJ": { name: "物流师", traits: "冷静、逻辑、有序", majors: "计算机、会计、工商管理", careers: "软件工程师、CPA" },
  "ISFJ": { name: "守卫者", traits: "可靠、细致、助人", majors: "会计、护理、教育", careers: "护士、教师、建筑师" },
  "ESTJ": { name: "总经理", traits: "高效、规则、领导力", majors: "会计、金融、管理", careers: "CFO、项目经理" },
  "ISTP": { name: "鉴赏家", traits: "动手实践、逻辑", majors: "工程、计算机、法医学", careers: "机械工程师" },
  "ESFP": { name: "表演者", traits: "外向、创意、热情", majors: "教育、社工、护理", careers: "教师、社工" },
  "ENTP": { name: "辩论家", traits: "创新、辩论、灵活", majors: "法律、创业、产品设计", careers: "律师、创业者" },
  "ENFP": { name: "活动家", traits: "创意、自由、热情", majors: "新闻、心理学、广告", careers: "记者、创意总监" },
  "ESTP": { name: "企业家", traits: "行动力、应变力", majors: "工商管理、工程", careers: "销售经理、创业者" },
  "ISFP": { name: "探险家", traits: "安静、敏感、审美", majors: "建筑、视觉设计", careers: "室内设计、厨师" }
};

KB.competitions = [
  { name: "AMC 8/10/12 -> AIME", level: "B", focus: "数学", grades: "G7-G12", desc: "全球最大规模数学竞赛", resources: "AoPS, Brilliant.org" },
  { name: "USACO (美国计算机奥赛)", level: "A-B", focus: "计算机", grades: "G8-G12", desc: "四级制，Platinum最高成就", resources: "USACO Guide, Codeforces" },
  { name: "BPhO (英国物理奥赛)", level: "A-B", focus: "物理", grades: "G10-G12", desc: "Round 1 Gold为B级", resources: "BPhO Past Papers" },
  { name: "UKChO (英国化学奥赛)", level: "B", focus: "化学", grades: "G10-G12", desc: "Gold为B级", resources: "UKChO Past Papers" },
  { name: "USABO (美国生物奥赛)", level: "A-B", focus: "生物", grades: "G10-G12", desc: "半决赛为A级", resources: "Campbell Biology" },
  { name: "ISEF (国际科学工程大赛)", level: "A", focus: "综合科研", grades: "G9-G12", desc: "全球最大高中生科研竞赛", resources: "ISEF官网" },
  { name: "John Locke Essay Competition", level: "A-B", focus: "人文社科", grades: "G9-G12", desc: "牛津John Locke Institute主办", resources: "往年获奖范文" },
  { name: "HiMCM (高中数学建模)", level: "B", focus: "数学/应用", grades: "G10-G12", desc: "3-4人团队14天建模", resources: "HiMCM往年论文" },
  { name: "Euclid (滑铁卢数学竞赛)", level: "B-C", focus: "数学", grades: "G11-G12", desc: "加拿大滑铁卢大学主办", resources: "Euclid Past Papers" },
  { name: "IMO / IPhO / IOI 国家集训队", level: "S", focus: "各学科", grades: "G10-G12", desc: "最高级别竞赛", resources: "各科训练材料" }
];

KB.summerPrograms = [
  { name: "RSI (MIT)", tier: "T1", focus: "科研", grades: "G11", desc: "MIT主办，免费，录取率~5%", resources: "需PSAT/SAT成绩" },
  { name: "ROSS Mathematics", tier: "T1", focus: "数学", grades: "G10-G11", desc: "俄亥俄州立大学，数论方向", resources: "需竞赛成绩+推荐信" },
  { name: "SUMaC (Stanford Math Camp)", tier: "T1", focus: "数学", grades: "G10-G11", desc: "斯坦福数学营", resources: "需数学竞赛背景" },
  { name: "SSP (Summer Science Program)", tier: "T1", focus: "科学", grades: "G11", desc: "天体物理/生物化学", resources: "需GPA+科学成绩" },
  { name: "YYGS (Yale YG Scholars)", tier: "T2", focus: "跨学科", grades: "G10-G11", desc: "耶鲁大学，2周", resources: "需文书+推荐信" },
  { name: "Pioneer Academics", tier: "T2", focus: "科研", grades: "G10-G12", desc: "线上科研，教授一对一", resources: "需成绩单+文书+面试" },
  { name: "Clark Scholar (TTU)", tier: "T1", focus: "科研", grades: "G11", desc: "免费+津贴", resources: "高选拔性" },
  { name: "COSMOS (UC)", tier: "T2", focus: "STEM", grades: "G8-G12", desc: "加州大学系统夏校", resources: "需成绩单+老师推荐" }
];

KB.StudyMethods = {
  general: {
    pomodoro: "25分钟专注 + 5分钟休息，每4个循环休息15-30分钟",
    activeRecall: "主动回忆法：合上书默写核心概念，效率高3倍",
    spacedRepetition: "Anki闪卡间隔重复：新卡->1天->3天->7天->30天",
    feynman: "费曼学习法：用最简单的话讲给不懂的人听"
  },
  bySubject: {
    math: { tips: "三层练习法：基础层->强化层->冲刺层", resources: ["AoPS Volume 1&2", "Khan Academy", "Brilliant.org", "真题训练"], commonMistakes: ["导数极值与拐点混淆", "积分换元忘记变限"] },
    physics: { tips: "四步法：画图->选公式->代入->检查。Always画Free Body Diagram", resources: ["AP Physics C教材", "BPhO Past Papers", "Serway教材"], commonMistakes: ["忘记单位转换", "力学不画受力图"] },
    chemistry: { tips: "Anki闪卡背反应 + 摩尔计算 + 有机Mind Map", resources: ["Campbell Chemistry", "UKChO Past Papers", "Khan Academy"], commonMistakes: ["摩尔计算配平错误", "有机反应条件混淆"] },
    biology: { tips: "五遍复习法 + 画图记忆", resources: ["Campbell Biology", "USABO Open Exam", "Khan Academy"], commonMistakes: ["拉丁词根硬背", "代谢通路只记不画"] },
    english: { tips: "每天30分钟英文原著+真题限时训练", resources: ["The Elements of Style", "Common App优秀范文", "NY Times"], commonMistakes: ["托福口语只说观点不展开"] },
    economics: { tips: "理解核心模型+画图+新闻关联", resources: ["Mankiw教材", "The Economist", "AP真题"], commonMistakes: ["Supply/Demand混淆"] },
    history: { tips: "时间线记忆+因果链分析+DBQ练习", resources: ["AP World History教材", "Crash Course", "DBQ模板"], commonMistakes: ["DBQ不引用足够文档"] }
  }
};

KB.testPrep = {
  toefl: "目标110+. 阅读: 每天1篇学术精读; 听力: TPO精听; 口语: 15秒构思45秒录音; 写作: 模板+框架",
  ielts: "目标7.5+. 阅读: 速读+定位; 听力: Section渐进训练; 口语: Part 2故事库; 写作: Task模板",
  sat: "目标1500+. 阅读: 证据推理+历史文献; 文法: 语法+逻辑; 数学: 全覆盖+易错题",
  act: "目标34+. 英语: 语法+修辞; 数学: 广度; 阅读: 速度核心; 科学: 数据解读"
};

KB.caseStudies = [
  { school: "北师大实验 -> MIT 2024", stats: "GPA 3.95, SAT 1580, TOEFL 118, 10 AP 5s", key: "USACO Platinum + ISEF Finalist" },
  { school: "深国交 -> Cambridge 2024", stats: "A-Level 4A*, IELTS 8.0, MAT 95", key: "BPhO Gold + UKMT Senior Gold" },
  { school: "上海平和 -> Columbia 2025", stats: "IB 45/45, SAT 1550, TOEFL 115", key: "John Locke + 文学杂志主编" },
  { school: "UWC常熟 -> Stanford 2024", stats: "IB 44/45, SAT 1560", key: "ISEF Finalist + 社区影响力" },
  { school: "某国际部 -> NYU ED 2025", stats: "GPA 3.8, SAT 1480, TOEFL 105", key: "ED策略+强Why School文书" }
];

KB.multiCountry = {
  strategy: "推荐: 美国ED(Reach)+英国(1-2牛剑/G5)+澳洲(1-2保底)+香港(1-2)",
  timeline: "G10确定方向->G11标化->G11暑假文书->G12早申->G12RD->各国衔接",
  caution: "美国文书偏个人故事(Show who you are)，英国PS偏学术热情(Show what you know)"
};

KB.activityGuide = {
  recommendation: "1-2个Tier2活动 + 2-3个Tier3活动 = 最优组合。深度>广度。",
  tierModel: [
    { tier: "Tier 1", desc: "国家/国际级成就: ISEF Finalist, USAMO, 论文", count: "个位数" },
    { tier: "Tier 2", desc: "显著成就+领导力: 省/州级Top 3, 创办组织", count: "Top 30常见" },
    { tier: "Tier 3", desc: "深度参与: 社团部长, 校队主力, 持续服务", count: "多数录取者" },
    { tier: "Tier 4", desc: "一般参与: 偶尔志愿, 短期项目", count: "不加分" }
  ]
};

KB.scheduleTemplates = {
  g9: "G9: 每天1h作业+30min英文阅读+30min兴趣",
  g10: "G10: 每天1.5h作业+30min标化+30min竞赛",
  g11: "G11: 每天2h作业+1h标化+30min活动",
  g12: "G12: 每天1.5h作业+申请材料推进"
};

// ======================================================================
// Load KB documents from filesystem (replaces hardcoded buildKBDocuments)
// ======================================================================
const KB_DIR = '/home/ubuntu/.openclaw/workspace/升学指导知识库';

function loadKBDocumentsFromFS() {
  const docs = [];
  if (!fs.existsSync(KB_DIR)) {
    console.warn(`Knowledge base directory not found: ${KB_DIR}`);
    return docs;
  }
  const categories = fs.readdirSync(KB_DIR, { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));

  categories.forEach(catDir => {
    // Remove leading number prefix: "01. 国际课程体系对比与选择" -> "国际课程体系对比与选择"
    const categoryName = catDir.name.replace(/^\d+\.\s*/, '');
    const catPath = path.join(KB_DIR, catDir.name);

    // Recursively find all .md files
    const files = [];
    function walkDir(dir) {
      let entries;
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); }
      catch (e) { return; }
      entries.forEach(entry => {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walkDir(fullPath);
        } else if (entry.isFile() && entry.name.endsWith('.md')) {
          files.push(fullPath);
        }
      });
    }
    walkDir(catPath);

    files.forEach(filePath => {
      try {
        const content = fs.readFileSync(filePath, 'utf8');
        // Extract title from YAML frontmatter if available, otherwise use filename
        let title = path.basename(filePath, '.md');
        const fmMatch = content.match(/^---\s*\n([\s\S]*?)\n---/);
        if (fmMatch) {
          const titleLine = fmMatch[1].split('\n').find(l => l.match(/^title:\s*/));
          if (titleLine) {
            title = titleLine.replace(/^title:\s*/, '').trim();
          }
        }
        const relPath = path.relative(KB_DIR, filePath);
        docs.push({
          title,
          content,
          category: categoryName,
          path: relPath
        });
      } catch (err) {
        console.error(`Error reading KB file ${filePath}:`, err.message);
      }
    });
  });

  // Also load root-level .md files (not in any category subdirectory)
  try {
    const rootEntries = fs.readdirSync(KB_DIR, { withFileTypes: true });
    rootEntries.forEach(entry => {
      if (entry.isFile() && entry.name.endsWith('.md')) {
        const filePath = path.join(KB_DIR, entry.name);
        try {
          const content = fs.readFileSync(filePath, 'utf8');
          const title = path.basename(entry.name, '.md');
          docs.push({
            title,
            content,
            category: '总览',
            path: entry.name
          });
        } catch (err) {
          console.error(`Error reading root KB file ${filePath}:`, err.message);
        }
      }
    });
  } catch (err) {
    console.error('Error reading root KB directory:', err.message);
  }

  return docs;
}

const kbDocuments = loadKBDocumentsFromFS();
const catSet = new Set(kbDocuments.map(d => d.category));
console.log(`RAG: Loaded ${kbDocuments.length} files from ${catSet.size} categories (${Array.from(catSet).join(', ')})`);

// ======================================================================
// MiniMax AI Integration
// ======================================================================
const MINIMAX_AI_KEY = process.env.MINIMAX_AI_KEY || 'sk-cp-lnbEZ9tisLSL95M1wWFHIG3ccef_8vdGzL9k-g3J_V7TnXR07I_Yqe7VtAXX946iT9RbCWJXGhHhpWrnOHHrWHBQm-H-cph9CQlum2kFRRPgFWTaGbmVnfE';
const https = require('https');

function callMiniMax(messages, options = {}) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({
      model: options.model || 'MiniMax-M2.7',
      messages,
      max_tokens: options.maxTokens || 1024,
      temperature: options.temperature ?? 0.7,
      top_p: options.topP ?? 0.9
    });
    const req = https.request({
      hostname: 'api.minimaxi.com',
      path: '/v1/chat/completions',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${MINIMAX_AI_KEY}`,
        'Content-Length': Buffer.byteLength(body)
      }
    }, (res) => {
      let data = '';
      res.on('data', c => data += c);
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          if (json.choices && json.choices[0] && json.choices[0].message) {
            let content = json.choices[0].message.content;
            // Strip think tags (MiniMax model behavior)
            content = content.replace(/<think>[\s\S]*?<\/think>\s*/g, '');
            content = content.replace(/^\s*\n+/, '');
            resolve(content);
          } else {
            reject(new Error(json.error?.message || 'API returned no choices'));
          }
        } catch (e) { reject(new Error('Failed to parse MiniMax response')); }
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

// ======================================================================
// Simple RAG: keyword search
// ======================================================================
function searchKnowledgeBase(query) {
  if (!query || query.trim().length === 0) return { chunks: [], topCategory: null };
  const queryLower = query.toLowerCase();
  const queryTokens = queryLower.split(/[\s,，。！？、；：""''（）\(\)\[\]]+/).filter(t => t.length > 0);
  const scored = kbDocuments.map(doc => {
    const docText = `${doc.title} ${doc.content}`.toLowerCase();
    let score = 0;
    if (docText.includes(queryLower)) score += queryTokens.length * 3;
    queryTokens.forEach(token => {
      if (token.length < 2) return;
      const occurrences = (docText.match(new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g')) || []).length;
      score += occurrences * 2;
    });
    if (doc.category.toLowerCase().includes(queryLower)) score += 5;
    return { doc, score };
  });
  const sorted = scored.filter(s => s.score > 0).sort((a, b) => b.score - a.score);
  const topChunks = sorted.slice(0, 5);
  const categoryCounts = {};
  topChunks.forEach(c => { categoryCounts[c.doc.category] = (categoryCounts[c.doc.category] || 0) + 1; });
  let topCategory = null, maxCount = 0;
  Object.entries(categoryCounts).forEach(([cat, count]) => { if (count > maxCount) { maxCount = count; topCategory = cat; } });
  return {
    chunks: topChunks.map(s => ({ category: s.doc.category, title: s.doc.title, content: s.doc.content, score: s.score })),
    topCategory
  };
}

function generateAnswer(query, searchResults) {
  if (!searchResults.chunks || searchResults.chunks.length === 0) {
    return { answer: `关于"${query}"，我暂时没有找到相关内容。您可以换一个角度提问。`, sources: [] };
  }
  const chunks = searchResults.chunks;
  const topCategory = searchResults.topCategory;
  let answer = topCategory ? `根据升学百科知识库中的「${topCategory}」相关内容，关于"${query}"的回答如下：\n` : `关于"${query}"的回答如下：\n`;
  const usedCategories = new Set();
  chunks.forEach(chunk => {
    if (!usedCategories.has(chunk.category)) {
      answer += `\n【${chunk.category}】\n`;
      usedCategories.add(chunk.category);
    }
    answer += `- ${chunk.title}: ${chunk.content}\n`;
  });
  if (chunks.length > 2) {
    answer += `\n以上内容涵盖了${Array.from(usedCategories).join('、')}相关知识点。如需了解更多，建议浏览知识库分类。`;
  }
  return { answer, sources: chunks.map(c => ({ category: c.category, title: c.title })) };
}

// POST /api/knowledge/ask (AI-enhanced RAG + personalized)
app.post('/api/knowledge/ask', async (req, res) => {
  try {
    const { question, profile, gradeData } = req.body;
    if (!question || question.trim().length === 0) {
      return res.status(400).json({ error: '请输入问题' });
    }

    // Build personal context
    let personalContext = '';
    if (profile || gradeData) {
      const lines = [];
      if (profile) {
        lines.push(`学生信息：${profile.name || '未知'} | 年级：Grade ${profile.gradeLevel || '?'} | 目标国家：${profile.targetCountry || '未设置'} | 学习习惯：${profile.studyHabit === 'high' ? '高强度' : profile.studyHabit === 'medium' ? '中等' : '低强度'}`);
        if (profile.subjectRows && profile.subjectRows.length > 0) {
          const subjSummary = profile.subjectRows.filter(s => s.gpa > 0).map(s => `${s.name}: ${s.gpa}`).join('、');
          if (subjSummary) lines.push(`当前课程成绩：GPA ${subjSummary}`);
        }
        if (profile.mbti) lines.push(`性格类型：${profile.mbti}`);
        if (profile.hollandType) lines.push(`Holland类型：${profile.hollandType}`);
        if (profile.targetTier) {
          const tierMap = { elite: '顶尖(Top20/G5)', selective: '优秀(Top50/Russell)', good: '良好(Top100)' };
          lines.push(`目标层次：${tierMap[profile.targetTier] || profile.targetTier}`);
        }
      }
      if (gradeData && gradeData.overall) {
        const o = gradeData.overall;
        lines.push(`学业概览：当前GPA ${o.currentGPA} | 预测GPA ${o.predictedGPA} | 目标GPA ${o.targetGPA} | 状态：${o.status === 'on_track' ? '✅ 正常轨道' : '⚠️ 需加强'}`);
        if (o.needsAttention && o.needsAttention.length > 0) {
          lines.push(`⚠️ 需关注的科目：${o.needsAttention.join('、')}`);
        }
      }
      if (lines.length > 0) {
        personalContext = `\n\n## 学生个人背景\n${lines.join('\n')}`;
      }
    }

    const searchResults = searchKnowledgeBase(question);
    const hasRelevantResults = searchResults.chunks && searchResults.chunks.length > 0;
    
    // Build AI prompt with KB context + personal context
    let systemPrompt;
    if (hasRelevantResults) {
      const context = searchResults.chunks.map(c => `[${c.category}] ${c.title}:\n${c.content.substring(0, 1500)}`).join('\n\n');
      systemPrompt = `你是一个专业的升学指导顾问。请基于以下知识库内容，用中文回答学生的问题。回答要专业、准确、条理清晰，给出针对该学生个人情况的具体建议。如果知识库内容不足以回答，请补充你自己的专业知识。不要输出思考过程，不要使用<think>标签，直接给出完整回答。\n\n知识库内容：\n${context}${personalContext}`;
    } else {
      systemPrompt = `你是一个专业的升学指导顾问。请用中文回答学生关于留学申请、国际课程、标准化考试、课外活动、院校选择等方面的问题。回答要专业、准确、条理清晰，给出针对该学生个人情况的具体建议。不要输出思考过程，不要使用<think>标签，直接给出完整回答。${personalContext}`;
    }

    const messages = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: question }
    ];

    try {
      const aiAnswer = await callMiniMax(messages, { maxTokens: 2048 });
      res.json({
        success: true, question, answer: aiAnswer,
        sources: hasRelevantResults ? searchResults.chunks.map(c => ({ category: c.category, title: c.title })) : [],
        aiPowered: true,
        usedPersonalContext: !!personalContext
      });
    } catch (aiErr) {
      console.error('AI call failed, falling back to KB:', aiErr.message);
      const answerData = generateAnswer(question, searchResults);
      res.json({
        success: true, question, answer: answerData.answer,
        sources: answerData.sources, relevantChunks: searchResults.chunks,
        aiPowered: false
      });
    }
  } catch (err) {
    console.error('Knowledge Q&A error:', err);
    res.status(500).json({ error: '查询失败' });
  }
});

// ======================================================================
// GET /api/knowledge/categories (for frontend browser)
// ======================================================================
app.get('/api/knowledge/categories', (req, res) => {
  const categories = {};
  let count = 0;
  kbDocuments.forEach(doc => {
    if (!categories[doc.category]) { categories[doc.category] = []; count++; }
    categories[doc.category].push({ title: doc.title, content: doc.content.substring(0, 200) });
  });
  res.json({ categories: Object.keys(categories), count, grouped: categories });
});

// GET /api/knowledge/browse (for frontend browse tab)
app.get('/api/knowledge/browse', (req, res) => {
  const categories = {};
  kbDocuments.forEach(doc => {
    if (!categories[doc.category]) categories[doc.category] = [];
    categories[doc.category].push({ title: doc.title, content: doc.content.substring(0, 200) });
  });
  res.json({ categories: Object.keys(categories), grouped: categories });
});

// GET /api/knowledge/doc/:title (full document content)
app.get('/api/knowledge/doc/:title', (req, res) => {
  const title = decodeURIComponent(req.params.title);
  const doc = kbDocuments.find(d => d.title === title);
  if (!doc) {
    return res.status(404).json({ error: '文档未找到' });
  }
  res.json({ success: true, doc: { title: doc.title, category: doc.category, content: doc.content } });
});

// ======================================================================
// API: Subject Grade Dashboard (existing)
// ======================================================================
app.post('/api/analyze-grades', (req, res) => {
  const { subjects, targetCountry, gradeLevel, studyHabit } = req.body;
  if (!subjects || !subjects.length) return res.status(400).json({ error: "请至少输入一个学科的成绩" });
  const analysis = subjects.map(s => analyzeSubject(s, gradeLevel, targetCountry, studyHabit));
  const overall = calcOverall(analysis, studyHabit);
  const gaps = genGaps(analysis, targetCountry);
  res.json({ subjectAnalysis: analysis, overall, gapResources: gaps, studyResources: getSR(analysis, targetCountry) });
});

function analyzeSubject(s, gradeLevel, targetCountry, studyHabit) {
  const cur = parseFloat(s.gpa) || 3.0;
  const hist = genPast(cur, gradeLevel);
  const pred = predGPA(cur, hist, gradeLevel);
  const tg = getTG(targetCountry);
  const gap = Math.max(0, tg - pred);
  const sc = s.code ? s.code.toLowerCase() : '';
  const info = KB.StudyMethods.bySubject[sc];
  return {
    code: s.code, name: s.name, currentGPA: Math.round(cur*100)/100,
    gpaHistory: hist, predictedGPA: Math.round(pred*100)/100, targetGPA: tg,
    gap: Math.round(gap*100)/100,
    trend: pred > cur ? "up" : pred < cur ? "down" : "stable",
    confidence: hist.length >= 3 ? "high" : hist.length >= 2 ? "medium" : "low",
    studyTips: info ? info.tips : "定期复习+刷题+查漏补缺",
    resources: info ? info.resources : ["教材 + 历年真题 + 错题本"],
    commonMistakes: info ? info.commonMistakes : [],
    weeklySuggestion: wkHours(cur, tg),
    relevantCompetitions: KB.competitions.filter(c => isRel(s.code, c.focus)).slice(0, 2)
  };
}

function genPast(cur, gradeLevel) {
  const gl = parseInt(gradeLevel) || 10;
  const count = Math.min(gl - 6, 6);
  const past = []; let gpa = cur - 0.15 + Math.random() * 0.3;
  for (let i = 0; i < Math.max(count, 2); i++) {
    gpa += (Math.random() - 0.45) * 0.2;
    gpa = Math.max(1.0, Math.min(4.0, gpa));
    past.push({ semester: `Sem ${i+1}`, grade: `${7+i}`, gpa: Math.round(gpa*100)/100 });
  }
  past[past.length-1].gpa = cur;
  past.sort((a,b) => a.grade.localeCompare(b.grade) || a.semester.localeCompare(b.semester));
  return past;
}

function predGPA(cur, hist, gl) {
  if (!hist || hist.length < 2) return Math.min(4.0, cur + (parseInt(gl||10)>=11?0.05:0.1));
  const vals = hist.map(h=>h.gpa); const n = vals.length;
  const xM = (n-1)/2; const yM = vals.reduce((a,b)=>a+b,0)/n;
  let n1=0,d1=0; for(let i=0;i<n;i++){n1+=(i-xM)*(vals[i]-yM);d1+=(i-xM)*(i-xM);}
  const sl = d1>0?n1/d1:0;
  return Math.max(1.0, Math.min(4.0, Math.round((yM+sl*n+cur)/2*100)/100));
}

function getTG(c) { return {US:3.8,UK:3.7,HK:3.5,AU:3.3,CA:3.5,SG:3.6}[c]||3.5; }
function wkHours(cur,tg) { const g=tg-cur; return g>=0.5?{hoursPerWeek:12,message:"需大幅提升"}:g>=0.3?{hoursPerWeek:8,message:"需加强"}:g>=0.1?{hoursPerWeek:5,message:"小幅提升"}:{hoursPerWeek:3,message:"保持"}; }
function isRel(code,focus) { const m={MATH:["数学","计算机"],PHYS:["物理"],CHEM:["化学"],BIO:["生物","神经科学"],ENG:["人文社科"],HIST:["人文社科"],ECO:["商科","数学"],CS:["计算机","数学"]}; return (m[code]||[]).some(f=>focus.includes(f)); }
function calcOverall(analysis, sh) {
  const co = analysis.reduce((s,a)=>s+a.currentGPA,0)/analysis.length;
  const po = analysis.reduce((s,a)=>s+a.predictedGPA,0)/analysis.length;
  const ag = analysis.reduce((s,a)=>s+a.gap,0)/analysis.length;
  const hb = sh==='high'?0.1:sh==='medium'?0:-0.1;
  return { currentGPA:Math.round(co*100)/100, predictedGPA:Math.min(4.0,Math.round((po+hb)*100)/100), targetGPA:analysis[0]?.targetGPA||3.5, overallGap:Math.round(ag*100)/100, confidence:analysis.filter(a=>a.confidence==='high').length>=3?"高":"中", needsAttention:analysis.filter(a=>a.trend==='down').map(a=>a.name), status:(po+hb)>=analysis[0]?.targetGPA?"on_track":"needs_improvement" };
}
function genGaps(analysis,c) { return analysis.filter(a=>a.gap>0.1).map(a=>({subject:a.name,gap:a.gap,targetedResources:a.resources.slice(0,3),studyMethod:a.studyTips,competitionAdvice:a.relevantCompetitions.map(c=>({name:c.name,level:c.level})),weeklyPlan:a.weeklySuggestion})); }
function getSR(analysis,c) { const r=KB.countryRules[c]; return {countryRules:r?{requirements:r.requirements,application:r.application,admissionStyle:r.admissionStyle,topSchools:r.topSchools}:null,testPrep:KB.testPrep,generalMethods:KB.StudyMethods.general}; }

// ======================================================================
// API: Enriched Recommendations
// ======================================================================
app.post('/api/recommend', (req, res) => {
  const { hollandType, mbti, targetCountry, studyHabit, gradeLevel } = req.body;
  const h = KB.holland[hollandType] || KB.holland.I;
  const m = KB.mbtiMap[mbti] || {};
  const cr = KB.countryRules[targetCountry];
  const paths = Object.entries(KB.uniRankings).map(([k,d])=>({...d,key:k,matchScore:Math.min(100,(d.country===targetCountry?30:0)+(parseInt(gradeLevel||10)>=11?5:0)+50)})).sort((a,b)=>b.matchScore-a.matchScore);
  const comps = KB.competitions.filter(c=>parseInt(gradeLevel||10)>=parseInt(c.grades.split('-')[0].replace('G',''))).slice(0,5);
  const summer = KB.summerPrograms.filter(s=>parseInt(gradeLevel||10)>=parseInt(s.grades.split('-')[0].replace('G',''))).slice(0,4);
  res.json({ universityPaths: paths, hollandProfile: h, mbtiProfile: m, countryGuide: cr, competitions: comps, summerPrograms: summer, caseStudies: KB.caseStudies.slice(0,3), multiCountryStrategy: KB.multiCountry, activityGuide: KB.activityGuide, testPrep: KB.testPrep, personalitySummary: `${h.label} + ${mbti} ${m.name||''}: ${m.traits||''}`, timestamp: new Date().toISOString(), enriched: true });
});

// ======================================================================
// API: AI Chat (pure AI conversation)
// ======================================================================
app.post('/api/ai/chat', async (req, res) => {
  try {
    const { message, history } = req.body;
    if (!message || message.trim().length === 0) {
      return res.status(400).json({ error: '请输入消息' });
    }
    const messages = [
      { role: 'system', content: '你是一个专业的升学指导顾问，精通国际教育体系（IB/AP/A-Level）、留学申请（美/英/加/澳/港/新）、竞赛规划、课外活动、文书写作、面试准备等。请用中文回答，专业、准确、有建设性。不要输出思考过程，不要使用<think>标签，直接给出完整回答。可以反问澄清需求，也可以主动给出具体建议。' }
    ];
    if (Array.isArray(history)) {
      history.slice(-10).forEach(msg => {
        if (msg.role && msg.content) messages.push({ role: msg.role, content: msg.content });
      });
    }
    messages.push({ role: 'user', content: message });

    const aiReply = await callMiniMax(messages, { maxTokens: 2048, temperature: 0.8 });
    res.json({ success: true, reply: aiReply });
  } catch (err) {
    console.error('AI chat error:', err);
    res.status(500).json({ error: 'AI服务暂时不可用，请稍后再试。' });
  }
});

// ======================================================================
// API: LLM-Powered Study Abroad Roadmap
// ======================================================================
app.post('/api/plan', async (req, res) => {
  try {
    const { name, gradeLevel, curriculum, targetCountry, targetUnis, currentGPA, sat, toefl, ielts, activities, interests, strengths, hollandType, mbti } = req.body;

    if (!gradeLevel || !curriculum || !targetCountry) {
      return res.status(400).json({ error: '请提供年级、课程体系和目标国家' });
    }

    const curriculumMap = { AP: 'AP美国大学先修课程', IB: 'IB国际文凭课程', ALEVEL: 'A-Level英国高中课程', 'ALEVEL': 'A-Level英国高中课程' };
    const curriculumName = curriculumMap[curriculum.toUpperCase()] || curriculum;
    const countryMap = { US: '美国', UK: '英国', HK: '香港', SG: '新加坡', CA: '加拿大', AU: '澳大利亚' };
    const countryName = countryMap[targetCountry.toUpperCase()] || targetCountry;

    const systemPrompt = `你是一个国际升学规划专家，精通AP/IB/A-Level三大课程体系，熟悉美国、英国、加拿大、澳大利亚、香港、新加坡的大学申请流程和录取标准。

请为学生生成一份个性化升学规划路径报告，必须包含以下JSON结构（所有中文输出）：

{
  "summary": "总体概述，2-3句话说明该生的升学规划策略",
  "timeline": {
    "current": { "focus": "当前阶段(G10/G11/G12)重点任务", "actions": ["具体行动1","具体行动2","具体行动3"] },
    "next6months": { "focus": "未来6个月重点任务", "actions": ["具体行动1","具体行动2","具体行动3"] },
    "next12months": { "focus": "未来12个月重点任务", "actions": ["具体行动1","具体行动2","具体行动3"] },
    "application": { "focus": "申请季关键任务", "actions": ["具体行动1","具体行动2","具体行动3"] }
  },
  "subjectStrategy": { "strengthened": ["应加强的学科1","应加强的学科2"], "leveraged": ["可发挥优势的学科1","应加强的学科2"], "tips": "选课和学习策略建议" },
  "examPlan": { "sat": "SAT备考建议", "toefl": "托福/雅思备考建议", "ap": "AP考试规划", "timeline": "考试时间线" },
  "activitiesPlan": { "core": ["核心活动1","核心活动2","核心活动3"], "supplementary": ["辅助活动1","辅助活动2"], "principle": "活动规划原则" },
  "competitionPlan": [ { "name": "竞赛名称", "level": "竞赛级别", "bestTime": "最佳参赛年级", "prep": "备赛建议" } ],
  "universityList": [ { "tier": "冲刺/匹配/保底", "name": "学校名称", "country": "国家", "requirement": "录取要求分析", "myMatch": "该生匹配度分析" } ],
  "riskPoints": ["风险点1","风险点2"],
  "keyAdvice": "最关键的3条建议"
}

请严格输出纯JSON，不要有markdown代码块包裹，不要有<think>标签。`;

    const userContent = `学生信息：
- 姓名：${name || '未提供'}
- 当前年级：Grade ${gradeLevel}
- 课程体系：${curriculumName}
- 目标国家：${countryName}
- 目标院校：${targetUnis || '未明确'}
- 当前GPA：${currentGPA || '未提供'}
- SAT成绩：${sat || '未提供'}
- 托福成绩：${toefl || '未提供'}
- 雅思成绩：${ielts || '未提供'}
- 课外活动：${activities || '未提供'}
- 兴趣方向：${interests || '未提供'}
- 优势学科：${strengths || '未提供'}
- Holland类型：${hollandType || '未提供'}
- MBTI：${mbti || '未提供'}

请基于以上信息，生成一份详细的个性化升学规划路径报告。`;

    const messages = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userContent }
    ];

    const planJson = await callMiniMax(messages, { maxTokens: 4096, temperature: 0.7 });

    let plan;
    try {
      plan = JSON.parse(planJson);
    } catch (e) {
      // Try to extract JSON from response
      const jsonMatch = planJson.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        plan = JSON.parse(jsonMatch[0]);
      } else {
        return res.status(500).json({ error: '规划生成失败，请稍后再试', raw: planJson });
      }
    }

    res.json({
      success: true,
      student: { name, gradeLevel, curriculum, targetCountry, targetUnis, currentGPA, sat, toefl, ielts },
      plan,
      generatedAt: new Date().toISOString(),
      aiPowered: true
    });
  } catch (err) {
    console.error('Plan generation error:', err);
    res.status(500).json({ error: '规划生成服务暂时不可用，请稍后再试' });
  }
});

// ======================================================================
// SPA Fallback — serve index.html for non-API routes
// ======================================================================
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ======================================================================
// Serve & Start
// ======================================================================
app.listen(PORT, '0.0.0.0', () => {
  console.log(`AI Academic Navigator v4 (Auth + RAG) running on http://0.0.0.0:${PORT}`);
  console.log(`KB docs: ${kbDocuments.length} chunks, JWT auth enabled`);
});
