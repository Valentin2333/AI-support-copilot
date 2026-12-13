const LOCALE = "en-GB";

export function formatNumber(value: number): string {
  return new Intl.NumberFormat(LOCALE).format(value);
}

export function formatMoney(amount: string | number, currency: string): string {
  const value = typeof amount === "number" ? amount : Number.parseFloat(amount);
  if (!Number.isFinite(value)) return `${amount} ${currency}`;
  try {
    return new Intl.NumberFormat(LOCALE, { style: "currency", currency }).format(value);
  } catch {
    return `${value.toFixed(2)} ${currency}`;
  }
}

const TINY_USD = 0.00005;

export function formatUsd(value: number): string {
  if (value === 0) return "$0.00";
  if (value > 0 && value < TINY_USD) return "<$0.0001";
  const abs = Math.abs(value);
  const digits = abs < 0.01 ? 4 : 2;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

const MAX_TICK_DECIMALS = 12;

function decimalsOf(value: number): number {
  if (value === 0) return 0;
  for (let digits = 0; digits < MAX_TICK_DECIMALS; digits += 1) {
    const scaled = Math.abs(value) * 10 ** digits;
    const whole = Math.round(scaled);
    if (whole > 0 && Math.abs(scaled - whole) < scaled * 1e-9) return digits;
  }
  return MAX_TICK_DECIMALS;
}

function formatUsdFixed(value: number, digits: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

export function formatUsdTicks(ticks: number[]): string[] {
  const step = ticks.find((tick) => tick !== 0);
  if (step === undefined) return ticks.map(formatUsd);
  const digits = Math.max(Math.abs(step) < 0.01 ? 4 : 2, decimalsOf(step));
  return ticks.map((tick) => (tick === 0 ? formatUsd(0) : formatUsdFixed(tick, digits)));
}

export function formatUsdLowerBound(value: number): string {
  if (value > 0 && value < TINY_USD) return "more than $0";
  return `at least ${formatUsd(value)}`;
}

export function formatUsdMaybeLowerBound(value: number, lowerBound: boolean): string {
  return lowerBound ? formatUsdLowerBound(value) : formatUsd(value);
}

export function formatPercent(rate: number, precise = false): string {
  const percent = rate * 100;
  if (precise && percent > 0 && percent < 10) return `${percent.toFixed(1)}%`;
  return `${Math.round(percent)}%`;
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  if (total < 60) return `${total} s`;
  const minutes = Math.round(total / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours < 48) return rest ? `${hours} h ${rest} min` : `${hours} h`;
  const days = Math.floor(hours / 24);
  const restHours = hours % 24;
  return restHours ? `${days} d ${restHours} h` : `${days} d`;
}

export function formatLatency(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

export function formatTraceDuration(ms: number, offset = false): string {
  const prefix = offset ? "+" : "";
  const value = Math.max(0, Math.round(ms));
  if (value === 0) return `${prefix}<1 ms`;
  if (value < 1000) return `${prefix}${value} ms`;
  const tenths = Math.round(value / 100);
  if (tenths < 600) return `${prefix}${(tenths / 10).toFixed(1)} s`;
  const seconds = Math.round(value / 1000);
  const rest = String(seconds % 60).padStart(2, "0");
  return `${prefix}${Math.floor(seconds / 60)} min ${rest} s`;
}

export function formatDateTime(iso: string, timeZone?: string, withSeconds = false): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const parts = new Intl.DateTimeFormat(LOCALE, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: withSeconds ? "2-digit" : undefined,
    hourCycle: "h23",
    timeZone,
    timeZoneName: "short",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${get("day")} ${get("month")} ${get("year")}, ${get("hour")}:${get("minute")}${withSeconds ? `:${get("second")}` : ""} ${get("timeZoneName")}`;
}

export function formatDay(day: string, withYear = true): string {
  const date = new Date(`${day}T00:00:00Z`);
  return new Intl.DateTimeFormat(LOCALE, {
    day: "numeric",
    month: "short",
    year: withYear ? "numeric" : undefined,
    timeZone: "UTC",
  }).format(date);
}

export function formatAxisDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  const weekday = new Intl.DateTimeFormat(LOCALE, { weekday: "short", timeZone: "UTC" }).format(
    date,
  );
  return `${weekday} ${date.getUTCDate()}`;
}

export function formatWeekdayDay(day: string): string {
  return new Intl.DateTimeFormat(LOCALE, {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${day}T00:00:00Z`));
}

export function formatWeekRange(start: string): string {
  const first = new Date(`${start}T00:00:00Z`);
  const last = new Date(first.getTime() + 6 * 86_400_000);
  const month = (date: Date) =>
    new Intl.DateTimeFormat(LOCALE, { month: "short", timeZone: "UTC" }).format(date);
  const sameMonth = first.getUTCMonth() === last.getUTCMonth();
  const sameYear = first.getUTCFullYear() === last.getUTCFullYear();
  const head = sameMonth
    ? `${first.getUTCDate()}`
    : sameYear
      ? `${first.getUTCDate()} ${month(first)}`
      : `${first.getUTCDate()} ${month(first)} ${first.getUTCFullYear()}`;
  return `${head}–${last.getUTCDate()} ${month(last)} ${last.getUTCFullYear()}`;
}

export function addDays(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function mondayOf(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  const shift = (date.getUTCDay() + 6) % 7;
  return addDays(day, -shift);
}

export function isMonday(day: string): boolean {
  return new Date(`${day}T00:00:00Z`).getUTCDay() === 1;
}

export function formatAgo(iso: string, nowMs: number): string {
  const seconds = (nowMs - new Date(iso).getTime()) / 1000;
  if (seconds < 60) return "just now";
  return `${formatShortSpan(seconds)} ago`;
}

export function formatShortSpan(seconds: number): string {
  const minutes = Math.floor(Math.max(0, seconds) / 60);
  if (minutes < 60) return `${Math.max(1, minutes)} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours} h`;
  return `${Math.floor(hours / 24)} d`;
}

export function fromLine(name: string | null, email: string): string {
  return name ? `${name} <${email}>` : email;
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${formatNumber(count)} ${count === 1 ? one : many}`;
}

export function withFullStop(text: string): string {
  const trimmed = text.trimEnd();
  return /[.!?…]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

const KIB = 1024;
const MIB = 1024 * 1024;

export function megabytes(bytes: number): string {
  const tenths = Math.ceil((bytes / MIB) * 10 - 1e-9) / 10;
  return Number.isInteger(tenths) ? formatNumber(tenths) : tenths.toFixed(1);
}

export function formatBytes(bytes: number): string {
  if (bytes < MIB) return `${formatNumber(Math.max(1, Math.ceil(bytes / KIB)))} KB`;
  return `${megabytes(bytes)} MB`;
}
