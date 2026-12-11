import { ExportBundle } from './exportService';
import { formatDisplayDate } from '../utils/waterAnalytics';

export interface SlidesExportResult {
  presentationId: string;
  url: string;
  title: string;
}

function safeCellText(val: string | number | null | undefined): string {
  const s = String(val ?? '').trim();
  return s.length > 0 ? s : '-';
}

export async function createWaterAuditPresentation(
  accessToken: string,
  bundle: ExportBundle
): Promise<SlidesExportResult> {
  const todayStr = formatDisplayDate(new Date().toISOString().slice(0, 10));
  const presentationTitle = `Auditoría Hídrica — ${bundle.buildingName} (${todayStr})`;

  // 1. Create presentation
  const createRes = await fetch('https://slides.googleapis.com/v1/presentations', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ title: presentationTitle }),
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`No se pudo crear la presentación en Google Slides (${createRes.status}): ${errText}`);
  }

  const created = await createRes.json();
  const presentationId: string = created.presentationId;
  const firstSlide = created.slides?.[0];
  const firstElements = firstSlide?.pageElements || [];

  const requests: Record<string, unknown>[] = [];

  // Populate initial cover slide placeholders if present
  if (firstElements[0]?.objectId) {
    requests.push({
      insertText: {
        objectId: firstElements[0].objectId,
        text: `Control de Caudalímetros\n${bundle.meterNames.democracia} y ${bundle.meterNames.oquendo}`,
      },
    });
  }
  if (firstElements[1]?.objectId) {
    requests.push({
      insertText: {
        objectId: firstElements[1].objectId,
        text: `${bundle.buildingName} · Período: ${formatDisplayDate(bundle.startDate)} al ${formatDisplayDate(bundle.endDate)} · Generado el ${todayStr}`,
      },
    });
  }

  // Slide 2: Executive Summary
  const slide2Id = 'slide_summary_metrics';
  const s2TitleId = 's2_title_box';
  const s2TableId = 's2_summary_table';

  const totalM3 = (
    bundle.democraciaSummary.totalConsumptionM3 + bundle.oquendoSummary.totalConsumptionM3
  ).toFixed(1);
  const avgDailyTotal = (
    bundle.democraciaSummary.avgDailyM3 + bundle.oquendoSummary.avgDailyM3
  ).toFixed(2);

  requests.push(
    {
      createSlide: {
        objectId: slide2Id,
        insertionIndex: 1,
        slideLayoutReference: { predefinedLayout: 'BLANK' },
      },
    },
    {
      createShape: {
        objectId: s2TitleId,
        shapeType: 'TEXT_BOX',
        elementProperties: {
          pageObjectId: slide2Id,
          size: { width: { magnitude: 640, unit: 'PT' }, height: { magnitude: 48, unit: 'PT' } },
          transform: { scaleX: 1, scaleY: 1, translateX: 40, translateY: 28, unit: 'PT' },
        },
      },
    },
    {
      insertText: {
        objectId: s2TitleId,
        text: 'Resumen de Consumo por Caudalímetro',
      },
    },
    {
      updateTextStyle: {
        objectId: s2TitleId,
        style: { bold: true, fontSize: { magnitude: 22, unit: 'PT' } },
        textRange: { type: 'ALL' },
        fields: 'bold,fontSize',
      },
    },
    {
      createTable: {
        objectId: s2TableId,
        elementProperties: {
          pageObjectId: slide2Id,
          size: { width: { magnitude: 640, unit: 'PT' }, height: { magnitude: 190, unit: 'PT' } },
          transform: { scaleX: 1, scaleY: 1, translateX: 40, translateY: 95, unit: 'PT' },
        },
        rows: 4,
        columns: 4,
      },
    }
  );

  const summaryMatrix = [
    ['Medidor', 'Consumo Período (m3)', 'Promedio (m3/día)', 'Última Lectura'],
    [
      bundle.meterNames.democracia,
      `${bundle.democraciaSummary.totalConsumptionM3.toFixed(1)} m3`,
      `${bundle.democraciaSummary.avgDailyM3.toFixed(2)} m3/día`,
      bundle.democraciaSummary.latestReading
        ? `${bundle.democraciaSummary.latestReading.valueM3.toFixed(1)} m3 (${formatDisplayDate(bundle.democraciaSummary.latestReading.date)})`
        : 'Sin datos',
    ],
    [
      bundle.meterNames.oquendo,
      `${bundle.oquendoSummary.totalConsumptionM3.toFixed(1)} m3`,
      `${bundle.oquendoSummary.avgDailyM3.toFixed(2)} m3/día`,
      bundle.oquendoSummary.latestReading
        ? `${bundle.oquendoSummary.latestReading.valueM3.toFixed(1)} m3 (${formatDisplayDate(bundle.oquendoSummary.latestReading.date)})`
        : 'Sin datos',
    ],
    ['TOTAL EDIFICIO', `${totalM3} m3`, `${avgDailyTotal} m3/día`, `${bundle.democraciaSummary.readingCount + bundle.oquendoSummary.readingCount} lecturas`],
  ];

  summaryMatrix.forEach((row, rIdx) => {
    row.forEach((cell, cIdx) => {
      requests.push({
        insertText: {
          objectId: s2TableId,
          cellLocation: { rowIndex: rIdx, columnIndex: cIdx },
          text: safeCellText(cell),
        },
      });
      if (rIdx === 0 || rIdx === 3) {
        requests.push({
          updateTextStyle: {
            objectId: s2TableId,
            cellLocation: { rowIndex: rIdx, columnIndex: cIdx },
            style: { bold: true, fontSize: { magnitude: 11, unit: 'PT' } },
            textRange: { type: 'ALL' },
            fields: 'bold,fontSize',
          },
        });
      }
    });
  });

  // Slide 3: Comparativa Ente Estatal
  const slide3Id = 'slide_state_bills';
  const s3TitleId = 's3_title_box';
  requests.push(
    {
      createSlide: {
        objectId: slide3Id,
        insertionIndex: 2,
        slideLayoutReference: { predefinedLayout: 'BLANK' },
      },
    },
    {
      createShape: {
        objectId: s3TitleId,
        shapeType: 'TEXT_BOX',
        elementProperties: {
          pageObjectId: slide3Id,
          size: { width: { magnitude: 640, unit: 'PT' }, height: { magnitude: 48, unit: 'PT' } },
          transform: { scaleX: 1, scaleY: 1, translateX: 40, translateY: 28, unit: 'PT' },
        },
      },
    },
    {
      insertText: {
        objectId: s3TitleId,
        text: 'Comparativa contra el Ente Estatal (Control de Diferencias)',
      },
    },
    {
      updateTextStyle: {
        objectId: s3TitleId,
        style: { bold: true, fontSize: { magnitude: 20, unit: 'PT' } },
        textRange: { type: 'ALL' },
        fields: 'bold,fontSize',
      },
    }
  );

  if (bundle.comparisons.length > 0) {
    const billsSlice = bundle.comparisons.slice(0, 6);
    const s3TableId = 's3_bills_table';
    requests.push({
      createTable: {
        objectId: s3TableId,
        elementProperties: {
          pageObjectId: slide3Id,
          size: { width: { magnitude: 640, unit: 'PT' }, height: { magnitude: 240, unit: 'PT' } },
          transform: { scaleX: 1, scaleY: 1, translateX: 40, translateY: 90, unit: 'PT' },
        },
        rows: billsSlice.length + 1,
        columns: 5,
      },
    });

    const billMatrix = [
      ['Período / Fechas', 'Ente Estatal', 'Medido Propio', 'Diferencia', 'Cobertura'],
      ...billsSlice.map((c) => [
        `${c.bill.periodLabel} (${formatDisplayDate(c.bill.startDate)} - ${formatDisplayDate(c.bill.endDate)})`,
        `${c.bill.billedM3.toFixed(1)} m3`,
        `${c.measuredM3.toFixed(1)} m3`,
        `${c.differenceM3 >= 0 ? '+' : ''}${c.differenceM3.toFixed(1)} m3 (${c.differencePct !== null ? `${c.differencePct > 0 ? '+' : ''}${c.differencePct}%` : '-'})`,
        `${c.coveredDays}/${c.totalDays} días`,
      ]),
    ];

    billMatrix.forEach((row, rIdx) => {
      row.forEach((cell, cIdx) => {
        requests.push({
          insertText: {
            objectId: s3TableId,
            cellLocation: { rowIndex: rIdx, columnIndex: cIdx },
            text: safeCellText(cell),
          },
        });
        if (rIdx === 0) {
          requests.push({
            updateTextStyle: {
              objectId: s3TableId,
              cellLocation: { rowIndex: rIdx, columnIndex: cIdx },
              style: { bold: true, fontSize: { magnitude: 10, unit: 'PT' } },
              textRange: { type: 'ALL' },
              fields: 'bold,fontSize',
            },
          });
        }
      });
    });
  } else {
    const s3EmptyId = 's3_empty_box';
    requests.push(
      {
        createShape: {
          objectId: s3EmptyId,
          shapeType: 'TEXT_BOX',
          elementProperties: {
            pageObjectId: slide3Id,
            size: { width: { magnitude: 640, unit: 'PT' }, height: { magnitude: 100, unit: 'PT' } },
            transform: { scaleX: 1, scaleY: 1, translateX: 40, translateY: 110, unit: 'PT' },
          },
        },
      },
      {
        insertText: {
          objectId: s3EmptyId,
          text: 'Aún no se registraron boletas del ente estatal para comparar en este informe.',
        },
      }
    );
  }

  // Slide 4: Latest Readings Log
  const slide4Id = 'slide_recent_readings';
  const s4TitleId = 's4_title_box';
  const combinedRecent = [
    ...bundle.democraciaReadings.map((r) => ({ ...r, street: bundle.meterNames.democracia })),
    ...bundle.oquendoReadings.map((r) => ({ ...r, street: bundle.meterNames.oquendo })),
  ]
    .sort((a, b) => `${b.date}${b.time}`.localeCompare(`${a.date}${a.time}`))
    .slice(0, 7);

  requests.push(
    {
      createSlide: {
        objectId: slide4Id,
        insertionIndex: 3,
        slideLayoutReference: { predefinedLayout: 'BLANK' },
      },
    },
    {
      createShape: {
        objectId: s4TitleId,
        shapeType: 'TEXT_BOX',
        elementProperties: {
          pageObjectId: slide4Id,
          size: { width: { magnitude: 640, unit: 'PT' }, height: { magnitude: 48, unit: 'PT' } },
          transform: { scaleX: 1, scaleY: 1, translateX: 40, translateY: 28, unit: 'PT' },
        },
      },
    },
    {
      insertText: {
        objectId: s4TitleId,
        text: 'Últimas Lecturas Registradas',
      },
    },
    {
      updateTextStyle: {
        objectId: s4TitleId,
        style: { bold: true, fontSize: { magnitude: 20, unit: 'PT' } },
        textRange: { type: 'ALL' },
        fields: 'bold,fontSize',
      },
    }
  );

  if (combinedRecent.length > 0) {
    const s4TableId = 's4_readings_table';
    requests.push({
      createTable: {
        objectId: s4TableId,
        elementProperties: {
          pageObjectId: slide4Id,
          size: { width: { magnitude: 640, unit: 'PT' }, height: { magnitude: 250, unit: 'PT' } },
          transform: { scaleX: 1, scaleY: 1, translateX: 40, translateY: 90, unit: 'PT' },
        },
        rows: combinedRecent.length + 1,
        columns: 5,
      },
    });

    const readingMatrix = [
      ['Fecha / Hora', 'Caudalímetro', 'Lectura (m3)', 'Consumo Intervalo', 'Promedio Diario'],
      ...combinedRecent.map((r) => [
        `${formatDisplayDate(r.date)} ${r.time}`,
        r.street,
        `${r.valueM3.toFixed(1)} m3`,
        r.deltaM3 !== null ? `${r.deltaM3.toFixed(1)} m3` : 'Inicial',
        r.dailyRateM3 !== null ? `${r.dailyRateM3.toFixed(2)} m3/día` : '-',
      ]),
    ];

    readingMatrix.forEach((row, rIdx) => {
      row.forEach((cell, cIdx) => {
        requests.push({
          insertText: {
            objectId: s4TableId,
            cellLocation: { rowIndex: rIdx, columnIndex: cIdx },
            text: safeCellText(cell),
          },
        });
        if (rIdx === 0) {
          requests.push({
            updateTextStyle: {
              objectId: s4TableId,
              cellLocation: { rowIndex: rIdx, columnIndex: cIdx },
              style: { bold: true, fontSize: { magnitude: 10, unit: 'PT' } },
              textRange: { type: 'ALL' },
              fields: 'bold,fontSize',
            },
          });
        }
      });
    });
  }

  const batchRes = await fetch(
    `https://slides.googleapis.com/v1/presentations/${presentationId}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ requests }),
    }
  );

  if (!batchRes.ok) {
    const errText = await batchRes.text();
    throw new Error(`Se creó la presentación, pero falló al cargar las tablas (${batchRes.status}): ${errText}`);
  }

  return {
    presentationId,
    url: `https://docs.google.com/presentation/d/${presentationId}/edit`,
    title: presentationTitle,
  };
}
