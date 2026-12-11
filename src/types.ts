export type MeterId = 'democracia' | 'oquendo';

export interface MeterNames {
  democracia: string;
  oquendo: string;
}

export type BillScope = 'total' | 'democracia' | 'oquendo';

export type DateRangePreset = '7d' | '30d' | '90d' | 'all';

export interface UserProfile {
  ownerId: string;
  buildingName: string;
  meter1Name: string;
  meter2Name: string;
  dailyAlertM3: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MeterReading {
  id: string;
  ownerId: string;
  meterId: MeterId;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  valueM3: number;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ComputedReading extends MeterReading {
  deltaM3: number | null;
  daysSincePrev: number | null;
  dailyRateM3: number | null;
  isAnomaly: boolean;
}

export interface StateUtilityBill {
  id: string;
  ownerId: string;
  scope: BillScope;
  periodLabel: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  billedM3: number;
  referenceCode: string;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BillComparison {
  bill: StateUtilityBill;
  measuredM3: number;
  democraciaM3: number;
  oquendoM3: number;
  differenceM3: number; // billedM3 - measuredM3 (positive = ente estatal cobró/midió de más)
  differencePct: number | null;
  totalDays: number;
  coveredDays: number;
  status: 'overbilled' | 'underbilled' | 'aligned' | 'insufficient';
}

export interface DailyPoint {
  date: string; // YYYY-MM-DD
  label: string; // DD/MM
  democraciaM3: number;
  oquendoM3: number;
  totalM3: number;
  hasDemocraciaData: boolean;
  hasOquendoData: boolean;
}

export interface MeterSummary {
  meterId: MeterId;
  label: string;
  latestReading: MeterReading | null;
  previousReading: MeterReading | null;
  totalConsumptionM3: number;
  avgDailyM3: number;
  readingCount: number;
  activeDays: number;
  lastDeltaM3: number | null;
  lastDailyRateM3: number | null;
}
