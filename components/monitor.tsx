"use client";

// AI 站点监控面板：按周期轮询检测，展示端点/对话延迟、可用性与历史条带

import * as React from "react";
import { Zap, Radio, Clock } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { LatencyChart } from "@/components/latency-chart";

interface PublicConfig {
  apiType: string;
  baseUrl: string;
  model: string;
  intervalMs: number;
  slowThresholdMs: number;
  providerName: string;
}

interface RecentCheck {
  t: number;
  ok: boolean;
  pingMs: number | null;
  chatMs: number | null;
  error: string | null;
}

interface Stats {
  latest: RecentCheck | null;
  recent: RecentCheck[];
  availability: { total: number; success: number };
}

const HISTORY_SLOTS = 60;

/** 数值格式化：null → 占位符 */
function fmtMs(v: number | null | undefined): string {
  return v == null ? "—" : `${v}`;
}

function fmtTime(t: number): string {
  return new Date(t).toLocaleTimeString("zh-CN", { hour12: false });
}

/** 从最近样本里挑非空延迟，计算 min/avg/max */
function summarize(values: (number | null)[]): { min: number; avg: number; max: number } | null {
  const xs = values.filter((v): v is number => v != null);
  if (xs.length === 0) return null;
  const sum = xs.reduce((a, b) => a + b, 0);
  return {
    min: Math.min(...xs),
    avg: Math.round(sum / xs.length),
    max: Math.max(...xs),
  };
}

/** 单个历史格子的颜色：无数据 / 失败 / 慢 / 正常 */
function barClass(c: RecentCheck | null, slowMs: number): string {
  if (!c) return "bg-white/8";
  if (!c.ok) return "bg-red-500";
  if (c.chatMs != null && c.chatMs > slowMs) return "bg-amber-500";
  return "bg-emerald-500";
}

export function Monitor({ config }: { config: PublicConfig }) {
  const [stats, setStats] = React.useState<Stats | null>(null);
  const [checking, setChecking] = React.useState(false);
  const [countdown, setCountdown] = React.useState(Math.round(config.intervalMs / 1000));
  const [refreshKey, setRefreshKey] = React.useState(0);

  const intervalSec = Math.round(config.intervalMs / 1000);

  // 执行一次检测 + 刷新统计
  const tick = React.useCallback(async () => {
    setChecking(true);
    try {
      await fetch("/api/check", { method: "POST", cache: "no-store" });
    } catch {
      /* 网络错误也照常刷新，后端已记录失败 */
    }
    try {
      const res = await fetch("/api/stats", { cache: "no-store" });
      const data = (await res.json()) as Stats;
      setStats(data);
    } catch {
      /* 保留旧数据 */
    }
    setChecking(false);
    setCountdown(intervalSec);
    setRefreshKey((k) => k + 1);
  }, [intervalSec]);

  // 周期轮询
  React.useEffect(() => {
    void tick();
    const id = setInterval(() => void tick(), config.intervalMs);
    return () => clearInterval(id);
  }, [tick, config.intervalMs]);

  // 倒计时
  React.useEffect(() => {
    const id = setInterval(() => setCountdown((c) => (c > 0 ? c - 1 : 0)), 1000);
    return () => clearInterval(id);
  }, []);

  const latest = stats?.latest ?? null;
  const recent = stats?.recent ?? [];
  const availability = stats?.availability ?? { total: 0, success: 0 };

  // 历史条带：右对齐到 NOW，左侧不足补空
  const slots: (RecentCheck | null)[] = React.useMemo(() => {
    const tail = recent.slice(-HISTORY_SLOTS);
    const pad = Array<RecentCheck | null>(Math.max(0, HISTORY_SLOTS - tail.length)).fill(null);
    return [...pad, ...tail];
  }, [recent]);

  const chatSummary = summarize(recent.map((r) => r.chatMs));
  const pingSummary = summarize(recent.map((r) => r.pingMs));

  const availPct =
    availability.total > 0 ? (availability.success / availability.total) * 100 : null;
  const availColor =
    availPct == null
      ? "text-zinc-500"
      : availPct >= 95
        ? "text-emerald-400"
        : availPct >= 80
          ? "text-amber-400"
          : "text-red-400";

  const status: { label: string; cls: string } = !latest
    ? { label: "等待", cls: "text-zinc-400 bg-white/5 ring-white/10" }
    : latest.ok
      ? { label: "正常", cls: "text-emerald-400 bg-emerald-500/10 ring-emerald-500/20" }
      : { label: "异常", cls: "text-red-400 bg-red-500/10 ring-red-500/20" };

  return (
    <TooltipProvider delayDuration={100}>
      <div className="w-full max-w-2xl rounded-3xl bg-[#0a0a0b] p-6 text-zinc-100 ring-1 ring-white/10 shadow-2xl sm:p-8">
        {/* 头部 */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-white/5 ring-1 ring-white/10">
              <span className="font-mono text-lg font-semibold text-zinc-200">
                {config.providerName.slice(0, 2).toUpperCase()}
              </span>
            </div>
            <div className="flex flex-col gap-1">
              <h1 className="text-2xl font-bold tracking-tight">AI 站点检测</h1>
              <div className="flex items-center gap-2">
                <span className="rounded-md bg-white/8 px-2 py-0.5 text-xs font-medium text-zinc-300">
                  {config.providerName}
                </span>
                <span className="font-mono text-sm text-zinc-500">{config.model}</span>
              </div>
            </div>
          </div>
          <span className={`rounded-lg px-3 py-1 text-sm font-medium ring-1 ${status.cls}`}>
            {status.label}
          </span>
        </div>

        {/* 延迟指标卡 */}
        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <MetricCard
            icon={<Zap className="size-4" />}
            label="对话延迟"
            value={fmtMs(latest?.chatMs)}
            summary={chatSummary}
            unit="对话往返"
          />
          <MetricCard
            icon={<Radio className="size-4" />}
            label="端点 PING"
            value={fmtMs(latest?.pingMs)}
            summary={pingSummary}
            unit="端点探测"
          />
        </div>

        {/* 可用性 */}
        <div className="mt-4 rounded-2xl bg-white/[0.03] px-5 py-4 ring-1 ring-white/5">
          <div className="flex items-center justify-between">
            <div className="flex flex-col gap-0.5">
              <span className="text-sm text-zinc-400">可用性（24 小时）</span>
              <span className="text-xs text-zinc-500">
                {availability.success}/{availability.total} 成功
              </span>
            </div>
            <span className={`text-2xl font-bold ${availColor}`}>
              {availPct == null ? "—" : `${availPct.toFixed(2)}%`}
            </span>
          </div>
        </div>

        {/* 历史条带 */}
        <div className="mt-6">
          <div className="flex items-center justify-between text-xs tracking-wider text-zinc-500 uppercase">
            <span>History ({HISTORY_SLOTS}pts)</span>
            <span className="flex items-center gap-1.5">
              <Clock className="size-3.5" />
              {checking ? "检测中…" : `下次更新 ${countdown}s`}
            </span>
          </div>
          <div className="mt-3 flex h-12 items-stretch gap-[3px]">
            {slots.map((c, i) => (
              <Tooltip key={i}>
                <TooltipTrigger asChild>
                  <div
                    className={`flex-1 rounded-sm transition-colors ${barClass(c, config.slowThresholdMs)}`}
                  />
                </TooltipTrigger>
                {c && (
                  <TooltipContent>
                    <div className="flex flex-col gap-0.5">
                      <span className="font-medium">{fmtTime(c.t)}</span>
                      <span>对话延迟：{fmtMs(c.chatMs)} ms</span>
                      <span>端点延迟：{fmtMs(c.pingMs)} ms</span>
                      <span>状态：{c.ok ? "正常" : "异常"}</span>
                    </div>
                  </TooltipContent>
                )}
              </Tooltip>
            ))}
          </div>
          <div className="mt-2 flex justify-between text-xs tracking-wider text-zinc-600 uppercase">
            <span>Past</span>
            <span>Now</span>
          </div>
        </div>

        {/* 延迟折线图 */}
        <div className="mt-6 border-t border-white/5 pt-6">
          <LatencyChart refreshKey={refreshKey} />
        </div>
      </div>
    </TooltipProvider>
  );
}

/** 延迟指标卡：悬浮显示该时段 min/avg/max */
function MetricCard({
  icon,
  label,
  value,
  unit,
  summary,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  unit: string;
  summary: { min: number; avg: number; max: number } | null;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className="cursor-default rounded-2xl bg-white/[0.03] px-5 py-4 ring-1 ring-white/5 transition-colors hover:bg-white/[0.05]">
          <div className="flex items-center gap-1.5 text-zinc-400">
            {icon}
            <span className="text-sm">{label}</span>
          </div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="font-mono text-3xl font-bold text-zinc-50">{value}</span>
            <span className="text-sm text-zinc-500">ms</span>
          </div>
        </div>
      </TooltipTrigger>
      <TooltipContent>
        {summary ? (
          <div className="flex flex-col gap-0.5">
            <span className="font-medium">{unit}（近 24h）</span>
            <span>最小：{summary.min} ms</span>
            <span>平均：{summary.avg} ms</span>
            <span>最大：{summary.max} ms</span>
          </div>
        ) : (
          <span>暂无数据</span>
        )}
      </TooltipContent>
    </Tooltip>
  );
}
