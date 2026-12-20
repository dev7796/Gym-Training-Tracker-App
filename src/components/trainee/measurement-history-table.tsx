import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/format";
import type { Measurement, UnitSystem } from "@/lib/types";
import { formatLength, formatWeight } from "@/lib/units";

/** Read-only history of every recorded measurement, newest first. Scrolls sideways on phones. */
export function MeasurementHistoryTable({
  measurements,
  unitSystem,
}: {
  /** Oldest first, as the service returns them. */
  measurements: Measurement[];
  unitSystem: UnitSystem;
}) {
  const rows = [...measurements].reverse();

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Date</TableHead>
          <TableHead>Weight</TableHead>
          <TableHead>Body fat</TableHead>
          <TableHead>Chest</TableHead>
          <TableHead>Waist</TableHead>
          <TableHead>Hips</TableHead>
          <TableHead>Arms</TableHead>
          <TableHead>Thighs</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id}>
            <TableCell className="font-medium">{formatDate(row.measured_at)}</TableCell>
            <TableCell>{formatWeight(row.weight_kg, unitSystem)}</TableCell>
            <TableCell>{row.body_fat_pct !== null ? `${row.body_fat_pct}%` : "–"}</TableCell>
            <TableCell>{formatLength(row.chest_cm, unitSystem)}</TableCell>
            <TableCell>{formatLength(row.waist_cm, unitSystem)}</TableCell>
            <TableCell>{formatLength(row.hips_cm, unitSystem)}</TableCell>
            <TableCell>{formatLength(row.arms_cm, unitSystem)}</TableCell>
            <TableCell>{formatLength(row.thighs_cm, unitSystem)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
