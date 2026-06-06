"use client";

// 对话延迟折线图：基于 ECharts，支持切换近 1/8/16/24 小时

import * as React from "react";
import * as echarts from "echarts";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface HistoryPoint {
  t: number;
  chatMs: number | null;
  pingMs: number | null;
  total: number;
  ok: number;
}

const RANGES = [
  { key: "1h", label: "近 1 小时", sec: 3600 },
  { key: "8h", label: "近 8 小时", sec: 8 * 3600 },
  { key: "16h", label: "近 16 小时", sec: 16 * 3600 },
  { key: "24h", label: "近 24 小时", sec: 24 * 3600 },
] as const;

type RangeKey = (typeof RANGES)[number]["key"];

const RANGE_SEC: Record<RangeKey, number> = {
  "1h": 3600,
  "8h": 8 * 3600,
  "16h": 16 * 3600,
  "24h": 24 * 3600,
};

/** 监听容器尺寸变化，自适应重绘 */
function useResize(chart: React.RefObject<echarts.ECharts | null>, el: React.RefObject<HTMLDivElement | null>) {
  React.useEffect(() => {
    if (!el.current) return;
    const ro = new ResizeObserver(() => chart.current?.resize());
    ro.observe(el.current);
    return () => ro.disconnect();
  }, [chart, el]);
}

export function LatencyChart({ refreshKey }: { refreshKey: number }) {
  const elRef = React.useRef<HTMLDivElement | null>(null);
  const chartRef = React.useRef<echarts.ECharts | null>(null);
  const [range, setRange] = React.useState<RangeKey>("1h");
  const [points, setPoints] = React.useState<HistoryPoint[]>([]);
  const [loading, setLoading] = React.useState(true);

  // 初始化 ECharts 实例（暗色主题）
  React.useEffect(() => {
    if (!elRef.current) return;
    const chart = echarts.init(elRef.current, null, { renderer: "canvas" });
    chartRef.current = chart;
    return () => {
      chart.dispose();
      chartRef.current = null;
    };
  }, []);

  useResize(chartRef, elRef);

  // 拉取数据：range 切换或外部刷新时
  React.useEffect(() => {
    let alive = true;
    setLoading(true);
    fetch(`/api/history?range=${range}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (alive) setPoints(Array.isArray(d.points) ? d.points : []);
      })
      .catch(() => alive && setPoints([]))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [range, refreshKey]);

  // 渲染图表
  React.useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const chatData = points.map((p) => [p.t, p.chatMs] as [number, number | null]);
    const pingData = points.map((p) => [p.t, p.pingMs] as [number, number | null]);
    // 绑定时间窗口边界，稀疏数据时也保持正确的时间跨度
    const now = Date.now();
    const xMin = now - RANGE_SEC[range] * 1000;

    chart.setOption({
      backgroundColor: "transparent",
      grid: { top: 28, right: 16, bottom: 28, left: 48 },
      tooltip: {
        trigger: "axis",
        backgroundColor: "rgba(20,20,22,0.92)",
        borderColor: "rgba(255,255,255,0.1)",
        textStyle: { color: "#e5e7eb", fontSize: 12 },
        axisPointer: { type: "line", lineStyle: { color: "rgba(255,255,255,0.2)" } },
        valueFormatter: (v: unknown) => (v == null ? "—" : `${v} ms`),
      },
      legend: {
        data: ["对话延迟", "端点延迟"],
        top: 0,
        right: 8,
        icon: "roundRect",
        itemWidth: 10,
        itemHeight: 10,
        textStyle: { color: "#9ca3af", fontSize: 11 },
      },
      xAxis: {
        type: "time",
        min: xMin,
        max: now,
        axisLine: { lineStyle: { color: "rgba(255,255,255,0.12)" } },
        axisLabel: { color: "#6b7280", fontSize: 11, hideOverlap: true },
        splitLine: { show: false },
      },
      yAxis: {
        type: "value",
        name: "ms",
        nameTextStyle: { color: "#6b7280", fontSize: 11 },
        axisLabel: { color: "#6b7280", fontSize: 11 },
        splitLine: { lineStyle: { color: "rgba(255,255,255,0.06)" } },
      },
      series: [
        {
          name: "对话延迟",
          type: "line",
          smooth: true,
          showSymbol: false,
          connectNulls: true,
          data: chatData,
          lineStyle: { width: 2, color: "#22c55e" },
          itemStyle: { color: "#22c55e" },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: "rgba(34,197,94,0.25)" },
              { offset: 1, color: "rgba(34,197,94,0.01)" },
            ]),
          },
        },
        {
          name: "端点延迟",
          type: "line",
          smooth: true,
          showSymbol: false,
          connectNulls: true,
          data: pingData,
          lineStyle: { width: 1.5, color: "#3b82f6", type: "dashed" },
          itemStyle: { color: "#3b82f6" },
        },
      ],
    });
  }, [points, range]);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium tracking-wider text-zinc-500 uppercase">
          延迟趋势
        </span>
        <Tabs value={range} onValueChange={(v) => setRange(v as RangeKey)}>
          <TabsList className="h-7 bg-white/5">
            {RANGES.map((r) => (
              <TabsTrigger
                key={r.key}
                value={r.key}
                className="px-2.5 text-xs text-zinc-500 hover:text-zinc-300 data-active:bg-white/10 data-active:text-zinc-50"
              >
                {r.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>
      <div className="relative">
        <div ref={elRef} className="h-64 w-full" />
        {loading && points.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-zinc-600">
            加载中…
          </div>
        )}
        {!loading && points.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-zinc-600">
            暂无数据，等待首次检测…
          </div>
        )}
      </div>
    </div>
  );
}
