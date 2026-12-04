"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "@/features/theme";

export type TrendPoint = { label: string; value: number | null };

type TrendLineChartProps = {
  points: readonly TrendPoint[];
  /** 툴팁 값 표시: "76.8 kW" */
  format: (value: number) => string;
  /** 세로축 고정 범위. 없으면 값에 맞춘다. */
  range?: [number, number];
  /** 세로축 눈금 소수 자리(고정 범위일 때 "1" 대신 "1.00") */
  axisDigits?: number;
  /** 선(기본) 또는 막대(기간 구간 값) */
  kind?: "line" | "bar";
};

function tokenColors() {
  const css = getComputedStyle(document.documentElement);
  const get = (name: string) => css.getPropertyValue(name).trim();
  return {
    bar: get("--bar"),
    sf: get("--sf"),
    sf2: get("--sf2"),
    ln: get("--ln"),
    tx: get("--tx"),
    mu: get("--mu"),
  };
}

function chartOption(
  { points, format, range, axisDigits, kind = "line" }: TrendLineChartProps,
  c: ReturnType<typeof tokenColors>,
) {
  return {
    animation: false,
    aria: { enabled: false },
    textStyle: { fontFamily: "inherit" },
    grid: { left: 4, right: 10, top: 10, bottom: 4, containLabel: true },
    xAxis: {
      type: "category",
      boundaryGap: kind === "bar",
      data: points.map((p) => p.label),
      axisLine: { lineStyle: { color: c.ln } },
      axisTick: { show: false },
      axisLabel: {
        color: c.mu,
        fontSize: 10,
        interval: (i: number) => i === 0 || i === points.length - 1,
        hideOverlap: true,
      },
    },
    yAxis: {
      type: "value",
      // 막대는 0부터 그린다.
      scale: !range && kind !== "bar",
      min: range?.[0],
      max: range?.[1],
      splitNumber: 2,
      axisLabel: {
        color: c.mu,
        fontSize: 10,
        formatter:
          axisDigits === undefined
            ? undefined
            : (v: number) => v.toFixed(axisDigits),
      },
      splitLine: { lineStyle: { color: c.ln, opacity: 0.5 } },
    },
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "line", lineStyle: { color: c.mu, width: 1 } },
      backgroundColor: c.sf2,
      borderColor: c.ln,
      textStyle: { color: c.tx, fontSize: 12 },
      formatter: (params: { dataIndex: number }[]) => {
        const p = points[params[0].dataIndex];
        return `${p.label} · ${p.value === null ? "값 없음" : format(p.value)}`;
      },
    },
    series: [
      kind === "bar"
        ? {
            type: "bar",
            barWidth: "62%",
            data: points.map((p) => p.value ?? "-"),
            itemStyle: { color: c.bar, borderRadius: [3, 3, 0, 0] },
          }
        : {
            type: "line",
            data: points.map((p) => p.value ?? "-"),
            lineStyle: { color: c.bar, width: 2 },
            itemStyle: { color: c.bar, borderColor: c.sf, borderWidth: 2 },
            symbol: "circle",
            symbolSize: 8,
            showSymbol: false,
            emphasis: { scale: false },
            connectNulls: false,
          },
    ],
  };
}

/** 작은 추이 선 그래프(ECharts). 요약과 표는 감싸는 쪽이 제공한다. */
export default function TrendLineChart(props: TrendLineChartProps) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<import("echarts/core").EChartsType | null>(null);
  const theme = useTheme((s) => s.theme);
  // 비동기로 차트를 만든 시점의 최신 값을 쓰도록 렌더 뒤에 기록한다.
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    let disposed = false;
    let observer: ResizeObserver | undefined;
    (async () => {
      const echarts = await import("echarts/core");
      const [
        { BarChart, LineChart },
        { GridComponent, TooltipComponent },
        { SVGRenderer },
      ] = await Promise.all([
        import("echarts/charts"),
        import("echarts/components"),
        import("echarts/renderers"),
      ]);
      echarts.use([
        BarChart,
        LineChart,
        GridComponent,
        TooltipComponent,
        SVGRenderer,
      ]);
      if (disposed || !ref.current) return;
      const chart = echarts.init(ref.current, undefined, { renderer: "svg" });
      chartRef.current = chart;
      chart.setOption(chartOption(latest.current, tokenColors()));
      observer = new ResizeObserver(() => chart.resize());
      observer.observe(ref.current);
    })();
    return () => {
      disposed = true;
      observer?.disconnect();
      chartRef.current?.dispose();
      chartRef.current = null;
    };
  }, []);

  const { points, format, range, axisDigits, kind } = props;
  useEffect(() => {
    chartRef.current?.setOption(
      chartOption({ points, format, range, axisDigits, kind }, tokenColors()),
      { notMerge: true },
    );
  }, [points, format, range, axisDigits, kind, theme]);

  return <div ref={ref} aria-hidden="true" className="h-[120px]" />;
}
