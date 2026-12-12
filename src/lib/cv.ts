import fs from "node:fs";
import path from "node:path";

export interface CvWorkItem {
  period: string;
  role: string;
  org: string;
  location: string;
  summary: string;
  highlights: string[];
}

export interface CvEduItem {
  period: string;
  degree: string;
  institution: string;
  area: string;
  location: string;
  notes: string[];
  url?: string;
}

export interface CvPubItem {
  year: string;
  title: string;
  venue: string;
  summary: string;
  url?: string;
  isOral?: boolean;
}

export interface CvAwardItem {
  period: string;
  title: string;
  awarder: string;
  category: "competition" | "school";
}

export interface CvProjectItem {
  period: string;
  name: string;
  summary: string;
  url?: string;
}

export interface CvTeachingItem {
  term: string;
  course: string;
}

export interface CvSkillGroup {
  label: string;
  value: string;
}

export interface BilingualCvData {
  en: {
    profile: string;
    work: CvWorkItem[];
    education: CvEduItem[];
    publications: CvPubItem[];
    preprints: CvPubItem[];
    awards: CvAwardItem[];
    projects: CvProjectItem[];
    teaching: CvTeachingItem[];
    skills: CvSkillGroup[];
  };
  zh: {
    profile: string;
    work: CvWorkItem[];
    education: CvEduItem[];
    publications: CvPubItem[];
    preprints: CvPubItem[];
    awards: CvAwardItem[];
    projects: CvProjectItem[];
    teaching: CvTeachingItem[];
    skills: CvSkillGroup[];
  };
}

function fmtRange(start?: string, end?: string, presentLabel = "Present"): string {
  const fmt = (s?: string) => (s ? s.split("-").slice(0, 2).join(".") : "");
  const a = fmt(start);
  const b = end ? fmt(end) : presentLabel;
  return a ? `${a} – ${b}` : b;
}

export function getBilingualCv(): BilingualCvData {
  const resumePath = path.join(process.cwd(), "assets/json/resume.json");
  const raw = JSON.parse(fs.readFileSync(resumePath, "utf-8"));

  const enWork: CvWorkItem[] = (raw.work || []).map((w: any) => ({
    period: fmtRange(w.startDate, w.endDate, "Present"),
    role: w.position || "",
    org: w.name || "",
    location: "Beijing, China",
    summary: w.summary || "",
    highlights: w.highlights || [],
  }));

  const enEdu: CvEduItem[] = (raw.education || []).map((e: any) => ({
    period: fmtRange(e.startDate, e.endDate, "Expected"),
    degree: e.studyType || "",
    institution: e.institution || "",
    area: e.area || "",
    location: e.location || "",
    notes: [e.score, ...(e.courses || [])].filter(Boolean),
    url: e.url,
  }));

  const enPubs: CvPubItem[] = (raw.publications || []).map((p: any) => ({
    year: p.releaseDate || "",
    title: p.name || "",
    venue: p.publisher || "",
    summary: p.summary || "",
    url: p.url,
    isOral: /oral/i.test(p.publisher || ""),
  }));

  const enPreprints: CvPubItem[] = (raw.preprints || []).map((p: any) => ({
    year: p.releaseDate || "",
    title: p.name || "",
    venue: p.publisher || "",
    summary: p.summary || "",
    url: p.url,
  }));

  const enAwards: CvAwardItem[] = [
    { period: "2018 – 2021", title: "Gold Medals, ICPC EC-Final and Asia Regional Contests", awarder: "ICPC Foundation", category: "competition" },
    { period: "2019 – 2021", title: "Gold Medals, CCPC Finals and Regional Contests", awarder: "China Computer Federation", category: "competition" },
    { period: "2017", title: "Gold Medal, National Olympiad in Informatics (NOI)", awarder: "China Computer Federation", category: "competition" },
    { period: "2026", title: "Peking University Merit Student · National Scholarship", awarder: "Peking University / Ministry of Education", category: "school" },
    { period: "2023", title: "Outstanding Research Award", awarder: "Peking University", category: "school" },
    { period: "2022", title: "Outstanding Graduate of Beijing", awarder: "Beijing Municipal Education Commission", category: "school" },
    { period: "2019 – 2021", title: "National Scholarship · PKU First-Class Scholarship · Merit Student Model", awarder: "Peking University / Ministry of Education", category: "school" },
  ];

  const enProjects: CvProjectItem[] = (raw.projects || []).map((pr: any) => ({
    period: fmtRange(pr.startDate, pr.endDate),
    name: pr.name || "",
    summary: pr.summary || "",
    url: pr.url || undefined,
  }));

  const enTeaching: CvTeachingItem[] = [
    { term: "Spring 2024", course: "Introduction to Probabilistic Programming (Graduate Course)" },
    { term: "Fall 2024", course: "Introduction to Discrete Mathematics" },
    { term: "Spring 2023", course: "Programming Practice" },
    { term: "Fall 2022", course: "Introduction to Computation (B)" },
    { term: "Fall 2020", course: "Data Structures and Algorithms Practice" },
  ];

  const enSkills: CvSkillGroup[] = [
    { label: "Programming", value: "C/C++, Python, Linux, Git, Docker" },
    { label: "Research", value: "Explainable AI (XAI), Machine Learning, LLMs, Unified Multimodal Models" },
    { label: "Languages", value: "Mandarin (Native), English (Fluent · CET-6: 628), Cantonese (Learning)" },
    { label: "Hobbies", value: "Swimming, Long-distance Running, Sim Racing, Formula 1" },
  ];

  return {
    en: {
      profile: raw.basics?.summary || "",
      work: enWork,
      education: enEdu,
      publications: enPubs,
      preprints: enPreprints,
      awards: enAwards,
      projects: enProjects,
      teaching: enTeaching,
      skills: enSkills,
    },
    zh: {
      profile:
        "我的研究聚焦可解释人工智能（XAI），尤其关注面向 LLM 与多模态模型的高性能与高效解释方法，以及基于解释的模型优化与控制。除学术研究外，我拥有大语言模型与多模态/图像生成模型预训练经验。此外，长期算法竞赛训练（NOI 金牌、ICPC/CCPC 金牌）也为我提供了扎实的算法基础与工程实现能力。",
      work: [
        {
          period: "2026.06 – 至今",
          role: "研究实习生（Ace「顶尖实习生」计划）· Dots 团队",
          org: "小红书",
          location: "北京",
          summary: "统筹大语言模型预训练数据生产、数据配比策略迭代及代码语料管线建设。",
          highlights: [
            "统筹大语言模型预训练数据生产进度，协调各数据方向的交付节奏与整合工作，负责数据配比策略的设计与迭代。",
            "负责预训练代码语料的管线建设。",
          ],
        },
        {
          period: "2025.07 – 2026.05",
          role: "研究实习生（青云计划）· 混元多模态模型团队",
          org: "腾讯",
          location: "北京",
          summary: "参与基于 HunyuanImage 的 ATLAS 研发，探索布局驱动的可控多模态图像生成。",
          highlights: [
            "以布局连接空间推理、目标规划与图像生成，显著提升复杂空间指令下的可控生成能力（NeurIPS 2026）。",
            "研究共享位置标记与基于强化学习的布局对齐方法，改善规划布局与生成结果的一致性，并支持细粒度图像编辑。",
          ],
        },
      ],
      education: [
        {
          period: "2022.09 – 2027.06（预计）",
          degree: "博士研究生 · 计算机软件与理论",
          institution: "北京大学 · 计算机学院 · 程序设计语言研究室",
          area: "可解释人工智能（XAI）与大模型",
          location: "北京",
          notes: ["导师：张昕教授"],
          url: "https://www.pku.edu.cn/",
        },
        {
          period: "2018.09 – 2022.06",
          degree: "学士 · 计算机科学与技术",
          institution: "北京大学 · 信息科学技术学院",
          area: "计算机科学与技术",
          location: "北京",
          notes: ["GPA 排名前 11%", "北京市优秀毕业生"],
          url: "https://www.pku.edu.cn/",
        },
        {
          period: "2012.09 – 2018.06",
          degree: "初中及高中",
          institution: "重庆市第八中学校",
          area: "",
          location: "重庆",
          notes: [],
          url: "https://www.cqbz.cn/",
        },
      ],
      publications: [
        {
          year: "2026",
          title: "Think, Plan, Paint: Layout-Aware Reasoning for Controllable Image Generation in Unified Models",
          venue: "NeurIPS 2026",
          summary: "提出 ATLAS，以布局作为贯穿空间推理、显式物体规划与图像渲染的共享表示，在统一多模态图像生成基准上取得领先表现，并支持指令编辑与多模态定位。",
          url: "https://arxiv.org/abs/2607.16409",
        },
        {
          year: "2026",
          title: "Revitalizing Black-Box Interpretability: Actionable Interpretability for LLMs via Proxy Models",
          venue: "ACL 2026 主会（Oral, 4.12%）",
          summary: "提出基于代理模型的筛选-应用解释框架，以仅 9.5% 的成本实现 90% 以上解释保真度，有效赋能提示压缩与有毒样本移除。",
          url: "https://aclanthology.org/2026.acl-long.220/",
          isOral: true,
        },
        {
          year: "2026",
          title: "Focus-LIME: Surgical Interpretation of Long-Context Large Language Models via Proxy-Based Neighborhood Selection",
          venue: "IJCAI-ECAI 2026",
          summary: "提出粗到细的长上下文解释框架 Focus-LIME，通过代理模型筛选扰动邻域，使长文本细粒度特征归因变得高效且忠实。",
          url: "https://arxiv.org/abs/2602.04607",
        },
        {
          year: "2025",
          title: "ReX: A framework for incorporating temporal information in model-agnostic local explanation techniques",
          venue: "AAAI 2025（Oral, 4.68%）",
          summary: "提出统一引入时序信息的通用局部解释框架 ReX，在 Anchors、LIME 和 Kernel SHAP 上显著提升变长输入解释保真度。",
          url: "https://ojs.aaai.org/index.php/AAAI/article/view/34079",
          isOral: true,
        },
        {
          year: "2026",
          title: "Guiding LLM-based Loop Invariant Synthesis via Feedback on Local Reasoning Errors",
          venue: "TOPLAS, 2026",
          summary: "通过形式化验证 LLM 推理过程精准定位局部逻辑错误并反馈修正，工具 LORIS 在 460 个 C 程序上取得 93.1% 成功率。",
          url: "https://dl.acm.org/doi/10.1145/3806652",
        },
        {
          year: "2026",
          title: "MAnchors: Memorization-Based Acceleration of Anchors via Rule Reuse and Transformation",
          venue: "ICML 2026",
          summary: "提出基于规则记忆与横纵向转换的 Anchors 加速框架，在保持解释保真度的同时大幅缩短生成耗时。",
          url: "https://arxiv.org/abs/2502.11068",
        },
      ],
      preprints: [
        {
          year: "2024",
          title: "ConLUX: Concept-Based Local Unified Explanations",
          venue: "arXiv:2410.12439",
          summary: "利用大模型扰动将局部解释统一扩展为概念级解释，同时支持归因、充分条件与反事实三种解释形式。",
          url: "https://arxiv.org/abs/2410.12439",
        },
        {
          year: "2026",
          title: "MSBench: Benchmarking Script-Controlled Multi-Shot Text-to-Video Generation",
          venue: "arXiv:2611.29417",
          summary: "面向脚本可控多镜头文生视频的评测基准，基于结构化 Scene-Entity-Shot 迷你脚本与四维 11 项混合评测指标。",
          url: "https://arxiv.org/abs/2611.29417",
        },
        {
          year: "2026",
          title: "STR: Supervised Transcoder Replacement for Reducing Steering Side Effects",
          venue: "arXiv:2609.32519",
          summary: "通过监督训练稀疏 transcoder 替换干预层 MLP，在保持目标控制能力的同时显著降低激活引导的安全副作用。",
          url: "https://arxiv.org/abs/2609.32519",
        },
        {
          year: "2026",
          title: "WASD: Locating Critical Neurons as Sufficient Conditions for Explaining and Controlling LLM Behavior",
          venue: "arXiv:2603.18474",
          summary: "定位 token 生成的充分神经元激活谓词以解释和控制大模型行为，所得解释比传统归因图更稳定简洁。",
          url: "https://arxiv.org/abs/2603.18474",
        },
      ],
      awards: [
        { period: "2018 – 2021", title: "ICPC EC-Final 金牌，亚洲区域赛金牌", awarder: "ICPC Foundation", category: "competition" },
        { period: "2019 – 2021", title: "CCPC 总决赛金牌，区域赛金牌", awarder: "中国计算机学会（CCF）", category: "competition" },
        { period: "2017", title: "全国青少年信息学奥林匹克竞赛（NOI）金牌", awarder: "中国计算机学会（CCF）", category: "competition" },
        { period: "2026", title: "北京大学三好学生 · 国家奖学金", awarder: "北京大学 / 教育部", category: "school" },
        { period: "2023", title: "北京大学优秀科研奖", awarder: "北京大学", category: "school" },
        { period: "2022", title: "北京市优秀毕业生", awarder: "北京市教委", category: "school" },
        { period: "2019 – 2021", title: "国家奖学金 · 北京大学一等奖学金 · 三好学生标兵", awarder: "北京大学 / 教育部", category: "school" },
      ],
      projects: [
        {
          period: "2023.03 – 2023.06",
          name: "MTML：无数据竞争与死锁的多线程语言",
          summary: "基于 OCaml 开发多线程编程语言 MTML，通过类型系统从根源上静态避免死锁与数据争用。",
          url: "https://github.com/outerform/DPPL-project",
        },
        {
          period: "2023.05 – 2023.06",
          name: "基于用户的协同过滤算法分布式实现与效率对比",
          summary: "分别使用 Spark 与 Hadoop 实现协同过滤算法并系统对比大规模负载下的执行效率。",
        },
        {
          period: "2021.09 – 2021.12",
          name: "EasyFile：自动化电子文档处理工具",
          summary: "针对 Office 文档与 PDF 的自动化格式编辑与信息抽取工具。",
          url: "https://github.com/Yibo-He/EasyFile",
        },
        {
          period: "2021.12 – 2022.01",
          name: "基于启发式 EuSolver 的语法制导程序合成器",
          summary: "针对 CLIA 与程序结构设计启发式规则，提升 SMT 语法制导程序合成效率。",
        },
        {
          period: "2021.09 – 2021.11",
          name: "Java 指针分析器",
          summary: "支持流敏感、上下文敏感与域敏感分析的 Java 指针分析工具，用于辅助检测内存相关缺陷。",
        },
      ],
      teaching: [
        { term: "2024 春", course: "概率编程导论（研究生课）" },
        { term: "2024 秋", course: "离散数学导论" },
        { term: "2023 春", course: "程序设计实习" },
        { term: "2022 秋", course: "计算概论 (B)" },
        { term: "2020 秋", course: "数据结构与算法实习" },
      ],
      skills: [
        { label: "开发能力", value: "C/C++、Python；熟悉 Linux、Git、Docker 等开发与工程工具" },
        { label: "研究方向", value: "可解释人工智能（XAI）、大模型可解释与控制、多模态可控生成" },
        { label: "语言能力", value: "普通话（母语）、英语（流利 · CET-6 628）、粤语（学习中）" },
        { label: "兴趣爱好", value: "游泳、长跑、模拟赛车、F1（法拉利 Tifosi）" },
      ],
    },
  };
}
