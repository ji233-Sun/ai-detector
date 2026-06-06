// 后端周期检测调度器：进程级单例，与页面访问量完全解耦。
// 无论多少访客、是否有人访问，每个周期只检测一次。

import { getConfig } from "./config";
import { runCheck } from "./checker";
import { initDb, insertCheck, getLastCheckTime } from "./db";

let started = false;
let timer: ReturnType<typeof setInterval> | null = null;
// 进程内互斥：防止上一次检测未完成时（或手动触发与周期触发撞车）重复执行
let inFlight = false;

/** 启动周期检测（幂等，多次调用只生效一次） */
export function startScheduler(): void {
  if (started) return;
  started = true;
  const { intervalMs } = getConfig();
  // 启动即尝试一次（若距上次检测已超过半个周期）
  void runIfDue();
  timer = setInterval(() => void runIfDue(), intervalMs);
  // 不阻塞进程退出
  timer.unref?.();
  console.log(`[scheduler] 已启动，检测周期 ${Math.round(intervalMs / 1000)}s`);
}

/**
 * 到期才检测：避免进程重启或多实例部署时在同一周期内重复检测。
 * 正常周期 tick 时距上次已满一个周期，必然执行。
 */
async function runIfDue(): Promise<void> {
  const { intervalMs } = getConfig();
  try {
    const last = await getLastCheckTime();
    if (last != null && Date.now() - last < intervalMs * 0.5) return;
  } catch {
    // 读取失败不阻塞检测，继续尝试
  }
  await runOnce();
}

/** 立即执行一次检测并落库（供调度器与手动/外部 cron 共用，进程内互斥防并发） */
export async function runOnce(): Promise<boolean> {
  if (inFlight) return false;
  inFlight = true;
  try {
    await initDb();
    const result = await runCheck();
    await insertCheck(result);
    return true;
  } catch (e) {
    console.error("[scheduler] 检测失败:", e);
    return false;
  } finally {
    inFlight = false;
  }
}
