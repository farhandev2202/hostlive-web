"use client";

import { useEffect, useRef } from 'react';

type ApexOptions = Record<string, any>;
type ApexInstance = { render: () => void; destroy: () => void };
type ApexConstructor = new (element: Element, options: ApexOptions) => ApexInstance;

declare global {
  interface Window {
    ApexCharts?: ApexConstructor;
  }
}

interface ApexChartProps {
  options: ApexOptions;
  height?: number;
  className?: string;
}

/**
 * Wrapper tipis untuk ApexCharts yang dimuat dari
 * /assets/js/plugins/apexcharts.min.js (asset lokal template).
 */
export function ApexChart({ options, height = 300, className }: ApexChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<ApexInstance | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const init = () => {
      if (cancelled || !containerRef.current) return;
      const ApexCharts = window.ApexCharts;
      if (!ApexCharts) {
        timer = setTimeout(init, 100);
        return;
      }

      chartRef.current?.destroy();
      const chart = new ApexCharts(containerRef.current, {
        ...options,
        chart: { ...(options.chart || {}), height },
      });
      chart.render();
      chartRef.current = chart;
    };

    init();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      chartRef.current?.destroy();
      chartRef.current = null;
    };
  }, [options, height]);

  return <div ref={containerRef} className={className} />;
}
