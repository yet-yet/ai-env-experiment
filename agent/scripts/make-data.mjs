// 生成合成样例数据（无真实用户信息）。固定随机种子，保证可复现。
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "../src/config.mjs";

const seed = 20261026;
let state = seed;
function rnd() {
  // 线性同余，确定性
  state = (state * 1103515245 + 12345) % 2147483648;
  return state / 2147483648;
}
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const between = (lo, hi) => lo + Math.floor(rnd() * (hi - lo + 1));

const DAYS = ["2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23", "2026-10-24", "2026-10-25"];
const APPS = [
  { app: "douyin", category: "短视频", base: [38, 72] },
  { app: "kuaishou", category: "短视频", base: [18, 44] },
  { app: "bilibili", category: "长视频", base: [22, 48] },
  { app: "xiaohongshu", category: "社交", base: [8, 24] },
  { app: "game-xy", category: "游戏", base: [12, 36] }
];

// 指定的报警安排：日期 → [{app, level, category}]
const ALARM_PLAN = {
  "2026-10-19": [{ app: "douyin", level: "L1", category: "超时" }],
  "2026-10-20": [
    { app: "douyin", level: "L3", category: "色情低俗" },
    { app: "kuaishou", level: "L2", category: "睡眠时段" }
  ],
  "2026-10-21": [
    { app: "game-xy", level: "L1", category: "超时" },
    { app: "douyin", level: "L3", category: "诱导消费" }
  ],
  "2026-10-22": [{ app: "kuaishou", level: "L3", category: "赌博引流" }],
  "2026-10-23": [
    { app: "douyin", level: "L3", category: "色情低俗" },
    { app: "bilibili", level: "L2", category: "睡眠时段" }
  ],
  "2026-10-24": [
    { app: "game-xy", level: "L3", category: "危险行为" },
    { app: "douyin", level: "L1", category: "超时" }
  ],
  "2026-10-25": [
    { app: "douyin", level: "L3", category: "色情低俗" },
    { app: "kuaishou", level: "L3", category: "赌博引流" }
  ]
};

// 睡眠时段（22:30—07:00）使用：日期 → [app, minutes]
const SLEEP_SESSIONS = [
  ["2026-10-20", "kuaishou", 32],
  ["2026-10-21", "douyin", 41],
  ["2026-10-23", "bilibili", 28],
  ["2026-10-24", "game-xy", 35]
];

const rows = [];
for (const date of DAYS) {
  const weekend = date === "2026-10-24" || date === "2026-10-25";
  for (const { app, category, base } of APPS) {
    // 学习类应用不参与
    if (app === "game-xy" && !weekend && rnd() < 0.5) continue;
    const minutes = between(base[0], base[1]);
    rows.push({ date, app, category, minutes, alarm_level: "", alarm_category: "", sleep_window: 0 });
  }

  // 当日固定的一条“学习”使用，用来让类别分布更真实
  rows.push({ date, app: "bilibili", category: "学习", minutes: between(10, 25), alarm_level: "", alarm_category: "", sleep_window: 0 });

  for (const alarm of ALARM_PLAN[date] ?? []) {
    rows.push({
      date,
      app: alarm.app,
      category: APPS.find((a) => a.app === alarm.app).category,
      minutes: between(5, 20),
      alarm_level: alarm.level,
      alarm_category: alarm.category,
      sleep_window: 0
    });
  }

  for (const [sDate, app, minutes] of SLEEP_SESSIONS) {
    if (sDate !== date) continue;
    rows.push({
      date,
      app,
      category: APPS.find((a) => a.app === app).category,
      minutes,
      alarm_level: "",
      alarm_category: "",
      sleep_window: 1
    });
  }
}

// 按日期排序，保持文件可读
rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

const header = "date,app,category,minutes,alarm_level,alarm_category,sleep_window";
const csv = [header, ...rows.map((r) => Object.values(r).join(","))].join("\n") + "\n";

fs.mkdirSync(DATA_DIR, { recursive: true });
const file = path.join(DATA_DIR, "events-2026-w43.csv");
fs.writeFileSync(file, csv, "utf8");

const totalMinutes = rows.reduce((s, r) => s + r.minutes, 0);
const alarms = rows.filter((r) => r.alarm_level);
const l3 = rows.filter((r) => r.alarm_level === "L3");
console.log(`写入 ${path.relative(process.cwd(), file)}：${rows.length} 行`);
console.log(`总时长 ${totalMinutes} 分钟；报警 ${alarms.length} 条（L3 ${l3.length} 条）`);
console.log(`睡眠时段 ${rows.filter((r) => r.sleep_window).reduce((s, r) => s + r.minutes, 0)} 分钟`);