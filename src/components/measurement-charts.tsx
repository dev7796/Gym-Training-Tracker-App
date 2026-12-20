"use client";

import { ChartLine } from "lucide-react";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EmptyState } from "@/components/empty-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDate, formatShortDate } from "@/lib/format";
import type { Measurement, UnitSystem } from "@/lib/types";
import { fromCm, fromKg, lengthUnit, weightUnit } from "@/lib/units";

interface Series {
  key: string;
  label: string;
  color: string;
}

type Point = { date: string } & Record<string, number | string | null>;

function Chart({ data, series, unit }: { data: Point[]; series: Series[]; unit: string }) {
  const hasData = data.some((point) => series.some((item) => typeof point[item.key] === "number"));
  if (!hasData) {
    return <p className="py-10 text-center text-sm text-muted-foreground">No entries for this yet.</p>;
  }
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={(value: string) => formatShortDate(value)}
            tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
            stroke="var(--border)"
            minTickGap={24}
          />
          <YAxis
            domain={["auto", "auto"]}
            tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
            stroke="var(--border)"
            width={48}
          />
          <Tooltip
            labelFormatter={(value) => formatDate(String(value))}
            formatter={(value, name) => [`${value} ${unit}`, name]}
            contentStyle={{
              background: "var(--popover)",
              color: "var(--popover-foreground)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              fontSize: 12,
            }}
          />
          {series.length > 1 ? <Legend wrapperStyle={{ fontSize: 12 }} /> : null}
          {series.map((item) => (
            <Line
              key={item.key}
              type="monotone"
              dataKey={item.key}
              name={item.label}
              stroke={item.color}
              strokeWidth={2}
              dot={{ r: 3 }}
              activeDot={{ r: 5 }}
              connectNulls
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Progress graphs for bi-weekly measurements: weight, body fat, and the
 * five tape measurements. `measurements` must be oldest first.
 * Values are converted to the viewer's unit system.
 */
export function MeasurementCharts({
  measurements,
  unitSystem,
}: {
  measurements: Measurement[];
  unitSystem: UnitSystem;
}) {
  if (!measurements.length) {
    return (
      <EmptyState
        icon={ChartLine}
        title="No measurements yet"
        description="Graphs appear after the first check-in is recorded."
      />
    );
  }

  const length = (value: number | null) => (value === null ? null : fromCm(Number(value), unitSystem));
  const data: Point[] = measurements.map((row) => ({
    date: row.measured_at,
    weight: row.weight_kg === null ? null : fromKg(Number(row.weight_kg), unitSystem),
    bodyFat: row.body_fat_pct === null ? null : Number(row.body_fat_pct),
    chest: length(row.chest_cm),
    waist: length(row.waist_cm),
    hips: length(row.hips_cm),
    arms: length(row.arms_cm),
    thighs: length(row.thighs_cm),
  }));

  return (
    <Tabs defaultValue="weight">
      <TabsList>
        <TabsTrigger value="weight">Weight</TabsTrigger>
        <TabsTrigger value="bodyFat">Body fat</TabsTrigger>
        <TabsTrigger value="tape">Measurements</TabsTrigger>
      </TabsList>
      <TabsContent value="weight" className="pt-4">
        <Chart
          data={data}
          unit={weightUnit(unitSystem)}
          series={[{ key: "weight", label: "Weight", color: "var(--chart-1)" }]}
        />
      </TabsContent>
      <TabsContent value="bodyFat" className="pt-4">
        <Chart data={data} unit="%" series={[{ key: "bodyFat", label: "Body fat", color: "var(--chart-2)" }]} />
      </TabsContent>
      <TabsContent value="tape" className="pt-4">
        <Chart
          data={data}
          unit={lengthUnit(unitSystem)}
          series={[
            { key: "chest", label: "Chest", color: "var(--chart-1)" },
            { key: "waist", label: "Waist", color: "var(--chart-2)" },
            { key: "hips", label: "Hips", color: "var(--chart-3)" },
            { key: "arms", label: "Arms", color: "var(--chart-4)" },
            { key: "thighs", label: "Thighs", color: "var(--chart-5)" },
          ]}
        />
      </TabsContent>
    </Tabs>
  );
}
