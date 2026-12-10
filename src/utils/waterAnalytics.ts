import {
  BillComparison,
  ComputedReading,
  DailyPoint,
  DateRangePreset,
  MeterId,
  MeterReading,
  MeterSummary,
  StateUtilityBill,
} from '../types';

export const METER_LABELS: Record<MeterId, string> = {
  democracia: 'Calle Democracia',
  oquendo: 'Calle Hocquart',
};

function toMs(date: string, time = '08:00'): number {
  const iso = `${date}T${time}:00`;
  const parsed = Date.parse(iso);
  return Number.isNaN(parsed) ? Date.parse(`${date}T00:00:00`) : parsed;
}

export function addDaysIso(dateStr: string, delta: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

export function diffCalendarDays(startDate: string, endDate: string): number {
  const s = Date.parse(`${startDate}T00:00:00Z`);
  const e = Date.parse(`${endDate}T00:00:00Z`);
  return Math.round((e - s) / 86400000);
}

export function formatShortDate(dateStr: string): string {
  if (!dateStr || dateStr.length < 10) return dateStr;
  const [, m, d] = dateStr.split('-');
  return `${d}/${m}`;
}

export function formatDisplayDate(dateStr: string): string {
  if (!dateStr || dateStr.length < 10) return dateStr;
  const [y, m, d] = dateStr.split('-');
  return `${d}/${m}/${y}`;
}

export function sortReadingsChronologically(readings: MeterReading[]): MeterReading[] {
  return [...readings].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.time.localeCompare(b.time);
  });
}

export function computeMeterReadings(
  readings: MeterReading[],
  meterId: MeterId
): ComputedReading[] {
  const filtered = sortReadingsChronologically(readings.filter((r) => r.meterId === meterId));
  return filtered.map((curr, idx) => {
    if (idx === 0) {
      return {
        ...curr,
        deltaM3: null,
        daysSincePrev: null,
        dailyRateM3: null,
        isAnomaly: false,
      };
    }
    const prev = filtered[idx - 1];
    const deltaRaw = curr.valueM3 - prev.valueM3;
    const isAnomaly = deltaRaw < 0;
    const calDays = diffCalendarDays(prev.date, curr.date);
    const msDiff = Math.max(3600000, toMs(curr.date, curr.time) - toMs(prev.date, prev.time));
    const exactDays = calDays >= 1 ? calDays : msDiff / 86400000;
    const deltaM3 = isAnomaly ? 0 : Number(deltaRaw.toFixed(2));
    const dailyRateM3 = isAnomaly ? 0 : Number((deltaM3 / exactDays).toFixed(2));
    return {
      ...curr,
      deltaM3,
      daysSincePrev: Number(exactDays.toFixed(1)),
      dailyRateM3,
      isAnomaly,
    };
  });
}

/**
 * Builds an array of daily rate values (m3/day) for each date between intervals.
 * If readings are logged every few days (e.g. 2 days a week), each day in the interval
 * gets the exact daily average rate (deltaM3 / days) so charts stay truthful and easy to read.
 */
export function buildDailyRateMap(computed: ComputedReading[]): Map<string, number> {
  const map = new Map<string, number>();
  for (let i = 1; i < computed.length; i++) {
    const prev = computed[i - 1];
    const curr = computed[i];
    if (curr.isAnomaly || curr.deltaM3 === null) continue;

    const calDays = diffCalendarDays(prev.date, curr.date);
    if (calDays <= 0) {
      // Multiple readings on the same day -> accumulate on that day
      const existing = map.get(curr.date) || 0;
      map.set(curr.date, Number((existing + curr.deltaM3).toFixed(3)));
      continue;
    }

    const perDay = curr.deltaM3 / calDays;
    // Attribute interval consumption evenly across (prev.date, curr.date] -> days 1..calDays
    for (let step = 1; step <= calDays; step++) {
      const dayKey = addDaysIso(prev.date, step);
      const existing = map.get(dayKey) || 0;
      map.set(dayKey, Number((existing + perDay).toFixed(3)));
    }
  }
  return map;
}

export function getDateBoundsForPreset(
  readings: MeterReading[],
  preset: DateRangePreset
): { startDate: string; endDate: string } {
  const today = new Date().toISOString().slice(0, 10);
  if (readings.length === 0) {
    return { startDate: addDaysIso(today, -29), endDate: today };
  }
  const sorted = sortReadingsChronologically(readings);
  const latestDate = sorted[sorted.length - 1].date > today ? sorted[sorted.length - 1].date : today;
  const earliestDate = sorted[0].date;

  if (preset === 'all') {
    return { startDate: earliestDate, endDate: latestDate };
  }
  const daysBack = preset === '7d' ? 6 : preset === '30d' ? 29 : 89;
  const candidateStart = addDaysIso(latestDate, -daysBack);
  return {
    startDate: candidateStart < earliestDate && preset !== '7d' ? candidateStart : candidateStart,
    endDate: latestDate,
  };
}

export function buildDailyTimeline(
  democraciaComputed: ComputedReading[],
  oquendoComputed: ComputedReading[],
  startDate: string,
  endDate: string
): DailyPoint[] {
  const demMap = buildDailyRateMap(democraciaComputed);
  const oquMap = buildDailyRateMap(oquendoComputed);

  const totalDays = Math.max(0, Math.min(365, diffCalendarDays(startDate, endDate)));
  const points: DailyPoint[] = [];

  for (let i = 0; i <= totalDays; i++) {
    const date = addDaysIso(startDate, i);
    const demVal = demMap.get(date);
    const oquVal = oquMap.get(date);
    const democraciaM3 = demVal !== undefined ? Number(demVal.toFixed(2)) : 0;
    const oquendoM3 = oquVal !== undefined ? Number(oquVal.toFixed(2)) : 0;
    points.push({
      date,
      label: formatShortDate(date),
      democraciaM3,
      oquendoM3,
      totalM3: Number((democraciaM3 + oquendoM3).toFixed(2)),
      hasDemocraciaData: demVal !== undefined,
      hasOquendoData: oquVal !== undefined,
    });
  }

  return points;
}

export function summarizeMeterInPeriod(
  computed: ComputedReading[],
  meterId: MeterId,
  startDate: string,
  endDate: string
): MeterSummary {
  const rateMap = buildDailyRateMap(computed);
  const totalDays = Math.max(0, diffCalendarDays(startDate, endDate));
  let totalConsumptionM3 = 0;
  let activeDays = 0;

  for (let i = 0; i <= totalDays; i++) {
    const day = addDaysIso(startDate, i);
    const val = rateMap.get(day);
    if (val !== undefined) {
      totalConsumptionM3 += val;
      activeDays += 1;
    }
  }

  const latestReading = computed.length > 0 ? computed[computed.length - 1] : null;
  const previousReading = computed.length > 1 ? computed[computed.length - 2] : null;
  const lastValid = [...computed].reverse().find((r) => r.deltaM3 !== null && !r.isAnomaly) || null;

  return {
    meterId,
    label: METER_LABELS[meterId],
    latestReading,
    previousReading,
    totalConsumptionM3: Number(totalConsumptionM3.toFixed(2)),
    avgDailyM3: activeDays > 0 ? Number((totalConsumptionM3 / activeDays).toFixed(2)) : 0,
    readingCount: computed.length,
    activeDays,
    lastDeltaM3: lastValid?.deltaM3 ?? null,
    lastDailyRateM3: lastValid?.dailyRateM3 ?? null,
  };
}

export function compareBillWithReadings(
  bill: StateUtilityBill,
  democraciaComputed: ComputedReading[],
  oquendoComputed: ComputedReading[]
): BillComparison {
  const demMap = buildDailyRateMap(democraciaComputed);
  const oquMap = buildDailyRateMap(oquendoComputed);

  const spanDays = Math.max(1, diffCalendarDays(bill.startDate, bill.endDate) + 1);
  let demTotal = 0;
  let oquTotal = 0;
  let coveredDays = 0;

  for (let i = 0; i < spanDays; i++) {
    const day = addDaysIso(bill.startDate, i);
    const demVal = demMap.get(day);
    const oquVal = oquMap.get(day);
    if (demVal !== undefined) demTotal += demVal;
    if (oquVal !== undefined) oquTotal += oquVal;

    const hasNeededData =
      bill.scope === 'democracia'
        ? demVal !== undefined
        : bill.scope === 'oquendo'
          ? oquVal !== undefined
          : demVal !== undefined || oquVal !== undefined;
    if (hasNeededData) coveredDays += 1;
  }

  const measuredM3 =
    bill.scope === 'democracia'
      ? Number(demTotal.toFixed(2))
      : bill.scope === 'oquendo'
        ? Number(oquTotal.toFixed(2))
        : Number((demTotal + oquTotal).toFixed(2));

  const differenceM3 = Number((bill.billedM3 - measuredM3).toFixed(2));
  const differencePct =
    measuredM3 > 0 ? Number(((differenceM3 / measuredM3) * 100).toFixed(1)) : null;

  let status: BillComparison['status'] = 'aligned';
  if (coveredDays === 0) {
    status = 'insufficient';
  } else if (differencePct !== null && differencePct > 3) {
    status = 'overbilled';
  } else if (differencePct !== null && differencePct < -3) {
    status = 'underbilled';
  }

  return {
    bill,
    measuredM3,
    democraciaM3: Number(demTotal.toFixed(2)),
    oquendoM3: Number(oquTotal.toFixed(2)),
    differenceM3,
    differencePct,
    totalDays: spanDays,
    coveredDays,
    status,
  };
}
