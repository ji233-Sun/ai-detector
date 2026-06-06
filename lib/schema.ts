// Drizzle schema：检测记录表，每行一次 ping-pong 检测结果

import { pgTable, serial, boolean, integer, text, timestamp, index } from "drizzle-orm/pg-core";

export const checks = pgTable(
  "checks",
  {
    id: serial("id").primaryKey(),
    /** 检测时刻 */
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    /** 对话是否成功 */
    ok: boolean("ok").notNull(),
    /** 端点延迟（毫秒），不可达为 null */
    pingMs: integer("ping_ms"),
    /** 对话延迟（毫秒） */
    chatMs: integer("chat_ms"),
    /** 失败错误摘要 */
    error: text("error"),
  },
  (t) => [index("checks_created_at_idx").on(t.createdAt)],
);

export type CheckRow = typeof checks.$inferSelect;
