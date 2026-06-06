import { NextResponse } from "next/server";
import { runCheck } from "@/lib/checker";
import { initDb, insertCheck } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 手动触发一次检测（后台常驻之外的按需检测）
export async function POST() {
  try {
    await initDb();
    const result = await runCheck();
    await insertCheck(result);
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 500 },
    );
  }
}
