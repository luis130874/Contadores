import { FormEvent, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  BarChart3,
  Download,
  Droplets,
  FileCheck2,
  History,
  LogOut,
  Pencil,
  Plus,
  Scale,
  Settings,
  Trash2,
} from 'lucide-react';
import { BillModal } from './components/BillModal';
import { ConsumptionCharts } from './components/ConsumptionCharts';
import { ExportModal } from './components/ExportModal';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { ReadingModal } from './components/ReadingModal';
import { getAccessToken, googleSignIn, initAuth, logout } from './firebase';
import {
  DEFAULT_BUILDING_NAME,
  DEFAULT_METER1_NAME,
  DEFAULT_METER2_NAME,
  deleteReading,
  deleteStateBill,
  ensureUserProfile,
  saveReading,
  saveStateBill,
  seedSampleData,
  subscribeReadings,
  subscribeStateBills,
  subscribeUserProfile,
  updateUserProfile,
} from './services/firestoreService';
import {
  BillComparison,
  DateRangePreset,
  MeterId,
  MeterNames,
  MeterReading,
  StateUtilityBill,
  UserProfile,
} from './types';
import {
  buildDailyTimeline,
  compareBillWithReadings,
  computeMeterReadings,
  formatDisplayDate,
  getDateBoundsForPreset,
  summarizeMeterInPeriod,
} from './utils/waterAnalytics';

type ActiveTab = 'resumen' | 'estatal' | 'historial' | 'config';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [readings, setReadings] = useState<MeterReading[]>([]);
  const [bills, setBills] = useState<StateUtilityBill[]>([]);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('resumen');
  const [datePreset, setDatePreset] = useState<DateRangePreset>('30d');
  const [historyFilter, setHistoryFilter] = useState<'all' | MeterId>('all');
  const [historySearch, setHistorySearch] = useState('');

  // Modals
  const [readingModalOpen, setReadingModalOpen] = useState(false);
  const [readingInitialMeter, setReadingInitialMeter] = useState<MeterId>('democracia');
  const [editingReading, setEditingReading] = useState<MeterReading | null>(null);

  const [billModalOpen, setBillModalOpen] = useState(false);
  const [editingBill, setEditingBill] = useState<StateUtilityBill | null>(null);

  const [exportModalOpen, setExportModalOpen] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState<{
    type: 'reading' | 'bill';
    id: string;
    label: string;
  } | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Settings form state
  const [settingsName, setSettingsName] = useState(DEFAULT_BUILDING_NAME);
  const [settingsMeter1, setSettingsMeter1] = useState(DEFAULT_METER1_NAME);
  const [settingsMeter2, setSettingsMeter2] = useState(DEFAULT_METER2_NAME);
  const [settingsAlert, setSettingsAlert] = useState('25');
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [isSeeding, setIsSeeding] = useState(false);

  useEffect(() => {
    const unsub = initAuth(
      (signedUser, token) => {
        setUser(signedUser);
        setAccessToken(token ?? getAccessToken());
        setAuthReady(true);
      },
      () => {
        setUser(null);
        setAccessToken(null);
        setReadings([]);
        setBills([]);
        setProfile(null);
        setAuthReady(true);
      }
    );
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    setDataLoading(true);
    setDataError(null);

    const applyProfile = (prof: UserProfile) => {
      setProfile(prof);
      setSettingsName(prof.buildingName);
      setSettingsMeter1(prof.meter1Name);
      setSettingsMeter2(prof.meter2Name);
      setSettingsAlert(String(prof.dailyAlertM3));
    };

    ensureUserProfile(user.uid)
      .then(applyProfile)
      .catch((err) => {
        setDataError(err instanceof Error ? err.message : 'No se pudo cargar la configuración.');
      });

    const unsubProfile = subscribeUserProfile(
      user.uid,
      applyProfile,
      (err) => {
        setDataError(err.message);
      }
    );

    const unsubReadings = subscribeReadings(
      user.uid,
      (items) => {
        setReadings(items);
        setDataLoading(false);
      },
      (err) => {
        setDataError(err.message);
        setDataLoading(false);
      }
    );

    const unsubBills = subscribeStateBills(
      user.uid,
      (items) => {
        setBills(items);
      },
      (err) => {
        setDataError(err.message);
      }
    );

    return () => {
      unsubProfile();
      unsubReadings();
      unsubBills();
    };
  }, [authReady, user]);

  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthError(null);
    try {
      const res = await googleSignIn(true);
      setUser(res.user);
      setAccessToken(res.accessToken);
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'No se pudo completar el inicio de sesión con Google.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleConnectSlides = async (): Promise<string | null> => {
    const res = await googleSignIn(true);
    setAccessToken(res.accessToken);
    return res.accessToken;
  };

  const handleLogout = async () => {
    await logout();
  };

  // Analytics derivations
  const democraciaComputed = useMemo(
    () => computeMeterReadings(readings, 'democracia'),
    [readings]
  );
  const oquendoComputed = useMemo(
    () => computeMeterReadings(readings, 'oquendo'),
    [readings]
  );

  const { startDate, endDate } = useMemo(
    () => getDateBoundsForPreset(readings, datePreset),
    [readings, datePreset]
  );

  const timeline = useMemo(
    () => buildDailyTimeline(democraciaComputed, oquendoComputed, startDate, endDate),
    [democraciaComputed, oquendoComputed, startDate, endDate]
  );

  const democraciaSummary = useMemo(
    () => summarizeMeterInPeriod(democraciaComputed, 'democracia', startDate, endDate),
    [democraciaComputed, startDate, endDate]
  );
  const oquendoSummary = useMemo(
    () => summarizeMeterInPeriod(oquendoComputed, 'oquendo', startDate, endDate),
    [oquendoComputed, startDate, endDate]
  );

  const billComparisons: BillComparison[] = useMemo(() => {
    const sorted = [...bills].sort((a, b) => b.endDate.localeCompare(a.endDate));
    return sorted.map((b) => compareBillWithReadings(b, democraciaComputed, oquendoComputed));
  }, [bills, democraciaComputed, oquendoComputed]);

  const latestBillComparison = billComparisons.length > 0 ? billComparisons[0] : null;

  const latestByMeter: Record<MeterId, MeterReading | null> = {
    democracia: democraciaSummary.latestReading,
    oquendo: oquendoSummary.latestReading,
  };

  const meterNames: MeterNames = useMemo(
    () => ({
      democracia: profile?.meter1Name || DEFAULT_METER1_NAME,
      oquendo: profile?.meter2Name || DEFAULT_METER2_NAME,
    }),
    [profile]
  );

  const combinedHistory = useMemo(() => {
    const list = [
      ...(historyFilter === 'all' || historyFilter === 'democracia' ? democraciaComputed : []),
      ...(historyFilter === 'all' || historyFilter === 'oquendo' ? oquendoComputed : []),
    ];
    const queryLower = historySearch.trim().toLowerCase();
    const filtered = queryLower
      ? list.filter(
          (r) =>
            r.date.includes(queryLower) ||
            r.notes.toLowerCase().includes(queryLower) ||
            meterNames[r.meterId].toLowerCase().includes(queryLower)
        )
      : list;
    return filtered.sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`));
  }, [democraciaComputed, oquendoComputed, historyFilter, historySearch, meterNames]);

  const exportBundle = useMemo(
    () => ({
      buildingName: profile?.buildingName || DEFAULT_BUILDING_NAME,
      meterNames,
      startDate,
      endDate,
      democraciaSummary,
      oquendoSummary,
      democraciaReadings: democraciaComputed,
      oquendoReadings: oquendoComputed,
      timeline,
      comparisons: billComparisons,
    }),
    [
      profile,
      meterNames,
      startDate,
      endDate,
      democraciaSummary,
      oquendoSummary,
      democraciaComputed,
      oquendoComputed,
      timeline,
      billComparisons,
    ]
  );

  const openNewReading = (meter: MeterId = 'democracia') => {
    setEditingReading(null);
    setReadingInitialMeter(meter);
    setReadingModalOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!confirmDelete) return;
    setIsDeleting(true);
    try {
      if (confirmDelete.type === 'reading') {
        await deleteReading(confirmDelete.id);
      } else {
        await deleteStateBill(confirmDelete.id);
      }
      setConfirmDelete(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSettingsSaving(true);
    setSettingsSavedMsg(null);
    setSettingsError(null);
    try {
      const numAlert = Number(settingsAlert.replace(',', '.')) || 0;
      const saved = await updateUserProfile(user.uid, {
        buildingName: settingsName,
        meter1Name: settingsMeter1,
        meter2Name: settingsMeter2,
        dailyAlertM3: numAlert,
      });
      setProfile(saved);
      setSettingsName(saved.buildingName);
      setSettingsMeter1(saved.meter1Name);
      setSettingsMeter2(saved.meter2Name);
      setSettingsAlert(String(saved.dailyAlertM3));
      setSettingsSavedMsg('Configuración guardada correctamente.');
    } catch (err) {
      setSettingsError(
        err instanceof Error ? err.message : 'No se pudo guardar la configuración.'
      );
    } finally {
      setSettingsSaving(false);
    }
  };

  const handleSeedDemo = async () => {
    if (!user || isSeeding) return;
    setIsSeeding(true);
    try {
      await seedSampleData(user.uid);
    } finally {
      setIsSeeding(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="text-sm font-medium text-slate-500">Iniciando AquaControl...</div>
      </div>
    );
  }

  // Signed-out login screen
  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-center px-4 py-10">
        <div className="max-w-xl w-full mx-auto bg-white border border-slate-200 rounded-3xl p-6 sm:p-10 space-y-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-sky-700 font-semibold text-sm">
              <Droplets className="w-5 h-5" />
              <span>AquaControl</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              Control de caudalímetros para Democracia y Hocquart
            </h1>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              Registra tus lecturas día a día o por semana desde tu iPhone, visualiza consumos reales al instante y audita las facturas del ente estatal con reportes en Excel, PDF y Google Slides.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 py-4 border-y border-slate-100 text-xs text-slate-600">
            <div>
              <div className="font-semibold text-slate-900">Dos frentes claros</div>
              <div className="mt-0.5">Calle Democracia y Calle Hocquart por separado y sumados.</div>
            </div>
            <div>
              <div className="font-semibold text-slate-900">Control al ente estatal</div>
              <div className="mt-0.5">Calcula la diferencia exacta en m³ y % por cada boleta.</div>
            </div>
            <div>
              <div className="font-semibold text-slate-900">Exportación directa</div>
              <div className="mt-0.5">Descarga Excel (.xlsx), PDF o crea un Google Slides.</div>
            </div>
          </div>

          <div className="space-y-3">
            <GoogleSignInButton
              onClick={handleLogin}
              disabled={isLoggingIn}
              label={isLoggingIn ? 'Conectando...' : 'Continuar con Google'}
            />
            {authError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                {authError}
              </div>
            )}
            <p className="text-xs text-slate-500">
              Tus lecturas se guardan de forma privada en la nube para que accedas desde tu iPhone y computadora.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const totalPeriodM3 = Number(
    (democraciaSummary.totalConsumptionM3 + oquendoSummary.totalConsumptionM3).toFixed(1)
  );
  const totalDailyAvg = Number(
    (democraciaSummary.avgDailyM3 + oquendoSummary.avgDailyM3).toFixed(2)
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-24 md:pb-12">
      {/* Desktop 3-Zone Top Bar Contract */}
      <header className="hidden md:block sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('resumen')}
            className="font-display text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 text-left"
          >
            AquaControl
          </button>

          {/* Zone 2: 4 clean single-line nav links */}
          <nav className="flex items-center gap-7 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => setActiveTab('resumen')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'resumen'
                  ? 'border-sky-600 text-slate-900 font-semibold'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              Resumen
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('estatal')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'estatal'
                  ? 'border-sky-600 text-slate-900 font-semibold'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              Ente Estatal
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('historial')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'historial'
                  ? 'border-sky-600 text-slate-900 font-semibold'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              Historial
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('config')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'config'
                  ? 'border-sky-600 text-slate-900 font-semibold'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              Configuración
            </button>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => openNewReading('democracia')}
              className="px-4 py-2.5 bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Nueva lectura
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Compact Top Bar (<= 52px) */}
      <header className="md:hidden sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 h-[52px] flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setActiveTab('resumen')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 truncate"
        >
          AquaControl
        </button>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            className="min-h-[44px] px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Exportar
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('config')}
            aria-label="Configuración"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100"
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-5 sm:pt-7 space-y-6">
        {dataError && (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-sm text-red-800">
            No se pudieron cargar algunos datos: {dataError}
          </div>
        )}

        {/* RESUMEN TAB */}
        {activeTab === 'resumen' && (
          <>
            {/* Workspace Toolbar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                  {profile?.buildingName || 'Edificio Democracia & Hocquart'}
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  Período visible: {formatDisplayDate(startDate)} al {formatDisplayDate(endDate)}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="inline-flex items-center p-1 bg-slate-200/70 rounded-xl">
                  {(
                    [
                      { id: '7d', label: '7 días' },
                      { id: '30d', label: '30 días' },
                      { id: '90d', label: '90 días' },
                      { id: 'all', label: 'Todo' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setDatePreset(opt.id)}
                      className={`px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                        datePreset === opt.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setExportModalOpen(true)}
                  className="hidden md:inline-flex items-center gap-2 px-4 py-2 min-h-[40px] bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0"
                >
                  <Download className="w-4 h-4" />
                  Exportar Excel / PDF / Slides
                </button>
              </div>
            </div>

            {/* Empty State when no readings */}
            {!dataLoading && readings.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-10 text-center space-y-4">
                <div className="w-12 h-12 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center mx-auto">
                  <Droplets className="w-6 h-6" />
                </div>
                <div className="max-w-md mx-auto space-y-1.5">
                  <h2 className="text-xl font-bold text-slate-900">
                    Comienza cargando la primera lectura
                  </h2>
                  <p className="text-sm text-slate-600">
                    Ingresa el valor actual del caudalímetro de Calle Democracia y Calle Hocquart. Puedes cargar datos día a día o cuando pases a controlarlos.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => openNewReading('democracia')}
                    className="w-full sm:w-auto px-5 py-3 bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2"
                  >
                    <Plus className="w-4 h-4" />
                    Cargar primera lectura
                  </button>
                  <button
                    type="button"
                    onClick={handleSeedDemo}
                    disabled={isSeeding}
                    className="w-full sm:w-auto px-5 py-3 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-semibold rounded-xl disabled:opacity-60"
                  >
                    {isSeeding ? 'Cargando ejemplo...' : 'Probar con datos de ejemplo'}
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* 4-Column KPI Strip */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                  <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
                    <div className="text-xs font-medium text-slate-500">Consumo total período</div>
                    <div className="mt-1.5 font-mono text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                      {totalPeriodM3.toFixed(1)} <span className="text-sm font-normal text-slate-500">m³</span>
                    </div>
                    <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
                      Promedio {totalDailyAvg.toFixed(1)} m³/día
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-sky-700 truncate">{meterNames.democracia}</span>
                      <button
                        type="button"
                        onClick={() => openNewReading('democracia')}
                        className="text-xs font-semibold text-sky-700 hover:underline shrink-0"
                      >
                        + Cargar
                      </button>
                    </div>
                    <div className="mt-1.5 font-mono text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                      {democraciaSummary.totalConsumptionM3.toFixed(1)}{' '}
                      <span className="text-sm font-normal text-slate-500">m³</span>
                    </div>
                    <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
                      {democraciaSummary.avgDailyM3.toFixed(1)} m³/día ·{' '}
                      {democraciaSummary.latestReading
                        ? `Reloj ${democraciaSummary.latestReading.valueM3.toFixed(1)}`
                        : 'Sin lecturas'}
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-teal-700 truncate">{meterNames.oquendo}</span>
                      <button
                        type="button"
                        onClick={() => openNewReading('oquendo')}
                        className="text-xs font-semibold text-teal-700 hover:underline shrink-0"
                      >
                        + Cargar
                      </button>
                    </div>
                    <div className="mt-1.5 font-mono text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums">
                      {oquendoSummary.totalConsumptionM3.toFixed(1)}{' '}
                      <span className="text-sm font-normal text-slate-500">m³</span>
                    </div>
                    <div className="mt-1.5 text-xs text-slate-500 font-mono tabular-nums">
                      {oquendoSummary.avgDailyM3.toFixed(1)} m³/día ·{' '}
                      {oquendoSummary.latestReading
                        ? `Reloj ${oquendoSummary.latestReading.valueM3.toFixed(1)}`
                        : 'Sin lecturas'}
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-500">Vs. Ente Estatal</span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('estatal')}
                        className="text-xs font-semibold text-slate-700 hover:underline"
                      >
                        Comparar
                      </button>
                    </div>
                    {latestBillComparison ? (
                      <>
                        <div
                          className={`mt-1.5 font-mono text-2xl sm:text-3xl font-bold tabular-nums ${
                            latestBillComparison.differenceM3 > 0
                              ? 'text-amber-700'
                              : 'text-slate-900'
                          }`}
                        >
                          {latestBillComparison.differenceM3 >= 0 ? '+' : ''}
                          {latestBillComparison.differenceM3.toFixed(1)}{' '}
                          <span className="text-sm font-normal text-slate-500">m³</span>
                        </div>
                        <div className="mt-1.5 text-xs text-slate-500 truncate">
                          {latestBillComparison.differencePct !== null
                            ? `${latestBillComparison.differencePct > 0 ? '+' : ''}${latestBillComparison.differencePct}% · `
                            : ''}
                          {latestBillComparison.bill.periodLabel}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="mt-1.5 font-mono text-2xl sm:text-3xl font-bold text-slate-400 tabular-nums">
                          —
                        </div>
                        <div className="mt-1.5 text-xs text-slate-500">
                          Sin boleta cargada
                        </div>
                      </>
                    )}
                  </div>
                </div>

                {/* Primary Visual Anchor: Charts */}
                <ConsumptionCharts
                  timeline={timeline}
                  democraciaSummary={democraciaSummary}
                  oquendoSummary={oquendoSummary}
                  meterNames={meterNames}
                  latestBillComparison={latestBillComparison}
                  dailyAlertM3={profile?.dailyAlertM3 ?? 25}
                  onGoToBills={() => setActiveTab('estatal')}
                />

                {/* Recent Readings Preview */}
                <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                  <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
                    <div>
                      <h2 className="text-base font-bold text-slate-900">Últimas lecturas</h2>
                      <p className="text-xs text-slate-500">
                        Control cronológico de ambos caudalímetros
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('historial')}
                      className="text-xs font-semibold text-sky-700 hover:text-sky-800 whitespace-nowrap"
                    >
                      Ver historial completo
                    </button>
                  </div>

                  <div className="divide-y divide-slate-100">
                    {combinedHistory.slice(0, 5).map((r) => (
                      <div
                        key={r.id}
                        className="px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                            <span
                              className={
                                r.meterId === 'democracia' ? 'text-sky-700' : 'text-teal-700'
                              }
                            >
                              {meterNames[r.meterId]}
                            </span>
                          </div>
                          <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                            {formatDisplayDate(r.date)} · {r.time}
                            {r.notes ? ` · ${r.notes}` : ''}
                          </div>
                        </div>

                        <div className="text-right shrink-0 font-mono tabular-nums">
                          <div className="text-sm font-bold text-slate-900">
                            {r.valueM3.toFixed(1)} m³
                          </div>
                          <div className="text-xs text-slate-500">
                            {r.isAnomaly
                              ? 'Revisar valor'
                              : r.deltaM3 !== null
                                ? `+${r.deltaM3.toFixed(1)} m³ (${r.dailyRateM3?.toFixed(1)}/d)`
                                : 'Lectura inicial'}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </>
            )}
          </>
        )}

        {/* ENTE ESTATAL TAB */}
        {activeTab === 'estatal' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">
                  Comparativa vs. Ente Estatal
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  Registra lo que factura o mide el ente estatal y compáralo automáticamente con tus caudalímetros
                </p>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setExportModalOpen(true)}
                  className="hidden sm:inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-xl"
                >
                  <Download className="w-4 h-4" />
                  Exportar informe
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingBill(null);
                    setBillModalOpen(true);
                  }}
                  className="px-4 py-2.5 min-h-[44px] bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  Cargar boleta estatal
                </button>
              </div>
            </div>

            {billComparisons.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center mx-auto">
                  <Scale className="w-6 h-6" />
                </div>
                <h2 className="text-lg font-bold text-slate-900">
                  Aún no cargaste períodos del ente estatal
                </h2>
                <p className="text-sm text-slate-600 max-w-md mx-auto">
                  Ingresa las fechas y los m³ facturados de tu última boleta para obtener el cálculo exacto de diferencia frente a tus lecturas de Democracia y Hocquart.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setEditingBill(null);
                    setBillModalOpen(true);
                  }}
                  className="px-5 py-2.5 bg-slate-900 text-white text-sm font-semibold rounded-xl hover:bg-slate-800"
                >
                  Cargar primera boleta
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {billComparisons.map((comp) => {
                  const maxBar = Math.max(1, comp.bill.billedM3, comp.measuredM3);
                  const ownPct = Math.round((comp.measuredM3 / maxBar) * 100);
                  const statePct = Math.round((comp.bill.billedM3 / maxBar) * 100);
                  const scopeText =
                    comp.bill.scope === 'democracia'
                      ? meterNames.democracia
                      : comp.bill.scope === 'oquendo'
                        ? meterNames.oquendo
                        : 'Ambas calles (Total)';

                  return (
                    <article
                      key={comp.bill.id}
                      className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="text-base font-bold text-slate-900">
                            {comp.bill.periodLabel}
                          </h3>
                          <div className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                            {formatDisplayDate(comp.bill.startDate)} al{' '}
                            {formatDisplayDate(comp.bill.endDate)} · {scopeText}
                            {comp.bill.referenceCode ? ` · Ref: ${comp.bill.referenceCode}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingBill(comp.bill);
                              setBillModalOpen(true);
                            }}
                            aria-label="Editar boleta"
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmDelete({
                                type: 'bill',
                                id: comp.bill.id,
                                label: comp.bill.periodLabel,
                              })
                            }
                            aria-label="Eliminar boleta"
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="space-y-2.5">
                        <div>
                          <div className="flex justify-between text-xs mb-1">
                            <span className="text-slate-600 font-medium">Medido por vos</span>
                            <span className="font-mono font-bold text-slate-900 tabular-nums">
                              {comp.measuredM3.toFixed(1)} m³
                            </span>
                          </div>
                          <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              style={{ width: `${ownPct}%` }}
                              className="h-full bg-sky-600 rounded-full"
                            />
                          </div>
                        </div>

                        <div>
                          <div className="flex justify-between text-xs mb-1">
                            <span className="text-slate-600 font-medium">Ente Estatal</span>
                            <span className="font-mono font-bold text-slate-900 tabular-nums">
                              {comp.bill.billedM3.toFixed(1)} m³
                            </span>
                          </div>
                          <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              style={{ width: `${statePct}%` }}
                              className={`h-full rounded-full ${
                                comp.status === 'overbilled' ? 'bg-amber-600' : 'bg-slate-600'
                              }`}
                            />
                          </div>
                        </div>
                      </div>

                      <div
                        className={`p-3 rounded-xl border text-xs ${
                          comp.status === 'overbilled'
                            ? 'bg-amber-50 border-amber-200 text-amber-900'
                            : comp.status === 'underbilled'
                              ? 'bg-sky-50 border-sky-200 text-sky-900'
                              : 'bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                      >
                        <div className="flex items-center justify-between font-bold font-mono tabular-nums">
                          <span>
                            {comp.status === 'overbilled'
                              ? 'Excedente facturado'
                              : comp.status === 'underbilled'
                                ? 'Diferencia a favor'
                                : comp.status === 'insufficient'
                                  ? 'Sin lecturas en esas fechas'
                                  : 'Medición alineada'}
                          </span>
                          <span>
                            {comp.differenceM3 >= 0 ? '+' : ''}
                            {comp.differenceM3.toFixed(1)} m³{' '}
                            {comp.differencePct !== null
                              ? `(${comp.differencePct > 0 ? '+' : ''}${comp.differencePct}%)`
                              : ''}
                          </span>
                        </div>
                        <div className="mt-1 opacity-85">
                          Cobertura: {comp.coveredDays}/{comp.totalDays} días
                          {comp.bill.scope === 'total' &&
                            ` · ${meterNames.democracia} ${comp.democraciaM3.toFixed(1)} m³ / ${meterNames.oquendo} ${comp.oquendoM3.toFixed(1)} m³`}
                        </div>
                        {comp.bill.notes && (
                          <div className="mt-1.5 pt-1.5 border-t border-black/10 text-slate-700">
                            {comp.bill.notes}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* HISTORIAL TAB */}
        {activeTab === 'historial' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">Historial de lecturas</h1>
                <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                  {combinedHistory.length} registros totales con consumo por intervalo y promedio diario
                </p>
              </div>
              <button
                type="button"
                onClick={() => openNewReading(historyFilter === 'oquendo' ? 'oquendo' : 'democracia')}
                className="px-4 py-2.5 min-h-[44px] bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2"
              >
                <Plus className="w-4 h-4" />
                Nueva lectura
              </button>
            </div>

            {/* Filter & Search bar */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="inline-flex items-center p-1 bg-slate-200/70 rounded-xl self-start">
                {(
                  [
                    { id: 'all', label: 'Ambos medidores' },
                    { id: 'democracia', label: meterNames.democracia },
                    { id: 'oquendo', label: meterNames.oquendo },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setHistoryFilter(f.id)}
                    className={`px-3.5 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                      historyFilter === f.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <input
                type="search"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Buscar por fecha (YYYY-MM-DD) o nota..."
                className="w-full sm:w-72 h-10 px-3.5 text-sm bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>

            {combinedHistory.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-sm text-slate-500">
                No hay lecturas que coincidan con el filtro actual.
              </div>
            ) : (
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                {/* Desktop high-density table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-semibold text-slate-600">
                        <th className="py-3 px-4">Fecha y hora</th>
                        <th className="py-3 px-4">Caudalímetro</th>
                        <th className="py-3 px-4 text-right">Lectura (m³)</th>
                        <th className="py-3 px-4 text-right">Consumo intervalo</th>
                        <th className="py-3 px-4 text-right">Días</th>
                        <th className="py-3 px-4 text-right">Promedio diario</th>
                        <th className="py-3 px-4">Observaciones</th>
                        <th className="py-3 px-4 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {combinedHistory.map((r) => (
                        <tr key={r.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-700 whitespace-nowrap">
                            {formatDisplayDate(r.date)} · {r.time}
                          </td>
                          <td className="py-3 px-4 font-semibold whitespace-nowrap">
                            <span
                              className={
                                r.meterId === 'democracia' ? 'text-sky-700' : 'text-teal-700'
                              }
                            >
                              {meterNames[r.meterId]}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-slate-900">
                            {r.valueM3.toFixed(2)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">
                            {r.isAnomaly ? (
                              <span className="text-red-600 font-semibold">Menor a anterior</span>
                            ) : r.deltaM3 !== null ? (
                              <span className="text-slate-900 font-semibold">
                                +{r.deltaM3.toFixed(2)} m³
                              </span>
                            ) : (
                              <span className="text-slate-400">Inicial</span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                            {r.daysSincePrev !== null ? `${r.daysSincePrev} d` : '—'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                            {r.dailyRateM3 !== null && !r.isAnomaly
                              ? `${r.dailyRateM3.toFixed(2)} m³/d`
                              : '—'}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-500 max-w-xs truncate">
                            {r.notes || '—'}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingReading(r);
                                setReadingModalOpen(true);
                              }}
                              aria-label="Editar lectura"
                              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDelete({
                                  type: 'reading',
                                  id: r.id,
                                  label: `${meterNames[r.meterId]} (${formatDisplayDate(r.date)})`,
                                })
                              }
                              aria-label="Eliminar lectura"
                              className="p-2 rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Mobile interactive tap rows */}
                <div className="md:hidden divide-y divide-slate-100">
                  {combinedHistory.map((r) => (
                    <div key={r.id} className="p-4 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900">
                          <span
                            className={
                              r.meterId === 'democracia' ? 'text-sky-700' : 'text-teal-700'
                            }
                          >
                            {meterNames[r.meterId]}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                          {formatDisplayDate(r.date)} · {r.time}
                        </div>
                        {r.notes && (
                          <div className="text-xs text-slate-600 mt-1 truncate">{r.notes}</div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right font-mono tabular-nums">
                          <div className="text-sm font-bold text-slate-900">
                            {r.valueM3.toFixed(1)} m³
                          </div>
                          <div className="text-xs text-slate-500">
                            {r.isAnomaly
                              ? 'Revisar'
                              : r.deltaM3 !== null
                                ? `+${r.deltaM3.toFixed(1)} · ${r.dailyRateM3?.toFixed(1)}/d`
                                : 'Inicial'}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setEditingReading(r);
                            setReadingModalOpen(true);
                          }}
                          aria-label="Editar lectura"
                          className="min-h-[44px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDelete({
                              type: 'reading',
                              id: r.id,
                              label: `${meterNames[r.meterId]} (${formatDisplayDate(r.date)})`,
                            })
                          }
                          aria-label="Eliminar lectura"
                          className="min-h-[44px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:text-red-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* CONFIGURACION TAB */}
        {activeTab === 'config' && (
          <div className="max-w-2xl space-y-6">
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Configuración del edificio</h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                Personaliza el nombre que aparece en los reportes PDF, Excel y Google Slides
              </p>
            </div>

            <form
              onSubmit={handleSaveSettings}
              className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4"
            >
              <div>
                <label
                  htmlFor="building-name"
                  className="block text-xs font-semibold text-slate-600 mb-1.5"
                >
                  Nombre o dirección del edificio
                </label>
                <input
                  id="building-name"
                  type="text"
                  maxLength={100}
                  value={settingsName}
                  onChange={(e) => setSettingsName(e.target.value)}
                  placeholder="Ej. Edificio Democracia & Hocquart"
                  className="w-full h-11 px-3.5 text-sm text-slate-900 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="meter1-name"
                    className="block text-xs font-semibold text-sky-700 mb-1.5"
                  >
                    Nombre del medidor 1
                  </label>
                  <input
                    id="meter1-name"
                    type="text"
                    maxLength={60}
                    value={settingsMeter1}
                    onChange={(e) => setSettingsMeter1(e.target.value)}
                    placeholder="Ej. Calle Democracia"
                    className="w-full h-11 px-3.5 text-sm text-slate-900 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="meter2-name"
                    className="block text-xs font-semibold text-teal-700 mb-1.5"
                  >
                    Nombre del medidor 2
                  </label>
                  <input
                    id="meter2-name"
                    type="text"
                    maxLength={60}
                    value={settingsMeter2}
                    onChange={(e) => setSettingsMeter2(e.target.value)}
                    placeholder="Ej. Calle Hocquart"
                    className="w-full h-11 px-3.5 text-sm text-slate-900 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="daily-alert"
                  className="block text-xs font-semibold text-slate-600 mb-1.5"
                >
                  Referencia de consumo diario esperado (m³/día)
                </label>
                <input
                  id="daily-alert"
                  type="text"
                  inputMode="decimal"
                  value={settingsAlert}
                  onChange={(e) => setSettingsAlert(e.target.value)}
                  className="w-full h-11 px-3.5 text-sm font-mono tabular-nums text-slate-900 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-600"
                />
              </div>

              {settingsError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                  {settingsError}
                </div>
              )}

              {settingsSavedMsg && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium">
                  {settingsSavedMsg}
                </div>
              )}

              <button
                type="submit"
                disabled={settingsSaving}
                className="px-5 py-2.5 min-h-[44px] bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-semibold rounded-xl"
              >
                {settingsSaving ? 'Guardando...' : 'Guardar configuración'}
              </button>
            </form>

            {/* Google Account & Slides integration status */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    Cuenta conectada: {user.email}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {accessToken
                      ? 'Google Slides conectado en esta sesión'
                      : 'Para exportar a Google Slides, autoriza la conexión al momento de exportar'}
                  </div>
                </div>
                {!accessToken && (
                  <button
                    type="button"
                    onClick={handleConnectSlides}
                    className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-xl hover:bg-slate-800 whitespace-nowrap"
                  >
                    Conectar Google Slides
                  </button>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  Tip para iPhone: en Safari toca Compartir y luego “Agregar a inicio”.
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 hover:text-red-700 px-3 py-2 rounded-lg hover:bg-red-50"
                >
                  <LogOut className="w-4 h-4" />
                  Cerrar sesión
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Mobile Fixed Thumb-Zone Bottom Bar (<= 64px) */}
      <nav
        aria-label="Navegación principal móvil"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-4 items-center h-16">
          <button
            type="button"
            onClick={() => setActiveTab('resumen')}
            className={`h-full flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
              activeTab === 'resumen' ? 'text-sky-600 font-semibold' : 'text-slate-500'
            }`}
          >
            <BarChart3 className="w-5 h-5" />
            <span>Resumen</span>
          </button>

          <button
            type="button"
            onClick={() => openNewReading('democracia')}
            className="h-full flex flex-col items-center justify-center gap-1 text-[11px] font-semibold text-sky-700"
          >
            <Plus className="w-5 h-5" />
            <span>Cargar</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('estatal')}
            className={`h-full flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
              activeTab === 'estatal' ? 'text-sky-600 font-semibold' : 'text-slate-500'
            }`}
          >
            <FileCheck2 className="w-5 h-5" />
            <span>Estatal</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('historial')}
            className={`h-full flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${
              activeTab === 'historial' ? 'text-sky-600 font-semibold' : 'text-slate-500'
            }`}
          >
            <History className="w-5 h-5" />
            <span>Historial</span>
          </button>
        </div>
      </nav>

      {/* Modals */}
      <ReadingModal
        isOpen={readingModalOpen}
        onClose={() => {
          setReadingModalOpen(false);
          setEditingReading(null);
        }}
        onSave={async (data, existingId) => {
          if (!user) return;
          await saveReading(user.uid, data, existingId);
        }}
        initialMeterId={readingInitialMeter}
        editingReading={editingReading}
        latestByMeter={latestByMeter}
        meterNames={meterNames}
      />

      <BillModal
        isOpen={billModalOpen}
        onClose={() => {
          setBillModalOpen(false);
          setEditingBill(null);
        }}
        onSave={async (data, existingId) => {
          if (!user) return;
          await saveStateBill(user.uid, data, existingId);
        }}
        editingBill={editingBill}
        democraciaComputed={democraciaComputed}
        oquendoComputed={oquendoComputed}
        meterNames={meterNames}
      />

      <ExportModal
        isOpen={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        bundle={exportBundle}
        accessToken={accessToken}
        onConnectSlides={handleConnectSlides}
      />

      {/* In-app Delete Confirmation Dialog */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div
            className="max-w-sm w-full bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
            role="dialog"
            aria-modal="true"
          >
            <h3 className="text-base font-bold text-slate-900">¿Eliminar este registro?</h3>
            <p className="text-xs text-slate-600">
              Se eliminará permanentemente <span className="font-semibold">{confirmDelete.label}</span> y se recalcularán los consumos.
            </p>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                disabled={isDeleting}
                className="flex-1 h-11 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="flex-1 h-11 rounded-xl bg-red-600 hover:bg-red-700 text-xs font-semibold text-white disabled:opacity-60"
              >
                {isDeleting ? 'Eliminando...' : 'Eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
