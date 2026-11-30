import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/** Gộp class Tailwind gọn gàng, tự động xử lý trùng/xung đột utility class. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
