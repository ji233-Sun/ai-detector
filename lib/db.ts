// 数据层：基于 Drizzle ORM + Neon serverless，封装检测记录的读写与清理

import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { sql, desc, gte, count } from "drizzle-orm";
import { checks } from "./schema";
import { getConfig } from "./config";
import type { CheckResult } from "./checker";

/** 数据保留窗口：仅保留近 24 小时，更早的数据自动清理 */
const RETENTION_HOURS = 24;

// 单例：避免每次请求重建连接
let _db: ReturnType<typeof drizzle> | null = null;

function getDb() {
  if (_db) return _db;
  const url = getConfig().databaseUrl;
  if (!url) throw new Error("DATABASE_URL 未配置");
  _db = drizzle(neon(url), { schema: { checks } });
  return _db;
}

/** 历史折线图的单个数据点（按时间桶聚合） */
export interface HistoryPoint {
  /** 桶起始时刻（毫秒时间戳） */
  t: number;
  /** 桶内对话延迟均值（毫秒），无成功样本为 null */
  chatMs: number | null;
  /** 桶内端点延迟均值（毫秒） */
  pingMs: number | null;
  /** 桶内样本数 */
  total: number;
  /** 桶内成功数 */
  ok: number;
}

/** 最近检测记录（前端历史条使用） */
export interface RecentCheck {
  t: number;
  ok: boolean;
  pingMs: number | null;
  chatMs: number | null;
  error: string | null;
}

let _initialized = false;

/** 建表（幂等）。首次调用后缓存，避免重复执行 DDL */
export async function initDb(): Promise<void> {
  if (_initialized) return;
  const db = getDb();
  await db.execute(sql`
    CREATE TABLE IF NOT EXISTS checks (
      id serial PRIMARY KEY,
      created_at timestamptz NOT NULL DEFAULT now(),
      ok boolean NOT NULL,
      ping_ms integer,
      chat_ms integer,
      error text
    )
  `);
  await db.execute(sql`CREATE INDEX IF NOT EXISTS checks_created_at_idx ON checks (created_at)`);
  _initialized = true;
}

/** 删除超过保留窗口的数据 */
export async function cleanupOld(): Promise<void> {
  const db = getDb();
  await db.execute(
    sql`DELETE FROM checks WHERE created_at < now() - ${`${RETENTION_HOURS} hours`}::interval`,
  );
}

/** 写入一次检测结果，并顺带清理过期数据 */
export async function insertCheck(result: CheckResult): Promise<void> {
  const db = getDb();
  await db.insert(checks).values({
    ok: result.ok,
    pingMs: result.pingMs,
    chatMs: result.chatMs,
    error: result.error,
  });
  await cleanupOld();
}

/** 取最近 N 条记录，按时间升序返回（用于历史条带） */
export async function getRecentChecks(limit: number): Promise<RecentCheck[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(checks)
    .orderBy(desc(checks.createdAt))
    .limit(limit);
  return rows
    .map((r) => ({
      t: r.createdAt.getTime(),
      ok: r.ok,
      pingMs: r.pingMs,
      chatMs: r.chatMs,
      error: r.error,
    }))
    .reverse();
}

/** 最近一次检测的时刻（毫秒），无记录返回 null。用于调度器去重 */
export async function getLastCheckTime(): Promise<number | null> {
  const db = getDb();
  const rows = await db
    .select({ createdAt: checks.createdAt })
    .from(checks)
    .orderBy(desc(checks.createdAt))
    .limit(1);
  return rows[0] ? rows[0].createdAt.getTime() : null;
}

/** 统计指定时间窗口内的成功率 */
export async function getAvailability(sinceSec: number): Promise<{ total: number; success: number }> {
  const db = getDb();
  const since = new Date(Date.now() - sinceSec * 1000);
  const rows = await db
    .select({
      total: count(),
      success: sql<number>`count(*) filter (where ${checks.ok})`,
    })
    .from(checks)
    .where(gte(checks.createdAt, since));
  const row = rows[0];
  return { total: Number(row?.total ?? 0), success: Number(row?.success ?? 0) };
}

/**
 * 按时间桶聚合历史延迟数据，用于折线图。
 * @param sinceSec 回看时间窗口（秒）
 * @param bucketSec 分桶粒度（秒）
 */
export async function getHistory(sinceSec: number, bucketSec: number): Promise<HistoryPoint[]> {
  const db = getDb();
  const since = new Date(Date.now() - sinceSec * 1000);
  // floor(epoch / bucket) * bucket 实现按桶分组，跨 PG 版本兼容
  const rows = await db.execute(sql`
    SELECT
      floor(extract(epoch from created_at) / ${bucketSec}) * ${bucketSec} AS bucket,
      avg(chat_ms) filter (where ok) AS chat_ms,
      avg(ping_ms) AS ping_ms,
      count(*) AS total,
      count(*) filter (where ok) AS ok
    FROM checks
    WHERE created_at >= ${since}
    GROUP BY bucket
    ORDER BY bucket ASC
  `);
  const list = (rows as unknown as { rows?: Record<string, unknown>[] }).rows ?? (rows as unknown as Record<string, unknown>[]);
  return list.map((r) => ({
    t: Number(r.bucket) * 1000,
    chatMs: r.chat_ms == null ? null : Math.round(Number(r.chat_ms)),
    pingMs: r.ping_ms == null ? null : Math.round(Number(r.ping_ms)),
    total: Number(r.total),
    ok: Number(r.ok),
  }));
}
