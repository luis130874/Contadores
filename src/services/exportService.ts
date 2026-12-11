import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  BillComparison,
  ComputedReading,
  DailyPoint,
  MeterNames,
  MeterSummary,
} from '../types';
import { formatDisplayDate } from '../utils/waterAnalytics';

export interface ExportBundle {
  buildingName: string;
  meterNames: MeterNames;
  startDate: string;
  endDate: string;
  democraciaSummary: MeterSummary;
  oquendoSummary: MeterSummary;
  democraciaReadings: ComputedReading[];
  oquendoReadings: ComputedReading[];
  timeline: DailyPoint[];
  comparisons: BillComparison[];
}

function scopeLabel(scope: string, meterNames: MeterNames): string {
  if (scope === 'democracia') return meterNames.democracia;
  if (scope === 'oquendo') return meterNames.oquendo;
  return 'Edificio Total (Ambas)';
}

function sanitizeSheetName(name: string, fallback: string): string {
  const cleaned = name.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31);
  return cleaned || fallback;
}

function renderComparisonChartDataUrl(
  timeline: DailyPoint[],
  demSummary: MeterSummary,
  oquSummary: MeterSummary,
  meterNames: MeterNames
): string | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1100;
    canvas.height = 420;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Title
    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText(`Consumo Diario Promedio (m3/día) — ${meterNames.democracia} vs. ${meterNames.oquendo}`, 40, 38);

    // Legend
    ctx.fillStyle = '#0284C7';
    ctx.fillRect(40, 56, 16, 12);
    ctx.fillStyle = '#334155';
    ctx.font = '14px sans-serif';
    ctx.fillText(`${meterNames.democracia} (${demSummary.totalConsumptionM3.toFixed(1)} m3)`, 64, 67);

    ctx.fillStyle = '#0D9488';
    ctx.fillRect(360, 56, 16, 12);
    ctx.fillStyle = '#334155';
    ctx.fillText(`${meterNames.oquendo} (${oquSummary.totalConsumptionM3.toFixed(1)} m3)`, 384, 67);

    const chartLeft = 65;
    const chartTop = 95;
    const chartWidth = canvas.width - 105;
    const chartHeight = 265;

    // Limit bars to max 31 points (bucket if needed)
    const pts = timeline.length > 35 ? timeline.slice(-35) : timeline;
    const maxVal = Math.max(
      1,
      ...pts.map((p) => p.democraciaM3 + p.oquendoM3)
    );

    // Grid lines
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#64748B';
    ctx.font = '12px monospace';
    for (let i = 0; i <= 4; i++) {
      const y = chartTop + chartHeight - (chartHeight * i) / 4;
      ctx.beginPath();
      ctx.moveTo(chartLeft, y);
      ctx.lineTo(chartLeft + chartWidth, y);
      ctx.stroke();
      const val = ((maxVal * i) / 4).toFixed(1);
      ctx.fillText(val, 14, y + 4);
    }

    if (pts.length > 0) {
      const slotW = chartWidth / pts.length;
      const barW = Math.max(4, Math.min(26, slotW * 0.65));
      const labelStep = Math.max(1, Math.ceil(pts.length / 10));

      pts.forEach((p, idx) => {
        const x = chartLeft + idx * slotW + (slotW - barW) / 2;
        const demH = (p.democraciaM3 / maxVal) * chartHeight;
        const oquH = (p.oquendoM3 / maxVal) * chartHeight;

        const baseY = chartTop + chartHeight;
        // Democracia bottom
        if (demH > 0) {
          ctx.fillStyle = '#0284C7';
          ctx.fillRect(x, baseY - demH, barW, demH);
        }
        // Oquendo stacked on top
        if (oquH > 0) {
          ctx.fillStyle = '#0D9488';
          ctx.fillRect(x, baseY - demH - oquH, barW, oquH);
        }

        if (idx % labelStep === 0 || idx === pts.length - 1) {
          ctx.fillStyle = '#475569';
          ctx.font = '11px monospace';
          ctx.fillText(p.label, x - 4, baseY + 20);
        }
      });
    }

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

export function exportToExcel(bundle: ExportBundle, includeBills = true): void {
  const wb = XLSX.utils.book_new();
  const totalCombined = Number(
    (bundle.democraciaSummary.totalConsumptionM3 + bundle.oquendoSummary.totalConsumptionM3).toFixed(2)
  );
  const avgCombined = Number(
    (bundle.democraciaSummary.avgDailyM3 + bundle.oquendoSummary.avgDailyM3).toFixed(2)
  );

  // Sheet 1: Resumen Ejecutivo
  const summaryRows = [
    ['Control de Caudalímetros — Reporte Ejecutivo'],
    ['Edificio', bundle.buildingName],
    ['Período analizado', `${formatDisplayDate(bundle.startDate)} al ${formatDisplayDate(bundle.endDate)}`],
    ['Fecha de exportación', formatDisplayDate(new Date().toISOString().slice(0, 10))],
    [],
    ['Indicador', bundle.meterNames.democracia, bundle.meterNames.oquendo, 'Total Edificio'],
    [
      'Consumo en el período (m3)',
      bundle.democraciaSummary.totalConsumptionM3,
      bundle.oquendoSummary.totalConsumptionM3,
      totalCombined,
    ],
    [
      'Promedio diario (m3/día)',
      bundle.democraciaSummary.avgDailyM3,
      bundle.oquendoSummary.avgDailyM3,
      avgCombined,
    ],
    [
      'Última lectura acumulada (m3)',
      bundle.democraciaSummary.latestReading?.valueM3 ?? '-',
      bundle.oquendoSummary.latestReading?.valueM3 ?? '-',
      '-',
    ],
    [
      'Cantidad de lecturas registradas',
      bundle.democraciaSummary.readingCount,
      bundle.oquendoSummary.readingCount,
      bundle.democraciaSummary.readingCount + bundle.oquendoSummary.readingCount,
    ],
  ];
  const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 32 }, { wch: 20 }, { wch: 20 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Resumen');

  // Helper for meter sheets
  const buildMeterSheet = (rows: ComputedReading[]) => {
    const header = [
      'Fecha',
      'Hora',
      'Lectura Acumulada (m3)',
      'Consumo Intervalo (m3)',
      'Días Transcurridos',
      'Promedio Diario (m3/día)',
      'Notas',
    ];
    const body = rows.map((r) => [
      r.date,
      r.time,
      r.valueM3,
      r.deltaM3 ?? '',
      r.daysSincePrev ?? '',
      r.dailyRateM3 ?? '',
      r.isAnomaly ? `[REVISAR: lectura menor a la anterior] ${r.notes}` : r.notes,
    ]);
    const ws = XLSX.utils.aoa_to_sheet([header, ...body]);
    ws['!cols'] = [
      { wch: 13 },
      { wch: 8 },
      { wch: 22 },
      { wch: 22 },
      { wch: 18 },
      { wch: 24 },
      { wch: 36 },
    ];
    return ws;
  };

  const sheet1Name = sanitizeSheetName(bundle.meterNames.democracia, 'Medidor 1');
  let sheet2Name = sanitizeSheetName(bundle.meterNames.oquendo, 'Medidor 2');
  if (sheet2Name.toLowerCase() === sheet1Name.toLowerCase()) {
    sheet2Name = sanitizeSheetName(`${sheet2Name} 2`, 'Medidor 2');
  }
  XLSX.utils.book_append_sheet(wb, buildMeterSheet(bundle.democraciaReadings), sheet1Name);
  XLSX.utils.book_append_sheet(wb, buildMeterSheet(bundle.oquendoReadings), sheet2Name);

  if (includeBills) {
    const billHeader = [
      'Período',
      'Alcance',
      'Desde',
      'Hasta',
      'Días',
      'Facturado Ente Estatal (m3)',
      'Medido Propio (m3)',
      'Diferencia (m3)',
      'Diferencia (%)',
      'Cobertura Días',
      'N° Referencia',
      'Notas',
    ];
    const billRows = bundle.comparisons.map((c) => [
      c.bill.periodLabel,
      scopeLabel(c.bill.scope, bundle.meterNames),
      c.bill.startDate,
      c.bill.endDate,
      c.totalDays,
      c.bill.billedM3,
      c.measuredM3,
      c.differenceM3,
      c.differencePct !== null ? `${c.differencePct}%` : '-',
      `${c.coveredDays}/${c.totalDays}`,
      c.bill.referenceCode,
      c.bill.notes,
    ]);
    const wsBills = XLSX.utils.aoa_to_sheet([billHeader, ...billRows]);
    wsBills['!cols'] = [
      { wch: 22 },
      { wch: 22 },
      { wch: 12 },
      { wch: 12 },
      { wch: 8 },
      { wch: 26 },
      { wch: 20 },
      { wch: 16 },
      { wch: 14 },
      { wch: 16 },
      { wch: 18 },
      { wch: 32 },
    ];
    XLSX.utils.book_append_sheet(wb, wsBills, 'Comparativa Ente Estatal');
  }

  const todayStr = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `AquaControl_Caudalimetros_${todayStr}.xlsx`);
}

export function exportToPdf(bundle: ExportBundle, includeBills = true): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 28, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text('Reporte de Control de Caudalímetros', 14, 13);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `${bundle.buildingName}  ·  ${bundle.meterNames.democracia} y ${bundle.meterNames.oquendo}  ·  ${formatDisplayDate(bundle.startDate)} al ${formatDisplayDate(bundle.endDate)}`,
    14,
    21
  );

  // KPI summary row
  const totalM3 = (
    bundle.democraciaSummary.totalConsumptionM3 + bundle.oquendoSummary.totalConsumptionM3
  ).toFixed(1);
  const avgDaily = (
    bundle.democraciaSummary.avgDailyM3 + bundle.oquendoSummary.avgDailyM3
  ).toFixed(2);

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('Resumen del Período', 14, 38);

  autoTable(doc, {
    startY: 41,
    head: [['Caudalímetro / Métrica', 'Consumo Período', 'Promedio Diario', 'Última Lectura']],
    body: [
      [
        bundle.meterNames.democracia,
        `${bundle.democraciaSummary.totalConsumptionM3.toFixed(1)} m3`,
        `${bundle.democraciaSummary.avgDailyM3.toFixed(2)} m3/día`,
        bundle.democraciaSummary.latestReading
          ? `${bundle.democraciaSummary.latestReading.valueM3.toFixed(1)} m3 (${formatDisplayDate(bundle.democraciaSummary.latestReading.date)})`
          : 'Sin registros',
      ],
      [
        bundle.meterNames.oquendo,
        `${bundle.oquendoSummary.totalConsumptionM3.toFixed(1)} m3`,
        `${bundle.oquendoSummary.avgDailyM3.toFixed(2)} m3/día`,
        bundle.oquendoSummary.latestReading
          ? `${bundle.oquendoSummary.latestReading.valueM3.toFixed(1)} m3 (${formatDisplayDate(bundle.oquendoSummary.latestReading.date)})`
          : 'Sin registros',
      ],
      ['TOTAL EDIFICIO', `${totalM3} m3`, `${avgDaily} m3/día`, '—'],
    ],
    theme: 'grid',
    headStyles: { fillColor: [2, 132, 199], textColor: 255, fontSize: 9 },
    bodyStyles: { fontSize: 9, textColor: [30, 41, 59] },
    margin: { left: 14, right: 14 },
  });

  let cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  // Embedded chart image
  const chartUrl = renderComparisonChartDataUrl(
    bundle.timeline,
    bundle.democraciaSummary,
    bundle.oquendoSummary,
    bundle.meterNames
  );
  if (chartUrl) {
    doc.addImage(chartUrl, 'PNG', 14, cursorY, pageWidth - 28, 66);
    cursorY += 72;
  }

  // State utility comparisons
  if (includeBills && bundle.comparisons.length > 0) {
    if (cursorY > 230) {
      doc.addPage();
      cursorY = 18;
    }
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.text('Comparativa vs. Ente Estatal', 14, cursorY);
    autoTable(doc, {
      startY: cursorY + 3,
      head: [['Período', 'Alcance', 'Ente Estatal', 'Medido Propio', 'Diferencia', 'Cobertura']],
      body: bundle.comparisons.map((c) => [
        `${c.bill.periodLabel}\n(${formatDisplayDate(c.bill.startDate)} - ${formatDisplayDate(c.bill.endDate)})`,
        scopeLabel(c.bill.scope, bundle.meterNames),
        `${c.bill.billedM3.toFixed(1)} m3`,
        `${c.measuredM3.toFixed(1)} m3`,
        `${c.differenceM3 >= 0 ? '+' : ''}${c.differenceM3.toFixed(1)} m3 (${c.differencePct !== null ? `${c.differencePct > 0 ? '+' : ''}${c.differencePct}%` : '-'})`,
        `${c.coveredDays}/${c.totalDays} d`,
      ]),
      theme: 'striped',
      headStyles: { fillColor: [217, 119, 6], textColor: 255, fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
      margin: { left: 14, right: 14 },
    });
    cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  }

  // Detailed readings tables
  const appendReadingsSection = (title: string, rows: ComputedReading[], headerRgb: [number, number, number]) => {
    if (cursorY > 240) {
      doc.addPage();
      cursorY = 18;
    }
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(title, 14, cursorY);

    const recent = [...rows].reverse();
    autoTable(doc, {
      startY: cursorY + 3,
      head: [['Fecha', 'Hora', 'Lectura (m3)', 'Consumo (m3)', 'Días', 'm3/día', 'Notas']],
      body: recent.length > 0
        ? recent.map((r) => [
            formatDisplayDate(r.date),
            r.time,
            r.valueM3.toFixed(2),
            r.deltaM3 !== null ? r.deltaM3.toFixed(2) : 'Inicial',
            r.daysSincePrev !== null ? r.daysSincePrev.toString() : '—',
            r.dailyRateM3 !== null ? r.dailyRateM3.toFixed(2) : '—',
            r.notes || '—',
          ])
        : [['Sin lecturas registradas', '', '', '', '', '', '']],
      theme: 'grid',
      headStyles: { fillColor: headerRgb, textColor: 255, fontSize: 8.5 },
      bodyStyles: { fontSize: 8, textColor: [30, 41, 59] },
      margin: { left: 14, right: 14 },
    });
    cursorY = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  };

  appendReadingsSection(`Historial — ${bundle.meterNames.democracia}`, bundle.democraciaReadings, [2, 132, 199]);
  appendReadingsSection(`Historial — ${bundle.meterNames.oquendo}`, bundle.oquendoReadings, [13, 148, 136]);

  const todayStr = new Date().toISOString().slice(0, 10);
  doc.save(`AquaControl_Reporte_${todayStr}.pdf`);
}
