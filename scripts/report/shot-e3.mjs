// 给实验3 的界面原型截图：程序目录 prototype/ 下的五个静态页面。
// 网页 1200x800 @1.5 倍 = 1800x1200；手机 390x844 @2 倍 = 780x1688。
// 单独运行：node scripts/report/shot-e3.mjs
import { launch, newPage, shot, close } from "./cdp.mjs";

const root = "D:/work/软件应用开发/prototype/";
const base = "file:///" + root;
const dst = "D:/work/软件应用开发/素材/";

await launch({ port: 9401 });
const page = await newPage();

const jobs = [
  { file: "parent-wizard.html", out: "E3-图6-家长端配置向导.png", width: 1200, height: 800, scale: 1.5 },
  { file: "child-block.html", out: "E3-图7-孩子端刷新换一批.png", width: 390, height: 844, scale: 2, mobile: true },
  { file: "child-interests.html", out: "E3-图8-孩子端兴趣标签页.png", width: 390, height: 844, scale: 2, mobile: true },
  { file: "child-appeal.html", out: "E3-图9-孩子端申诉页.png", width: 390, height: 844, scale: 2, mobile: true },
  { file: "parent-alerts.html", out: "E3-图10-家长端报警首页.png", width: 1200, height: 800, scale: 1.5 },
];

for (const job of jobs) {
  await shot(page, {
    url: base + job.file,
    out: dst + job.out,
    width: job.width,
    height: job.height,
    scale: job.scale,
    mobile: !!job.mobile,
    wait: 800,
  });
  console.log("shot", job.out, `${job.width}x${job.height} @${job.scale}`);
}

await close();
process.exit(0);