import { launch, newPage, shot, close } from "./cdp.mjs";

const OUT = "D:/work/软件应用开发/素材/";
await launch({ port: 9406 });
const page = await newPage();

// 图1：AI 判定页面（有成功结果）
await shot(page, {
  url: "http://127.0.0.1:4173/ai.html",
  out: OUT + "E8-图1-内容判定页面.png",
  width: 1360, height: 950, scale: 1.4, wait: 2600,
});
console.log("saved 图1");

// 图2：基础功能首页（带 AI 入口）
await shot(page, {
  url: "http://127.0.0.1:4173/",
  out: OUT + "E8-图2-首页AI入口.png",
  width: 1360, height: 620, scale: 1.4, wait: 2000,
});
console.log("saved 图2");

await close();
process.exit(0);