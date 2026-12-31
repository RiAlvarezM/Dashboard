import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(value: number, currency = "B/.", locale = "es-PA") {
  const safe = Number.isFinite(value) ? value : 0;
  return `${currency} ${safe.toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatNumber(value: number, decimals = 0, locale = "es-PA") {
  const safe = Number.isFinite(value) ? value : 0;
  return safe.toLocaleString(locale, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatDate(date: string | Date, locale = "es-PA") {
  const d = typeof date === "string" ? new Date(date.length === 10 ? `${date}T12:00:00` : date) : date;
  return d.toLocaleDateString(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function formatDateShort(date: string | Date, locale = "es-PA") {
  const d = typeof date === "string" ? new Date(date.length === 10 ? `${date}T12:00:00` : date) : date;
  return d.toLocaleDateString(locale, {
    year: "numeric",
    month: "short",
  });
}

export function pctChange(current: number, previous: number) {
  if (!Number.isFinite(previous) || previous === 0) return 0;
  return ((current - previous) / Math.abs(previous)) * 100;
}

export function safePct(numerator: number, denominator: number) {
  if (!Number.isFinite(denominator) || denominator === 0) return 0;
  return (numerator / denominator) * 100;
}
