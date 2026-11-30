"use client";

import { cn } from "@/lib/utils";

interface BorderBeamProps {
  className?: string;
  durationSec?: number;
}

/**
 * Viền sáng chuyển động nhẹ nhàng (lấy cảm hứng từ Magic UI BorderBeam)
 * dùng CSS mask để tạo điểm nhấn tinh tế quanh card mà không làm rối nội dung.
 */
export function BorderBeam({ className, durationSec = 7 }: BorderBeamProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute inset-0 rounded-[inherit] overflow-hidden",
        className
      )}
      style={{
        padding: "1px",
        WebkitMask:
          "linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0)",
        WebkitMaskComposite: "xor",
        maskComposite: "exclude",
      }}
    >
      <div
        className="animate-border-beam absolute inset-[-100%] opacity-65"
        style={{
          animationDuration: `${durationSec}s`,
          background:
            "conic-gradient(from 0deg, transparent 0deg, transparent 250deg, rgba(56, 189, 248, 0.85) 305deg, rgba(52, 211, 153, 0.85) 335deg, transparent 360deg)",
        }}
      />
    </div>
  );
}
