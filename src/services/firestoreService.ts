import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { BillScope, MeterId, MeterReading, StateUtilityBill, UserProfile } from '../types';

function makeSafeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

function clampString(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

export function subscribeReadings(
  uid: string,
  onData: (readings: MeterReading[]) => void,
  onError: (err: Error) => void
) {
  const path = 'readings';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(300));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: MeterReading[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId || uid),
          meterId: data.meterId === 'oquendo' ? 'oquendo' : 'democracia',
          date: String(data.date || ''),
          time: String(data.time || '08:00'),
          valueM3: Number(data.valueM3 || 0),
          notes: String(data.notes || ''),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export function subscribeStateBills(
  uid: string,
  onData: (bills: StateUtilityBill[]) => void,
  onError: (err: Error) => void
) {
  const path = 'stateBills';
  const q = query(collection(db, path), where('ownerId', '==', uid), limit(100));
  return onSnapshot(
    q,
    (snapshot) => {
      const items: StateUtilityBill[] = snapshot.docs.map((d) => {
        const data = d.data();
        const scopeRaw = String(data.scope || 'total');
        const scope: BillScope =
          scopeRaw === 'democracia' || scopeRaw === 'oquendo' ? scopeRaw : 'total';
        return {
          id: d.id,
          ownerId: String(data.ownerId || uid),
          scope,
          periodLabel: String(data.periodLabel || ''),
          startDate: String(data.startDate || ''),
          endDate: String(data.endDate || ''),
          billedM3: Number(data.billedM3 || 0),
          referenceCode: String(data.referenceCode || ''),
          notes: String(data.notes || ''),
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export const DEFAULT_BUILDING_NAME = 'Edificio Democracia & Hocquart';
export const DEFAULT_METER1_NAME = 'Calle Democracia';
export const DEFAULT_METER2_NAME = 'Calle Hocquart';

function parseUserProfile(uid: string, data: Record<string, unknown>): UserProfile {
  const rawName = String(data.buildingName || '').trim();
  const buildingName =
    !rawName || rawName === 'Edificio Democracia & Oquendo'
      ? DEFAULT_BUILDING_NAME
      : rawName;
  const meter1Name = String(data.meter1Name || '').trim() || DEFAULT_METER1_NAME;
  const meter2Name = String(data.meter2Name || '').trim() || DEFAULT_METER2_NAME;
  return {
    ownerId: String(data.ownerId || uid),
    buildingName,
    meter1Name,
    meter2Name,
    dailyAlertM3: Number(data.dailyAlertM3 ?? 25),
  };
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile) => void,
  onError: (err: Error) => void
) {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        onData(parseUserProfile(uid, snap.data() as Record<string, unknown>));
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function ensureUserProfile(uid: string): Promise<UserProfile> {
  const path = `users/${uid}`;
  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as Record<string, unknown>;
      const parsed = parseUserProfile(uid, data);
      if (
        data.buildingName === 'Edificio Democracia & Oquendo' ||
        !data.meter1Name ||
        !data.meter2Name
      ) {
        await updateDoc(ref, {
          buildingName: parsed.buildingName,
          meter1Name: parsed.meter1Name,
          meter2Name: parsed.meter2Name,
          dailyAlertM3: parsed.dailyAlertM3,
          updatedAt: serverTimestamp(),
        });
      }
      return parsed;
    }
    const defaultProfile: UserProfile = {
      ownerId: uid,
      buildingName: DEFAULT_BUILDING_NAME,
      meter1Name: DEFAULT_METER1_NAME,
      meter2Name: DEFAULT_METER2_NAME,
      dailyAlertM3: 25,
    };
    await setDoc(ref, {
      ...defaultProfile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return defaultProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function updateUserProfile(
  uid: string,
  input: {
    buildingName: string;
    meter1Name: string;
    meter2Name: string;
    dailyAlertM3: number;
  }
): Promise<UserProfile> {
  const path = `users/${uid}`;
  const cleanBuilding = clampString(input.buildingName || DEFAULT_BUILDING_NAME, 100) || DEFAULT_BUILDING_NAME;
  const cleanMeter1 = clampString(input.meter1Name || DEFAULT_METER1_NAME, 60) || DEFAULT_METER1_NAME;
  const cleanMeter2 = clampString(input.meter2Name || DEFAULT_METER2_NAME, 60) || DEFAULT_METER2_NAME;
  const cleanAlert = Math.max(0, Math.min(100000, Number(input.dailyAlertM3) || 0));

  try {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        buildingName: cleanBuilding,
        meter1Name: cleanMeter1,
        meter2Name: cleanMeter2,
        dailyAlertM3: cleanAlert,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        buildingName: cleanBuilding,
        meter1Name: cleanMeter1,
        meter2Name: cleanMeter2,
        dailyAlertM3: cleanAlert,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return {
      ownerId: uid,
      buildingName: cleanBuilding,
      meter1Name: cleanMeter1,
      meter2Name: cleanMeter2,
      dailyAlertM3: cleanAlert,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface SaveReadingInput {
  meterId: MeterId;
  date: string;
  time: string;
  valueM3: number;
  notes: string;
}

export async function saveReading(
  uid: string,
  input: SaveReadingInput,
  existingId?: string
): Promise<string> {
  const id = existingId || makeSafeId('rdg');
  const path = `readings/${id}`;
  const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(input.date)
    ? input.date
    : new Date().toISOString().slice(0, 10);
  const cleanTime = /^\d{2}:\d{2}$/.test(input.time) ? input.time : '08:00';
  const cleanValue = Math.max(0, Math.min(100000000, Number(input.valueM3)));
  const cleanNotes = clampString(input.notes || '', 300);

  try {
    const ref = doc(db, 'readings', id);
    if (existingId) {
      await updateDoc(ref, {
        meterId: input.meterId,
        date: cleanDate,
        time: cleanTime,
        valueM3: cleanValue,
        notes: cleanNotes,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        meterId: input.meterId,
        date: cleanDate,
        time: cleanTime,
        valueM3: cleanValue,
        notes: cleanNotes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteReading(readingId: string): Promise<void> {
  const path = `readings/${readingId}`;
  try {
    await deleteDoc(doc(db, 'readings', readingId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface SaveBillInput {
  scope: BillScope;
  periodLabel: string;
  startDate: string;
  endDate: string;
  billedM3: number;
  referenceCode: string;
  notes: string;
}

export async function saveStateBill(
  uid: string,
  input: SaveBillInput,
  existingId?: string
): Promise<string> {
  const id = existingId || makeSafeId('bill');
  const path = `stateBills/${id}`;
  const cleanLabel = clampString(input.periodLabel || 'Período facturado', 80);
  const cleanStart = /^\d{4}-\d{2}-\d{2}$/.test(input.startDate)
    ? input.startDate
    : new Date().toISOString().slice(0, 10);
  const cleanEnd = /^\d{4}-\d{2}-\d{2}$/.test(input.endDate) ? input.endDate : cleanStart;
  const cleanBilled = Math.max(0, Math.min(100000000, Number(input.billedM3)));
  const cleanRef = clampString(input.referenceCode || '', 60);
  const cleanNotes = clampString(input.notes || '', 300);

  try {
    const ref = doc(db, 'stateBills', id);
    if (existingId) {
      await updateDoc(ref, {
        scope: input.scope,
        periodLabel: cleanLabel,
        startDate: cleanStart,
        endDate: cleanEnd,
        billedM3: cleanBilled,
        referenceCode: cleanRef,
        notes: cleanNotes,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        scope: input.scope,
        periodLabel: cleanLabel,
        startDate: cleanStart,
        endDate: cleanEnd,
        billedM3: cleanBilled,
        referenceCode: cleanRef,
        notes: cleanNotes,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (error) {
    handleFirestoreError(error, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteStateBill(billId: string): Promise<void> {
  const path = `stateBills/${billId}`;
  try {
    await deleteDoc(doc(db, 'stateBills', billId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Explicit user-triggered demo seeding (strictly <= 10 documents total)
export async function seedSampleData(uid: string): Promise<void> {
  const path = 'readings';
  try {
    const batch = writeBatch(db);
    const today = new Date();
    const fmt = (daysAgo: number) => {
      const d = new Date(today);
      d.setDate(d.getDate() - daysAgo);
      return d.toISOString().slice(0, 10);
    };

    const sampleReadings: SaveReadingInput[] = [
      { meterId: 'democracia', date: fmt(28), time: '08:30', valueM3: 1420.5, notes: 'Lectura inicial del mes' },
      { meterId: 'democracia', date: fmt(21), time: '08:45', valueM3: 1476.2, notes: 'Control semanal lunes' },
      { meterId: 'democracia', date: fmt(14), time: '08:20', valueM3: 1534.0, notes: 'Control semanal lunes' },
      { meterId: 'democracia', date: fmt(7), time: '09:00', valueM3: 1590.4, notes: 'Control semanal lunes' },
      { meterId: 'democracia', date: fmt(1), time: '08:30', valueM3: 1642.8, notes: 'Control reciente' },

      { meterId: 'oquendo', date: fmt(28), time: '08:35', valueM3: 980.0, notes: 'Lectura inicial del mes' },
      { meterId: 'oquendo', date: fmt(20), time: '08:50', valueM3: 1028.4, notes: 'Control 2 veces por semana' },
      { meterId: 'oquendo', date: fmt(11), time: '08:40', valueM3: 1084.6, notes: 'Control intermedio' },
      { meterId: 'oquendo', date: fmt(1), time: '08:35', valueM3: 1146.2, notes: 'Control reciente' },
    ];

    for (const r of sampleReadings) {
      const id = makeSafeId('demo');
      batch.set(doc(db, 'readings', id), {
        ownerId: uid,
        ...r,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 10th document: State utility comparison bill
    const billId = makeSafeId('bill_demo');
    batch.set(doc(db, 'stateBills', billId), {
      ownerId: uid,
      scope: 'total',
      periodLabel: 'Último ciclo facturado',
      startDate: fmt(28),
      endDate: fmt(1),
      billedM3: 468.0,
      referenceCode: 'FAC-2026-8841',
      notes: 'Boleta oficial del ente estatal para ambos frentes (Democracia + Hocquart)',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
