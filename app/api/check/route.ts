import { NextResponse } from "next/server";
import { runOnce } from "@/lib/scheduler";
import { getConfig } from "@/lib/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 周期性自动检测由 instrumentation 启动的后端调度器负责，前端页面绝不调用此接口。
// 此接口仅供「携带密钥的外部 cron」按需触发，并以密钥校验阻止任何客户端（浏览器）调用。
//   触发方式：POST /api/check  且  Authorization: Bearer <CHECK_SECRET>
//   （或 ?secret=<CHECK_SECRET>）
export async function POST(req: Request) {
  const { checkSecret } = getConfig();

  // 未配置密钥 → 外部触发完全禁用（仅保留后端自动调度）
  if (!checkSecret) {
    return NextResponse.json({ error: "外部触发已禁用" }, { status: 403 });
  }

  const auth = req.headers.get("authorization") ?? "";
  const bearer = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const querySecret = new URL(req.url).searchParams.get("secret") ?? "";

  if (bearer !== checkSecret && querySecret !== checkSecret) {
    return NextResponse.json({ error: "未授权" }, { status: 401 });
  }

  const triggered = await runOnce();
  return NextResponse.json({ triggered });
}
