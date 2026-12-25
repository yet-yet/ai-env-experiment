// 样例数据：初始化、清空与恢复
// 用法：node scripts/seed.mjs [--reset]
import { reset } from "../src/data/store.mjs";
import { createPolicy, addSession, runEvaluation } from "../src/app/service.mjs";

if (process.argv.includes("--reset")) {
  reset();
  console.log("已清空全部数据（data/db.json 已删除）");
  process.exit(0);
}

reset();

const policy = createPolicy({
  age: 10,
  softLimitMin: 90,
  continuousLimitMin: 180,
  sleepStart: "22:30",
  sleepEnd: "07:00",
  interests: ["恐龙", "篮球", "编程"],
});
console.log(`策略已生成：档位 ${policy.tier}（${policy.tierLabel}），版本 v${policy.version}`);

const day = (h, m) => {
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};

const samples = [
  ["com.ss.android.ugc.aweme", "抖音", day(19, 0), day(19, 45)],
  ["com.xingin.xhs", "小红书", day(19, 48), day(20, 20)],
  ["com.smile.gifmaker", "快手", day(20, 25), day(21, 30)],
  ["com.tencent.mm", "微信", day(23, 10), day(23, 30)],
  ["com.ss.android.ugc.aweme", "抖音", day(23, 40), day(23, 55)],
];

for (const [pkg, label, start, end] of samples) {
  addSession({ packageName: pkg, appLabel: label, startedAt: start, endedAt: end });
}
console.log(`已写入 ${samples.length} 条样例会话`);

const result = runEvaluation();
console.log(`统计：累计 ${result.summary.totalMin} 分钟，最长连续段 ${result.summary.continuousMin} 分钟，睡眠时段 ${result.summary.sleepMin} 分钟`);
console.log(`生成报警 ${result.created.length} 条：`);
for (const a of result.created) {
  console.log(`  [${a.level}] ${a.reason}`);
}