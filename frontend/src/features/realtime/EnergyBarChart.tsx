"use client";

import { useEffect, useRef } from "react";
import { useTheme } from "@/features/theme";
import { formatKwh } from "@/lib/format";
import { type HourBar, hourLabel } from "./hourly";

/** 차트 색은 디자인 토큰(CSS 변수)에서 읽어 테마를 따른다. */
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

type Colors = ReturnType<typeof tokenColors>;

function chartOption(bars: readonly HourBar[], c: Colors) {
  return {
    animation: false,
    aria: { enabled: false },
    textStyle: { fontFamily: "inherit" },
    grid: { left: 8, right: 8, top: 24, bottom: 4, containLabel: true },
    xAxis: {
      type: "category",
      data: bars.map((b) => hourLabel(b.hour)),
      axisLine: { lineStyle: { color: c.ln } },
      axisTick: { show: false },
      axisLabel: { color: c.mu, fontSize: 11 },
    },
    yAxis: {
      type: "value",
      axisLabel: { color: c.mu, fontSize: 11 },
      splitLine: { lineStyle: { color: c.ln, opacity: 0.5 } },
    },
    tooltip: {
      trigger: "axis",
      axisPointer: {
        type: "shadow",
        shadowStyle: { color: c.sf2, opacity: 0.6 },
      },
      backgroundColor: c.sf2,
      borderColor: c.ln,
      textStyle: { color: c.tx, fontSize: 12 },
      formatter: (params: { dataIndex: number }[]) => {
        const bar = bars[params[0].dataIndex];
        if (bar.kwh === null) return `${hourLabel(bar.hour)} · 아직 없음`;
        return `${hourLabel(bar.hour)} · ${formatKwh(bar.kwh)} kWh${bar.inProgress ? " (진행 중)" : ""}`;
      },
    },
    series: [
      {
        type: "bar",
        barWidth: "62%",
        data: bars.map((b) => ({
          value: b.kwh ?? "-",
          itemStyle: b.inProgress
            ? {
                color: c.sf2,
                borderColor: c.bar,
                borderWidth: 1.5,
                borderType: "dashed",
                borderRadius: [4, 4, 0, 0],
              }
            : { color: c.bar, borderRadius: [4, 4, 0, 0] },
        })),
        label: {
          show: true,
          position: "top",
          color: c.tx,
          fontSize: 11,
          formatter: ({ dataIndex }: { dataIndex: number }) => {
            const kwh = bars[dataIndex].kwh;
            return kwh === null ? "" : formatKwh(kwh);
          },
        },
      },
    ],
  };
}

/** 시간대별 발전량 막대 차트(ECharts). 화면 읽기용 요약과 표는 바깥에서 제공한다. */
export default function EnergyBarChart({ bars }: { bars: readonly HourBar[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const chartRef = useRef<import("echarts/core").EChartsType | null>(null);
  const theme = useTheme((s) => s.theme);

  useEffect(() => {
    let disposed = false;
    let observer: ResizeObserver | undefined;
    (async () => {
      const echarts = await import("echarts/core");
      const [
        { BarChart },
        { GridComponent, TooltipComponent },
        { SVGRenderer },
      ] = await Promise.all([
        import("echarts/charts"),
        import("echarts/components"),
        import("echarts/renderers"),
      ]);
      echarts.use([BarChart, GridComponent, TooltipComponent, SVGRenderer]);
      if (disposed || !ref.current) return;
      const chart = echarts.init(ref.current, undefined, { renderer: "svg" });
      chartRef.current = chart;
      chart.setOption(chartOption(bars, tokenColors()));
      observer = new ResizeObserver(() => chart.resize());
      observer.observe(ref.current);
    })();
    return () => {
      disposed = true;
      observer?.disconnect();
      chartRef.current?.dispose();
      chartRef.current = null;
    };
    // 차트는 한 번 만들고, 데이터와 테마 변경은 아래 효과에서 반영한다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    chartRef.current?.setOption(chartOption(bars, tokenColors()), {
      notMerge: true,
    });
  }, [bars, theme]);

  return <div ref={ref} aria-hidden="true" className="h-60 min-w-[520px]" />;
}
