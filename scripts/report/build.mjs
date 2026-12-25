// 把实验报告 Markdown 渲染成 HTML，再用本机 Edge 无头模式打印成 PDF。
// 用法：node scripts/report/build.mjs 1
//       一次构建 1、2、3：node scripts/report/build.mjs all
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const MARKED = "C:/Users/18394/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/marked/lib/marked.esm.js";
const { marked } = await import(pathToFileURL(MARKED).href);

const root = "D:/work/软件应用开发";
const EDGE = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";

const reports = {
  "1": {
    md: "实验1-AI软件开发环境安装与配置.md",
    html: "实验1-AI软件开发环境安装与配置.html",
    pdf: "软工2班-24111302097-蔡春阳-实验1-AI软件开发环境安装与配置.pdf",
    title: "实验1：AI软件开发环境安装与配置",
  },
  "2": {
    md: "实验2-个人软件选题与需求分析.md",
    html: "实验2-个人软件选题与需求分析.html",
    pdf: "软工2班-24111302097-蔡春阳-实验2-个人软件选题与需求分析.pdf",
    title: "实验2：个人软件选题与需求分析",
  },
  "3": {
    md: "实验3-软件架构与界面设计.md",
    html: "实验3-软件架构与界面设计.html",
    pdf: "软工2班-24111302097-蔡春阳-实验3-软件架构与界面设计.pdf",
    title: "实验3：软件架构与界面设计",
  },
  "4": {
    md: "实验4-软件基础功能开发.md",
    html: "实验4-软件基础功能开发.html",
    pdf: "软工2班-24111302097-蔡春阳-实验4-软件基础功能开发.pdf",
    title: "实验4：软件基础功能开发",
  },
  "5": {
    md: "实验5-LLM、Context与RAG实现.md",
    html: "实验5-LLM、Context与RAG实现.html",
    pdf: "软工2班-24111302097-蔡春阳-实验5-LLM、Context与RAG实现.pdf",
    title: "实验5：LLM、Context与RAG实现",
  },
  "7": {
    md: "实验7-软件核心AI能力原型设计与开发.md",
    html: "实验7-软件核心AI能力原型设计与开发.html",
    pdf: "软工2班-24111302097-蔡春阳-实验7-个人软件核心AI能力原型设计与开发.pdf",
    title: "实验7：个人软件核心AI能力原型设计与开发",
  },
  "8": {
    md: "实验8-AI能力与软件系统集成.md",
    html: "实验8-AI能力与软件系统集成.html",
    pdf: "软工2班-24111302097-蔡春阳-实验8-AI能力与软件系统集成.pdf",
    title: "实验8：AI能力与软件系统集成",
  },
  "9": {
    md: "实验9-Harness可靠性与迭代优化.md",
    html: "实验9-Harness可靠性与迭代优化.html",
    pdf: "软工2班-24111302097-蔡春阳-实验9-Harness可靠性与迭代优化.pdf",
    title: "实验9：Harness可靠性与迭代优化",
  },
  "10": {
    md: "实验10-AI软件安全风险分析与防护.md",
    html: "实验10-AI软件安全风险分析与防护.html",
    pdf: "软工2班-24111302097-蔡春阳-实验10-AI软件安全风险分析与防护.pdf",
    title: "实验10：AI软件安全风险分析与防护",
  },
  "final": {
    md: "最终个人软件设计与实现.md",
    html: "最终个人软件设计与实现.html",
    pdf: "软工2班-24111302097-蔡春阳-最终个人软件设计与实现.pdf",
    title: "青盾：最终个人软件设计与实现",
  },
};

const css = `
@page { size: A4; margin: 22mm 20mm 20mm; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body {
  font-family: "Times New Roman", SimSun, "Songti SC", serif;
  font-size: 10.5pt;
  line-height: 1.62;
  color: #000;
  text-align: justify;
  text-justify: inter-ideograph;
}
h1 {
  font-family: SimHei, "Heiti SC", sans-serif;
  font-size: 20pt;
  font-weight: normal;
  text-align: center;
  line-height: 1.4;
  margin: 0 0 6mm;
  letter-spacing: 0.5pt;
}
h2 {
  font-family: SimHei, "Heiti SC", sans-serif;
  font-size: 14pt;
  font-weight: normal;
  margin: 7mm 0 2.5mm;
  break-after: avoid;
  page-break-after: avoid;
}
h3 {
  font-family: SimHei, "Heiti SC", sans-serif;
  font-size: 12pt;
  font-weight: normal;
  margin: 5mm 0 2mm;
  break-after: avoid;
  page-break-after: avoid;
}
h4 {
  font-family: SimHei, "Heiti SC", sans-serif;
  font-size: 10.5pt;
  font-weight: normal;
  margin: 4mm 0 1.5mm;
  break-after: avoid;
  page-break-after: avoid;
}
p { margin: 0 0 0.35em; text-indent: 2em; orphans: 2; widows: 2; }
p.caption {
  text-indent: 0;
  text-align: center;
  font-size: 9.5pt;
  margin: 1mm 0 5mm;
  break-before: avoid;
  page-break-before: avoid;
}
ul, ol { margin: 0 0 2mm; padding-left: 2.2em; }
li { margin: 0 0 0.15em; line-height: 1.55; }
li p { text-indent: 0; }
blockquote { margin: 2mm 0 3mm; padding: 0 0 0 3mm; border-left: 1.2pt solid #999; color: #222; }
blockquote p { text-indent: 0; }
code {
  font-family: Consolas, "Courier New", monospace;
  font-size: 9pt;
  background: #f2f2f2;
  padding: 0 1.5pt;
}
pre {
  font-family: Consolas, "Courier New", monospace;
  font-size: 8.5pt;
  line-height: 1.45;
  background: #f7f7f7;
  border: 0.4pt solid #d0d0d0;
  padding: 2.5mm 3mm;
  margin: 2mm 0 3mm;
  white-space: pre-wrap;
  word-break: break-all;
  text-align: left;
  break-inside: avoid;
  page-break-inside: avoid;
}
pre code { background: none; padding: 0; font-size: inherit; }
img {
  display: block;
  max-width: 100%;
  max-height: 190mm;
  margin: 3mm auto 1mm;
  break-inside: avoid;
  page-break-inside: avoid;
  border: 0.4pt solid #c8c8c8;
}
hr { border: 0; border-top: 0.6pt solid #999; margin: 5mm 0; }
strong { font-weight: bold; }
a { color: #000; text-decoration: none; border-bottom: 0.4pt solid #888; }
`;

function renderCaption(markdown) {
  // 图题统一写成 “**图3 ……**”，渲染后转成居中的图题段落。
  return markdown.replace(/^\*\*((?:图|表)\s?\d+[^\n*]{0,200})\*\*[ \t]*$/gm, (m, text) => {
    return `@@CAPTION@@${text.trim()}`;
  });
}

function postProcess(html) {
  return html
    .replace(/<p>@@CAPTION@@([\s\S]*?)<\/p>/g, '<p class="caption">$1</p>')
    .replace(/<p>@@CAPTION@@/g, '<p class="caption">');
}

function build(key) {
  const r = reports[key];
  const mdPath = path.join(root, r.md);
  const htmlPath = path.join(root, r.html);
  const pdfPath = path.join(root, r.pdf);
  if (!fs.existsSync(mdPath)) throw new Error(`missing ${mdPath}`);

  const markdown = renderCaption(fs.readFileSync(mdPath, "utf8").replace(/\r\n/g, "\n"));
  const body = postProcess(marked.parse(markdown, { gfm: true, breaks: false }));
  const baseHref = pathToFileURL(root + "/").href;

  // 检查引用的图片是否都在磁盘上
  const missing = [];
  for (const m of markdown.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)) {
    const rel = decodeURI(m[1]);
    if (!fs.existsSync(path.join(root, rel))) missing.push(rel);
  }
  if (missing.length) throw new Error(`缺图：${missing.join(", ")}`);

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<base href="${baseHref}">
<title>${r.title}</title>
<style>${css}</style>
</head>
<body>
${body}
</body>
</html>`;
  fs.writeFileSync(htmlPath, html, "utf8");

  const tmp = path.join(root, ".build", `pdf-${key}`);
  fs.mkdirSync(path.join(root, ".build"), { recursive: true });
  const args = [
    "--headless=new",
    "--disable-gpu",
    "--no-first-run",
    "--no-default-browser-check",
    `--user-data-dir=${tmp}`,
    "--virtual-time-budget=8000",
    "--no-pdf-header-footer",
    "--print-to-pdf-no-header",
    `--print-to-pdf=${pdfPath}`,
    pathToFileURL(htmlPath).href,
  ];
  const res = spawnSync(EDGE, args, { stdio: "ignore", timeout: 180000 });
  if (!fs.existsSync(pdfPath)) {
    throw new Error(`pdf not produced (${res.status}) ${pdfPath}`);
  }
  const size = fs.statSync(pdfPath).size;

  // Chromium 生成的 PDF 结构里 "/Type /Page" 不带 s 的个数即页数
  const buf = fs.readFileSync(pdfPath);
  let pages = 0;
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] === 0x2f && buf.toString("latin1", i, i + 11) === "/Type /Page") {
      const next = buf.toString("latin1", i + 11, i + 13);
      if (!next.startsWith("s")) pages++;
    }
  }
  console.log(`${r.pdf}  ${(size / 1024).toFixed(0)} KB  ~${pages} pages`);
  return { pdfPath, pages };
}

const target = process.argv[2] || "all";
const keys = target === "all" ? ["1", "2", "3"] : [target];
for (const k of keys) build(k);