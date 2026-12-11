import { useState } from 'react';
import { BillComparison, DailyPoint, MeterNames, MeterSummary } from '../types';
import { formatDisplayDate } from '../utils/waterAnalytics';

interface ConsumptionChartsProps {
  timeline: DailyPoint[];
  democraciaSummary: MeterSummary;
  oquendoSummary: MeterSummary;
  meterNames: MeterNames;
  latestBillComparison: BillComparison | null;
  dailyAlertM3: number;
  onGoToBills: () => void;
}

export function ConsumptionCharts({
  timeline,
  democraciaSummary,
  oquendoSummary,
  meterNames,
  latestBillComparison,
  dailyAlertM3,
  onGoToBills,
}: ConsumptionChartsProps) {
  const [chartMode, setChartMode] = useState<'stacked' | 'grouped'>('stacked');
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  // Downsample visually if timeline > 45 days (group into 2-day or weekly buckets) so mobile & desktop stay super crisp
  const displayPoints: DailyPoint[] = (() => {
    if (timeline.length <= 36) return timeline;
    const bucketSize = Math.ceil(timeline.length / 30);
    const buckets: DailyPoint[] = [];
    for (let i = 0; i < timeline.length; i += bucketSize) {
      const slice = timeline.slice(i, i + bucketSize);
      const demAvg = slice.reduce((acc, p) => acc + p.democraciaM3, 0) / slice.length;
      const oquAvg = slice.reduce((acc, p) => acc + p.oquendoM3, 0) / slice.length;
      buckets.push({
        date: slice[0].date,
        label: slice[0].label,
        democraciaM3: Number(demAvg.toFixed(2)),
        oquendoM3: Number(oquAvg.toFixed(2)),
        totalM3: Number((demAvg + oquAvg).toFixed(2)),
        hasDemocraciaData: slice.some((s) => s.hasDemocraciaData),
        hasOquendoData: slice.some((s) => s.hasOquendoData),
      });
    }
    return buckets;
  })();

  const hasChartData = displayPoints.some((p) => p.totalM3 > 0);
  const stateDailyAvg =
    latestBillComparison && latestBillComparison.totalDays > 0
      ? Number((latestBillComparison.bill.billedM3 / latestBillComparison.totalDays).toFixed(2))
      : null;

  const rawMax = Math.max(
    1,
    ...(chartMode === 'stacked'
      ? displayPoints.map((p) => p.totalM3)
      : displayPoints.map((p) => Math.max(p.democraciaM3, p.oquendoM3))),
    stateDailyAvg ?? 0,
    dailyAlertM3 > 0 ? dailyAlertM3 : 0
  );
  const yMax = Math.ceil(rawMax * 1.15);

  const svgW = 760;
  const svgH = 260;
  const padL = 44;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;

  const activePoint =
    activeIndex !== null && displayPoints[activeIndex]
      ? displayPoints[activeIndex]
      : displayPoints.length > 0
        ? displayPoints[displayPoints.length - 1]
        : null;

  const totalPeriodM3 = Number(
    (democraciaSummary.totalConsumptionM3 + oquendoSummary.totalConsumptionM3).toFixed(1)
  );
  const demShare =
    totalPeriodM3 > 0
      ? Math.round((democraciaSummary.totalConsumptionM3 / totalPeriodM3) * 100)
      : 50;
  const oquShare = totalPeriodM3 > 0 ? 100 - demShare : 50;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* Main Chart Card (8 cols) */}
      <section className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 flex flex-col justify-between">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Consumo diario estimado (m³/día)
            </h2>
            <p className="text-xs sm:text-sm text-slate-500">
              Prorrateado entre lecturas para comparar días con igual criterio
            </p>
          </div>
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-xl self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setChartMode('stacked')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                chartMode === 'stacked'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Total apilado
            </button>
            <button
              type="button"
              onClick={() => setChartMode('grouped')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                chartMode === 'grouped'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Por calle
            </button>
          </div>
        </div>

        {/* Active day readout strip */}
        {hasChartData && activePoint ? (
          <div className="flex flex-wrap items-center justify-between gap-3 py-2.5 px-3.5 mb-3 bg-slate-50 border border-slate-200/80 rounded-xl text-xs">
            <div className="font-semibold text-slate-700 font-mono tabular-nums">
              {formatDisplayDate(activePoint.date)}
            </div>
            <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
              <span className="inline-flex items-center gap-1.5 text-sky-700 font-semibold">
                <span className="w-2.5 h-2.5 rounded-xs bg-sky-600 inline-block" />
                {meterNames.democracia}: {activePoint.democraciaM3.toFixed(1)} m³
              </span>
              <span className="inline-flex items-center gap-1.5 text-teal-700 font-semibold">
                <span className="w-2.5 h-2.5 rounded-xs bg-teal-600 inline-block" />
                {meterNames.oquendo}: {activePoint.oquendoM3.toFixed(1)} m³
              </span>
              <span className="text-slate-900 font-bold">
                Total: {activePoint.totalM3.toFixed(1)} m³
              </span>
            </div>
          </div>
        ) : null}

        {!hasChartData ? (
          <div className="h-60 flex flex-col items-center justify-center text-center px-4 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
            <p className="text-sm font-semibold text-slate-700">
              Necesitas al menos 2 lecturas en una calle para graficar consumos
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-md">
              Carga la lectura inicial y una segunda lectura en días posteriores para visualizar automáticamente el consumo diario.
            </p>
          </div>
        ) : (
          <div className="w-full overflow-hidden">
            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="w-full h-56 sm:h-64 select-none touch-pan-y"
              role="img"
              aria-label="Gráfica de consumo diario de agua en calles Democracia y Hocquart"
            >
              {/* Y axis horizontal grid */}
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = padT + plotH - plotH * ratio;
                const val = (yMax * ratio).toFixed(yMax >= 20 ? 0 : 1);
                return (
                  <g key={ratio}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={svgW - padR}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeWidth="1"
                    />
                    <text
                      x={padL - 8}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-400 text-[11px] font-mono"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {/* State utility daily average reference line */}
              {stateDailyAvg !== null && stateDailyAvg > 0 && stateDailyAvg <= yMax && (
                <g>
                  <line
                    x1={padL}
                    y1={padT + plotH - (stateDailyAvg / yMax) * plotH}
                    x2={svgW - padR}
                    y2={padT + plotH - (stateDailyAvg / yMax) * plotH}
                    stroke="#D97706"
                    strokeWidth="1.75"
                    strokeDasharray="6 4"
                  />
                  <text
                    x={svgW - padR}
                    y={padT + plotH - (stateDailyAvg / yMax) * plotH - 5}
                    textAnchor="end"
                    className="fill-amber-700 text-[10px] font-semibold"
                  >
                    Ente Estatal: {stateDailyAvg} m³/día
                  </text>
                </g>
              )}

              {/* Bars */}
              {displayPoints.map((pt, idx) => {
                const slotW = plotW / displayPoints.length;
                const xCenter = padL + idx * slotW + slotW / 2;
                const isSelected = activeIndex === idx;
                const labelStep = Math.max(1, Math.ceil(displayPoints.length / 8));
                const showLabel = idx % labelStep === 0 || idx === displayPoints.length - 1;

                if (chartMode === 'stacked') {
                  const barW = Math.max(6, Math.min(26, slotW * 0.62));
                  const demH = (pt.democraciaM3 / yMax) * plotH;
                  const oquH = (pt.oquendoM3 / yMax) * plotH;
                  const baseY = padT + plotH;
                  return (
                    <g
                      key={pt.date}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => setActiveIndex(idx)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={padL + idx * slotW}
                        y={padT}
                        width={slotW}
                        height={plotH}
                        fill={isSelected ? 'rgba(2, 132, 199, 0.06)' : 'transparent'}
                      />
                      {demH > 0 && (
                        <rect
                          x={xCenter - barW / 2}
                          y={baseY - demH}
                          width={barW}
                          height={demH}
                          rx={oquH > 0 ? 0 : 3}
                          fill={isSelected ? '#0369A1' : '#0284C7'}
                        />
                      )}
                      {oquH > 0 && (
                        <rect
                          x={xCenter - barW / 2}
                          y={baseY - demH - oquH}
                          width={barW}
                          height={oquH}
                          rx={3}
                          fill={isSelected ? '#0F766E' : '#0D9488'}
                        />
                      )}
                      {showLabel && (
                        <text
                          x={xCenter}
                          y={svgH - 10}
                          textAnchor="middle"
                          className="fill-slate-500 text-[10px] font-mono"
                        >
                          {pt.label}
                        </text>
                      )}
                    </g>
                  );
                }

                // Grouped side-by-side
                const pairW = Math.max(8, Math.min(28, slotW * 0.72));
                const singleW = Math.max(3, pairW / 2 - 1);
                const demH = (pt.democraciaM3 / yMax) * plotH;
                const oquH = (pt.oquendoM3 / yMax) * plotH;
                const baseY = padT + plotH;

                return (
                  <g
                    key={pt.date}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => setActiveIndex(idx)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={padL + idx * slotW}
                      y={padT}
                      width={slotW}
                      height={plotH}
                      fill={isSelected ? 'rgba(2, 132, 199, 0.06)' : 'transparent'}
                    />
                    {demH > 0 && (
                      <rect
                        x={xCenter - singleW - 1}
                        y={baseY - demH}
                        width={singleW}
                        height={demH}
                        rx={2}
                        fill="#0284C7"
                      />
                    )}
                    {oquH > 0 && (
                      <rect
                        x={xCenter + 1}
                        y={baseY - oquH}
                        width={singleW}
                        height={oquH}
                        rx={2}
                        fill="#0D9488"
                      />
                    )}
                    {showLabel && (
                      <text
                        x={xCenter}
                        y={svgH - 10}
                        textAnchor="middle"
                        className="fill-slate-500 text-[10px] font-mono"
                      >
                        {pt.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        )}

        {/* Clean legend */}
        <div className="flex flex-wrap items-center gap-5 pt-3 border-t border-slate-100 text-xs text-slate-600">
          <span className="inline-flex items-center gap-2">
            <span className="w-3 h-3 rounded-xs bg-sky-600 inline-block" />
            {meterNames.democracia}
          </span>
          <span className="inline-flex items-center gap-2">
            <span className="w-3 h-3 rounded-xs bg-teal-600 inline-block" />
            {meterNames.oquendo}
          </span>
          {stateDailyAvg !== null && (
            <span className="inline-flex items-center gap-2 text-amber-700 font-medium">
              <span className="w-4 border-t-2 border-dashed border-amber-600 inline-block" />
              Promedio Ente Estatal
            </span>
          )}
        </div>
      </section>

      {/* Right Column: At-a-glance Street Split & State Utility Comparison (4 cols) */}
      <section className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 flex flex-col justify-between gap-6">
        {/* Street Split */}
        <div>
          <h3 className="text-base font-bold text-slate-900">Participación por calle</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Distribución del consumo en el período
          </p>

          <div className="mt-4 h-4 w-full rounded-full overflow-hidden bg-slate-100 flex">
            <div
              style={{ width: `${demShare}%` }}
              className="bg-sky-600 transition-all duration-300"
              title={`${meterNames.democracia} ${demShare}%`}
            />
            <div
              style={{ width: `${oquShare}%` }}
              className="bg-teal-600 transition-all duration-300"
              title={`${meterNames.oquendo} ${oquShare}%`}
            />
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3 text-xs">
            <div>
              <div className="text-slate-500 truncate">{meterNames.democracia}</div>
              <div className="font-mono font-bold text-slate-900 text-sm tabular-nums mt-0.5">
                {democraciaSummary.totalConsumptionM3.toFixed(1)} m³ ({demShare}%)
              </div>
            </div>
            <div className="text-right">
              <div className="text-slate-500 truncate">{meterNames.oquendo}</div>
              <div className="font-mono font-bold text-slate-900 text-sm tabular-nums mt-0.5">
                {oquendoSummary.totalConsumptionM3.toFixed(1)} m³ ({oquShare}%)
              </div>
            </div>
          </div>
        </div>

        <hr className="border-slate-100" />

        {/* State Utility Discrepancy At-a-Glance */}
        <div className="flex-1 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900">Control vs. Ente Estatal</h3>
              <button
                type="button"
                onClick={onGoToBills}
                className="text-xs font-semibold text-sky-700 hover:text-sky-800 whitespace-nowrap"
              >
                Ver detalle
              </button>
            </div>

            {latestBillComparison ? (
              <div className="mt-3 space-y-3">
                <div className="text-xs text-slate-500">
                  {latestBillComparison.bill.periodLabel} ·{' '}
                  {formatDisplayDate(latestBillComparison.bill.startDate)} al{' '}
                  {formatDisplayDate(latestBillComparison.bill.endDate)}
                </div>

                {/* Comparison Bars */}
                {(() => {
                  const maxCompare = Math.max(
                    1,
                    latestBillComparison.bill.billedM3,
                    latestBillComparison.measuredM3
                  );
                  const stateW = Math.round((latestBillComparison.bill.billedM3 / maxCompare) * 100);
                  const ownW = Math.round((latestBillComparison.measuredM3 / maxCompare) * 100);
                  return (
                    <div className="space-y-2.5">
                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-slate-600 font-medium">Tus caudalímetros</span>
                          <span className="font-mono font-bold text-slate-900 tabular-nums">
                            {latestBillComparison.measuredM3.toFixed(1)} m³
                          </span>
                        </div>
                        <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            style={{ width: `${ownW}%` }}
                            className="h-full bg-sky-600 rounded-full"
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-slate-600 font-medium">Ente Estatal</span>
                          <span className="font-mono font-bold text-slate-900 tabular-nums">
                            {latestBillComparison.bill.billedM3.toFixed(1)} m³
                          </span>
                        </div>
                        <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            style={{ width: `${stateW}%` }}
                            className={`h-full rounded-full ${
                              latestBillComparison.status === 'overbilled'
                                ? 'bg-amber-600'
                                : 'bg-slate-600'
                            }`}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Discrepancy verdict */}
                <div
                  className={`p-3 rounded-xl border text-xs ${
                    latestBillComparison.status === 'overbilled'
                      ? 'bg-amber-50 border-amber-200 text-amber-900'
                      : latestBillComparison.status === 'underbilled'
                        ? 'bg-sky-50 border-sky-200 text-sky-900'
                        : 'bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  <div className="font-semibold">
                    {latestBillComparison.status === 'insufficient'
                      ? 'Sin cobertura suficiente en esas fechas'
                      : latestBillComparison.differenceM3 > 0
                        ? `Diferencia a reclamar: +${latestBillComparison.differenceM3.toFixed(1)} m³`
                        : `Diferencia: ${latestBillComparison.differenceM3.toFixed(1)} m³`}
                    {latestBillComparison.differencePct !== null &&
                      ` (${latestBillComparison.differencePct > 0 ? '+' : ''}${latestBillComparison.differencePct}%)`}
                  </div>
                  <div className="mt-1 opacity-85">
                    Cobertura medida: {latestBillComparison.coveredDays} de{' '}
                    {latestBillComparison.totalDays} días del ciclo
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-3 p-4 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center">
                <p className="text-xs text-slate-600">
                  Carga la lectura o factura del ente estatal para detectar diferencias al instante.
                </p>
                <button
                  type="button"
                  onClick={onGoToBills}
                  className="mt-3 px-3.5 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 transition-colors"
                >
                  Cargar boleta estatal
                </button>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
