// 接口层：零依赖 HTTP 服务，提供页面与 JSON 接口
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createPolicy, addSession, runEvaluation, getState, resetAll, ServiceError,
} from "./app/service.mjs";
import {
  submitTask, listTasks, getTask, cancelTask, reviewTask, loadTasks, resetTasks,
} from "./app/ai-service.mjs";
import { defaultPolicyForAge, AGE_TIERS } from "./domain/policy.mjs";

loadTasks();

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(here, "..", "public");
const PORT = Number(process.env.PORT ?? 4173);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
};

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > 1_000_000) {
        reject(new ServiceError("BODY_TOO_LARGE", "请求体过大", 413));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => {
      const text = Buffer.concat(chunks).toString("utf8");
      if (!text) return resolve({});
      try {
        resolve(JSON.parse(text));
      } catch {
        reject(new ServiceError("BAD_JSON", "请求体不是合法 JSON"));
      }
    });
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const { pathname } = url;

  try {
    // ---- 接口 ----
    if (pathname === "/api/meta" && req.method === "GET") {
      return sendJson(res, 200, {
        tiers: Object.entries(AGE_TIERS).map(([code, t]) => ({ code, ...t })),
        defaults: [3, 6, 10, 13, 16].map((age) => ({ age, policy: defaultPolicyForAge(age) })),
      });
    }

    if (pathname === "/api/state" && req.method === "GET") {
      return sendJson(res, 200, getState());
    }

    if (pathname === "/api/policy" && req.method === "POST") {
      const body = await readBody(req);
      const policy = createPolicy(body);
      return sendJson(res, 201, { policy });
    }

    if (pathname === "/api/sessions" && req.method === "POST") {
      const body = await readBody(req);
      const session = addSession(body);
      return sendJson(res, 201, { session });
    }

    if (pathname === "/api/evaluate" && req.method === "POST") {
      const result = runEvaluation(new Date());
      return sendJson(res, 200, result);
    }

    if (pathname === "/api/reset" && req.method === "POST") {
      resetAll();
      resetTasks();
      return sendJson(res, 200, { ok: true });
    }

    // ---- AI 内容判定任务 ----
    if (pathname === "/api/ai/tasks" && req.method === "GET") {
      return sendJson(res, 200, { tasks: listTasks() });
    }

    if (pathname === "/api/ai/tasks" && req.method === "POST") {
      const body = await readBody(req);
      try {
        const task = submitTask(body);
        return sendJson(res, 202, { task });
      } catch (err) {
        if (err.code === "INPUT_INVALID") return sendJson(res, 400, { error: err.code, message: err.message });
        if (err.code === "DUPLICATE_TASK") {
          return sendJson(res, 409, { error: err.code, message: err.message, taskId: err.taskId });
        }
        throw err;
      }
    }

    const taskMatch = /^\/api\/ai\/tasks\/([^/]+)(\/cancel|\/review)?$/.exec(pathname);
    if (taskMatch) {
      const id = decodeURIComponent(taskMatch[1]);
      const sub = taskMatch[2];
      if (!sub && req.method === "GET") {
        const t = getTask(id);
        return t ? sendJson(res, 200, { task: t })
                 : sendJson(res, 404, { error: "NOT_FOUND", message: "任务不存在" });
      }
      if (sub === "/cancel" && req.method === "POST") {
        try {
          return sendJson(res, 200, { task: cancelTask(id) });
        } catch (err) {
          return sendJson(res, err.status ?? 409, { error: err.code, message: err.message });
        }
      }
      if (sub === "/review" && req.method === "POST") {
        if(!process.env.REVIEW_TOKEN||req.headers["x-review-token"]!==process.env.REVIEW_TOKEN)
          return sendJson(res,403,{error:"FORBIDDEN",message:"仅限家长复核"});
        const body = await readBody(req);
        try {
          return sendJson(res, 200, { task: reviewTask(id, body.decision) });
        } catch (err) {
          return sendJson(res, err.status ?? 409, { error: err.code, message: err.message });
        }
      }
    }

    if (pathname.startsWith("/api/")) {
      return sendJson(res, 404, { error: "NOT_FOUND", message: `没有这个接口：${pathname}` });
    }

    // ---- 静态页面 ----
    const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    const file = path.join(PUBLIC_DIR, rel);
    if (!file.startsWith(PUBLIC_DIR)) {
      return sendJson(res, 403, { error: "FORBIDDEN" });
    }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404, { "Content-Type": "text/html; charset=utf-8" });
      return res.end("<h1>404</h1><p>页面不存在。<a href='/'>回到首页</a></p>");
    }
    res.writeHead(200, { "Content-Type": MIME[path.extname(file)] ?? "application/octet-stream" });
    return fs.createReadStream(file).pipe(res);
  } catch (err) {
    if (err instanceof ServiceError) {
      return sendJson(res, err.status, { error: err.code, message: err.message });
    }
    console.error("[500]", "INTERNAL");
    return sendJson(res, 500, { error: "INTERNAL", message: "服务内部错误，请查看日志" });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`青盾基础功能已启动：http://127.0.0.1:${PORT}`);
});