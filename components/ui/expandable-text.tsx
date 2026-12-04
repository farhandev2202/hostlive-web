"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Teks panjang yang dipotong N baris + tombol "Selengkapnya".
 * Dipakai di kartu mobile supaya nama produk/toko panjang tidak menumpuk,
 * tapi tetap bisa dibaca utuh saat diketuk.
 */
export function ExpandableText({
  text,
  className,
  lines = 2,
}: {
  text: string;
  className?: string;
  lines?: 1 | 2 | 3;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [truncated, setTruncated] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Diukur saat masih ter-clamp: scrollHeight > clientHeight = teks terpotong.
    if (!expanded) setTruncated(el.scrollHeight > el.clientHeight + 1);
  }, [text, expanded, lines]);

  const clampClass = lines === 1 ? "line-clamp-1" : lines === 3 ? "line-clamp-3" : "line-clamp-2";

  return (
    <div>
      <div ref={ref} className={cn("break-words", !expanded && clampClass, className)}>
        {text}
      </div>
      {truncated && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="mt-1 inline-flex items-center text-xs font-medium text-primary underline-offset-4 hover:underline"
        >
          {expanded ? "Ringkas" : "Selengkapnya"}
        </button>
      )}
    </div>
  );
}
