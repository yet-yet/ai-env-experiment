import { launch, newPage, shot, close } from "./cdp.mjs";

const OUT = "D:/work/软件应用开发/素材/";
await launch({ port: 9404 });
const page = await newPage();

const shots = [
  { url: "http://127.0.0.1:4173/", out: OUT + "E4-图1-页面初始状态.png", width: 1280, height: 860, scale: 1.5 },
  { url: "http://127.0.0.1:4173/", out: OUT + "E4-图2-完整闭环结果.png", width: 1280, height: 900, scale: 1.5 },
];

for (const s of shots) {
  await shot(page, { ...s, wait: 1800 });
  console.log("saved", s.out);
}

await close();
process.exit(0);