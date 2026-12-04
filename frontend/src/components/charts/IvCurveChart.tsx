"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "@/features/theme";

export type IvCurve = {
  name: string;
  points: readonly { v: number; i: number }[];
  /** CSS 변수 이름("--bar") */
  color: string;
  dash: "solid" | readonly number[];
};

type IvCurveChartProps = {
  curves: readonly IvCurve[];
  max: { v: number; i: number };
  /** 툴팁: 가리킨 전압에서 곡선마다 읽은 값(글자만). 첫 줄은 전압 */
  tooltip: (v: number) => string[];
};

function tokens(names: readonly string[]) {
  const css = getComputedStyle(document.documentElement);
  const get = (n: string) => css.getPropertyValue(n).trim();
  return {
    series: names.map(get),
    sf: get("--sf"),
    sf2: get("--sf2"),
    ln: get("--ln"),
    tx: get("--tx"),
    mu: get("--mu"),
  };
}

function chartOption({ curves, max, tooltip }: IvCurveChartProps) {
  const c = tokens(curves.map((x) => x.color));
  const axis = (name: string, maxValue: number) => ({
    type: "value",
    min: 0,
    max: maxValue,
    name,
    nameTextStyle: { color: c.mu, fontSize: 11 },
    axisLine: { show: true, lineStyle: { color: c.ln } },
    axisTick: { show: false },
    axisLabel: { color: c.mu, fontSize: 10 },
    splitLine: { lineStyle: { color: c.ln, opacity: 0.5 } },
  });
  return {
    animation: false,
    aria: { enabled: false },
    textStyle: { fontFamily: "inherit" },
    grid: { left: 8, right: 28, top: 28, bottom: 8, containLabel: true },
    xAxis: { ...axis("V", max.v), nameLocation: "end" },
    yAxis: axis("A", max.i),
    tooltip: {
      trigger: "axis",
      axisPointer: { type: "line", lineStyle: { color: c.mu, width: 1 } },
      backgroundColor: c.sf2,
      borderColor: c.ln,
      textStyle: { color: c.tx, fontSize: 12 },
      confine: true,
      formatter: (params: { axisValue: number }[]) =>
        tooltip(params[0]?.axisValue ?? 0)
          .map((line) =>
            line.replace(/[&<>]/g, (ch) => `&#${ch.charCodeAt(0)};`),
          )
          .join("<br/>"),
    },
    series: curves.map((x, k) => ({
      type: "line",
      name: x.name,
      data: x.points.map((p) => [p.v, p.i]),
      lineStyle: {
        color: c.series[k],
        width: 2,
        type: x.dash === "solid" ? "solid" : [...x.dash],
      },
      itemStyle: { color: c.series[k], borderColor: c.sf, borderWidth: 2 },
      symbol: "circle",
      symbolSize: 8,
      showSymbol: false,
      emphasis: { scale: false },
    })),
  };
}

/** 스트링 IV 곡선(ECharts). 가로 전압, 세로 전류. 범례·요약·표는 감싸는 쪽이 제공한다. */
export default function IvCurveChart(props: IvCurveChartProps) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<import("echarts/core").EChartsType | null>(null);
  const theme = useTheme((s) => s.theme);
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
        { LineChart },
        { GridComponent, TooltipComponent },
        { SVGRenderer },
      ] = await Promise.all([
        import("echarts/charts"),
        import("echarts/components"),
        import("echarts/renderers"),
      ]);
      echarts.use([LineChart, GridComponent, TooltipComponent, SVGRenderer]);
      if (disposed || !ref.current) return;
      const chart = echarts.init(ref.current, undefined, { renderer: "svg" });
      chartRef.current = chart;
      chart.setOption(chartOption(latest.current));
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

  const { curves, max, tooltip } = props;
  useEffect(() => {
    chartRef.current?.setOption(chartOption({ curves, max, tooltip }), {
      notMerge: true,
    });
  }, [curves, max, tooltip, theme]);

  return (
    <div ref={ref} aria-hidden="true" className="h-[260px] max-sm:h-[220px]" />
  );
}
