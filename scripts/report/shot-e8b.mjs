import { launch, newPage, shot, close, viewport, goto } from "./cdp.mjs";

const OUT = "D:/work/软件应用开发/素材/";
await launch({ port: 9411 });
const page = await newPage();

// 图1：桌面宽度下的判定结果页
await shot(page, {
  url: "http://127.0.0.1:4173/ai.html",
  out: OUT + "E8-图1-内容判定页面.png",
  width: 1360, height: 1000, scale: 1.4, wait: 2600,
});
console.log("图1 ok");

// 图2：首页入口
await shot(page, {
  url: "http://127.0.0.1:4173/",
  out: OUT + "E8-图2-首页AI入口.png",
  width: 1360, height: 620, scale: 1.4, wait: 1800,
});
console.log("图2 ok");

// 图4：手机宽度（复测证据）
await viewport(page, { width: 390, height: 900, scale: 2, mobile: true });
await goto(page, "http://127.0.0.1:4173/ai.html", 2200);
await shot(page, {
  url: "http://127.0.0.1:4173/ai.html",
  out: OUT + "E8-图4-手机宽度下的判定页.png",
  width: 390, height: 900, scale: 2, mobile: true, wait: 1800,
});
console.log("图4 ok");

await close();
process.exit(0);