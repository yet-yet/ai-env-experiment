import { launch, newPage, shot, close } from "./cdp.mjs";

const OUT = "D:/work/软件应用开发/素材/";
await launch({ port: 9412 });
const page = await newPage();

// 判定页（含新的复核凭据区）
await shot(page, {
  url: "http://127.0.0.1:4173/ai.html",
  out: OUT + "final-图3-内容判定页.png",
  width: 1360, height: 1000, scale: 1.4, wait: 2600,
});
console.log("图3 ok");

// 基础功能页
await shot(page, {
  url: "http://127.0.0.1:4173/",
  out: OUT + "final-图2-基础功能页.png",
  width: 1360, height: 820, scale: 1.4, wait: 2200,
});
console.log("图2 ok");

await close();
process.exit(0);