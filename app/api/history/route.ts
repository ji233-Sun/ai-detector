import { NextResponse } from "next/server";
import { getHistory } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// 各时间范围对应的窗口与分桶粒度，保持每个范围约 60 个数据点
const RANGES: Record<string, { sinceSec: number; bucketSec: number }> = {
  "1h": { sinceSec: 3600, bucketSec: 60 },
  "8h": { sinceSec: 8 * 3600, bucketSec: 8 * 60 },
  "16h": { sinceSec: 16 * 3600, bucketSec: 16 * 60 },
  "24h": { sinceSec: 24 * 3600, bucketSec: 24 * 60 },
};

export async function GET(req: Request) {
  const range = new URL(req.url).searchParams.get("range") ?? "1h";
  const cfg = RANGES[range] ?? RANGES["1h"];
  try {
    const points = await getHistory(cfg.sinceSec, cfg.bucketSec);
    return NextResponse.json({ range, points });
  } catch (e) {
    return NextResponse.json({
      range,
      points: [],
      error: e instanceof Error ? e.message : String(e),
    });
  }
}
