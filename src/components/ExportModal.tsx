import { useState } from 'react';
import { CheckCircle2, ExternalLink, FileSpreadsheet, FileText, Presentation, X } from 'lucide-react';
import { ExportBundle, exportToExcel, exportToPdf } from '../services/exportService';
import { createWaterAuditPresentation, SlidesExportResult } from '../services/slidesExport';
import { formatDisplayDate } from '../utils/waterAnalytics';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  bundle: ExportBundle;
  accessToken: string | null;
  onConnectSlides: () => Promise<string | null>;
}

export function ExportModal({
  isOpen,
  onClose,
  bundle,
  accessToken,
  onConnectSlides,
}: ExportModalProps) {
  const [includeBills, setIncludeBills] = useState(true);
  const [confirmSlidesOpen, setConfirmSlidesOpen] = useState(false);
  const [isCreatingSlides, setIsCreatingSlides] = useState(false);
  const [slidesResult, setSlidesResult] = useState<SlidesExportResult | null>(null);
  const [slidesError, setSlidesError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleExcel = () => {
    exportToExcel(bundle, includeBills);
    setStatusMessage('Planilla Excel (.xlsx) descargada.');
  };

  const handlePdf = () => {
    exportToPdf(bundle, includeBills);
    setStatusMessage('Reporte PDF descargado con gráfica y tablas.');
  };

  const handlePrepareSlides = async () => {
    setSlidesError(null);
    if (!accessToken) {
      try {
        const token = await onConnectSlides();
        if (token) {
          setConfirmSlidesOpen(true);
        } else {
          setSlidesError('Debes autorizar Google Slides para continuar.');
        }
      } catch (err) {
        setSlidesError(
          err instanceof Error ? err.message : 'No se pudo autorizar Google Slides.'
        );
      }
      return;
    }
    setConfirmSlidesOpen(true);
  };

  const handleConfirmCreateSlides = async () => {
    setIsCreatingSlides(true);
    setSlidesError(null);
    try {
      const token = accessToken || (await onConnectSlides());
      if (!token) {
        throw new Error('No hay sesión activa de Google Slides.');
      }
      const res = await createWaterAuditPresentation(token, bundle);
      setSlidesResult(res);
      setConfirmSlidesOpen(false);
    } catch (err) {
      setSlidesError(
        err instanceof Error ? err.message : 'Error al generar la presentación en Google Slides.'
      );
    } finally {
      setIsCreatingSlides(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs">
      <div
        className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 max-h-[92vh] overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-modal-title"
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3" />

        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-slate-100">
          <div>
            <h2 id="export-modal-title" className="text-lg font-bold text-slate-900">
              Exportar reportes
            </h2>
            <p className="text-xs text-slate-500">
              Período: {formatDisplayDate(bundle.startDate)} al {formatDisplayDate(bundle.endDate)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 pb-safe">
          {/* Option toggle */}
          <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
            <div>
              <div className="text-sm font-semibold text-slate-900">
                Incluir comparativa con Ente Estatal
              </div>
              <div className="text-xs text-slate-500">
                Agrega la hoja/tabla de diferencias para presentar reclamos
              </div>
            </div>
            <input
              type="checkbox"
              checked={includeBills}
              onChange={(e) => setIncludeBills(e.target.checked)}
              className="w-5 h-5 accent-sky-600 rounded"
            />
          </label>

          {/* Export Buttons */}
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleExcel}
              className="w-full min-h-[56px] px-4 py-3 rounded-xl border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/40 flex items-center justify-between text-left transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-900">Planilla Excel (.xlsx)</div>
                  <div className="text-xs text-slate-500">
                    Resumen, {bundle.meterNames.democracia}, {bundle.meterNames.oquendo} y Ente Estatal
                  </div>
                </div>
              </div>
              <span className="text-xs font-semibold text-emerald-700 whitespace-nowrap">
                Descargar
              </span>
            </button>

            <button
              type="button"
              onClick={handlePdf}
              className="w-full min-h-[56px] px-4 py-3 rounded-xl border border-slate-200 hover:border-sky-300 hover:bg-sky-50/40 flex items-center justify-between text-left transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-900">Documento PDF (.pdf)</div>
                  <div className="text-xs text-slate-500">
                    Informe imprimible con gráfica comparativa y tablas
                  </div>
                </div>
              </div>
              <span className="text-xs font-semibold text-sky-700 whitespace-nowrap">
                Descargar
              </span>
            </button>

            <button
              type="button"
              onClick={handlePrepareSlides}
              disabled={isCreatingSlides}
              className="w-full min-h-[56px] px-4 py-3 rounded-xl border border-slate-200 hover:border-amber-300 hover:bg-amber-50/40 flex items-center justify-between text-left transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                  <Presentation className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-900">
                    Presentación en Google Slides
                  </div>
                  <div className="text-xs text-slate-500">
                    {accessToken
                      ? 'Crea 4 diapositivas listas para presentar al consorcio o ente'
                      : 'Conecta tu cuenta para generar la presentación en Drive'}
                  </div>
                </div>
              </div>
              <span className="text-xs font-semibold text-amber-700 whitespace-nowrap">
                {accessToken ? 'Generar' : 'Conectar'}
              </span>
            </button>
          </div>

          {/* Explicit confirmation step before creating Google Slides */}
          {confirmSlidesOpen && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 space-y-3">
              <div className="text-sm font-bold text-slate-900">
                ¿Confirmar creación en Google Slides?
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">
                Se creará una nueva presentación en tu cuenta de Google Slides con 4 diapositivas: Portada, Resumen {bundle.meterNames.democracia} &amp; {bundle.meterNames.oquendo}, Comparativa vs. Ente Estatal y Últimas Lecturas.
              </p>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setConfirmSlidesOpen(false)}
                  disabled={isCreatingSlides}
                  className="flex-1 h-10 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmCreateSlides}
                  disabled={isCreatingSlides}
                  className="flex-[2] h-10 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-60"
                >
                  {isCreatingSlides ? 'Creando presentación...' : 'Confirmar y crear'}
                </button>
              </div>
            </div>
          )}

          {slidesResult && (
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-emerald-900">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                Presentación creada en Google Slides
              </div>
              <p className="text-xs text-emerald-800">{slidesResult.title}</p>
              <a
                href={slidesResult.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors"
              >
                Abrir en Google Slides
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}

          {slidesError && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-medium">
              {slidesError}
            </div>
          )}

          {statusMessage && !slidesError && (
            <div className="p-3 bg-sky-50 border border-sky-200 rounded-xl text-xs text-sky-900 font-medium">
              {statusMessage}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
