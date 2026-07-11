# 🎓 升学规划 - Academic Navigator

> G10-G12 国际高中留学全周期管理平台

覆盖 AP · IB · A-Level 三大课程体系，从标化冲刺到选校决策，一站式升学导航。

## 功能特性

- ✅ 三大课程体系精准匹配（AP / IB / A-Level）
- 🤖 AI 智能规划引擎
- 📊 成绩追踪（S SAT/托福/AP/IB/A-Level）
- 🎯 智能选校（冲刺·匹配·保底三档推荐）
- 👨‍👩‍👧 亲子协作
- 📅 日历时间线（G10-G12 全部关键节点可视化）
- 🔬 专业探索（MBTI + Holland 性格匹配）
- 🏆 活动推荐（竞赛、夏校、科研项目）

## 技术栈

- **后端：** Node.js + Express
- **前端：** 原生 HTML/CSS/JS
- **数据库：** JSON 文件存储（users.json）
- **认证：** JWT + bcrypt

## 快速启动

```bash
npm install
npm start
```

访问 http://localhost:3000

## 目录结构

```
├── server.js          # Express 服务器
├── package.json       # 依赖配置
├── users.json         # 用户数据
├── public/
│   ├── index.html     # 首页（ landing page）
│   ├── student.html   # 学生端登录
│   └── parent.html    # 家长端
└── uploads/           # 文件上传目录
```

## API 端点

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | /api/auth/register | 用户注册 |
| POST | /api/auth/login | 用户登录 |
| GET  | /api/auth/verify | 验证 token |
| GET  | /api/user/profile | 获取用户资料 |
| PUT  | /api/user/profile | 更新用户资料 |
| POST | /api/analyze-grades | 成绩分析 |
| POST | /api/recommend | 智能选校推荐 |
| GET  | /api/knowledge/browse | 浏览知识库 |
| GET  | /api/knowledge/doc/:title | 获取知识文档 |
| POST | /api/knowledge/ask | AI 知识问答 |

## 部署

本项目已在 http://150.109.254.155 生产运行。

如需部署到 Vercel/Netlify 等静态托管平台，需要将 API 分离或使用 Serverless Functions。
