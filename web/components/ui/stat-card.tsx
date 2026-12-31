import * as React from "react";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "./card";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";

interface StatCardProps {
  label: string;
  value: string;
  subValue?: string;
  trend?: number; // positive = up, negative = down, undefined = neutral
  trendLabel?: string;
  invertTrend?: boolean; // true for liabilities like Deuda/Préstamo where up is bad
  className?: string;
  valueClassName?: string;
  icon?: React.ReactNode;
}

export function StatCard({
  label,
  value,
  subValue,
  trend,
  trendLabel,
  invertTrend = false,
  className,
  valueClassName,
  icon,
}: StatCardProps) {
  const isPositiveChange = trend !== undefined && trend !== 0 ? (invertTrend ? trend < 0 : trend > 0) : null;

  const trendColor =
    isPositiveChange === null
      ? "text-muted-foreground"
      : isPositiveChange
      ? "text-positive"
      : "text-destructive";

  const TrendIcon =
    trend === undefined || trend === 0 ? Minus : trend > 0 ? TrendingUp : TrendingDown;

  return (
    <Card className={cn("", className)}>
      <CardContent className="p-4 sm:p-5">
        <div className="flex items-start justify-between gap-2">
          <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">{label}</p>
          {icon && <div className="text-muted-foreground">{icon}</div>}
        </div>
        <p className={cn("mt-2 text-xl sm:text-2xl font-bold tabular-nums truncate", valueClassName)}>{value}</p>
        {(trend !== undefined || subValue) && (
          <div className="mt-1 flex items-center gap-1.5 flex-wrap">
            {trend !== undefined && (
              <>
                <TrendIcon className={cn("h-3.5 w-3.5 shrink-0", trendColor)} />
                <span className={cn("text-xs font-medium tabular-nums", trendColor)}>
                  {trend > 0 ? "+" : ""}
                  {trend.toFixed(1)}%
                </span>
              </>
            )}
            {trendLabel && <span className="text-xs text-muted-foreground">{trendLabel}</span>}
            {subValue && !trendLabel && <span className="text-xs text-muted-foreground">{subValue}</span>}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
