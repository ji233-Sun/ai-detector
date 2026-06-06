import { NextResponse } from "next/server";
import { getRecentChecks, getAvailability } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 仅保留 24 小时数据，可用性也按 24 小时窗口统计
const AVAILABILITY_SEC = 24 * 3600;

export async function GET() {
  try {
    const [recent, availability] = await Promise.all([
      getRecentChecks(60),
      getAvailability(AVAILABILITY_SEC),
    ]);
    const latest = recent.length ? recent[recent.length - 1] : null;
    return NextResponse.json({ latest, recent, availability });
  } catch (e) {
    // 数据库未配置或暂不可用时返回空态，前端优雅降级
    return NextResponse.json({
      latest: null,
      recent: [],
      availability: { total: 0, success: 0 },
      error: e instanceof Error ? e.message : String(e),
    });
  }
}
