import { FormEvent, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { BillScope, ComputedReading, MeterNames, StateUtilityBill } from '../types';
import { compareBillWithReadings } from '../utils/waterAnalytics';

interface BillModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (
    data: {
      scope: BillScope;
      periodLabel: string;
      startDate: string;
      endDate: string;
      billedM3: number;
      referenceCode: string;
      notes: string;
    },
    existingId?: string
  ) => Promise<void>;
  editingBill?: StateUtilityBill | null;
  democraciaComputed: ComputedReading[];
  oquendoComputed: ComputedReading[];
  meterNames: MeterNames;
}

export function BillModal({
  isOpen,
  onClose,
  onSave,
  editingBill = null,
  democraciaComputed,
  oquendoComputed,
  meterNames,
}: BillModalProps) {
  const [scope, setScope] = useState<BillScope>('total');
  const [periodLabel, setPeriodLabel] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [billedInput, setBilledInput] = useState('');
  const [referenceCode, setReferenceCode] = useState('');
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    if (editingBill) {
      setScope(editingBill.scope);
      setPeriodLabel(editingBill.periodLabel);
      setStartDate(editingBill.startDate);
      setEndDate(editingBill.endDate);
      setBilledInput(String(editingBill.billedM3));
      setReferenceCode(editingBill.referenceCode);
      setNotes(editingBill.notes);
    } else {
      const end = new Date();
      const start = new Date();
      start.setDate(end.getDate() - 30);
      setScope('total');
      setPeriodLabel('Período mensual');
      setStartDate(start.toISOString().slice(0, 10));
      setEndDate(end.toISOString().slice(0, 10));
      setBilledInput('');
      setReferenceCode('');
      setNotes('');
    }
  }, [isOpen, editingBill]);

  if (!isOpen) return null;

  const parsedBilled = Number(billedInput.replace(',', '.'));
  const hasBilled = billedInput.trim() !== '' && !Number.isNaN(parsedBilled) && parsedBilled >= 0;

  const livePreview =
    startDate && endDate && endDate >= startDate && hasBilled
      ? compareBillWithReadings(
          {
            id: 'preview',
            ownerId: '',
            scope,
            periodLabel: periodLabel || 'Período',
            startDate,
            endDate,
            billedM3: parsedBilled,
            referenceCode,
            notes,
          },
          democraciaComputed,
          oquendoComputed
        )
      : null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!periodLabel.trim()) {
      setError('Ingresa un nombre para identificar el período.');
      return;
    }
    if (!startDate || !endDate || endDate < startDate) {
      setError('La fecha de cierre debe ser igual o posterior a la de inicio.');
      return;
    }
    if (!hasBilled) {
      setError('Ingresa el consumo facturado por el ente estatal en m³.');
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      await onSave(
        {
          scope,
          periodLabel: periodLabel.trim().slice(0, 80),
          startDate,
          endDate,
          billedM3: parsedBilled,
          referenceCode: referenceCode.trim().slice(0, 60),
          notes: notes.trim().slice(0, 300),
        },
        editingBill?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el registro estatal.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 backdrop-blur-xs">
      <div
        className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl border border-slate-200 max-h-[92vh] overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bill-modal-title"
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3" />

        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-slate-100">
          <h2 id="bill-modal-title" className="text-lg font-bold text-slate-900">
            {editingBill ? 'Editar boleta del ente estatal' : 'Cargar medida del ente estatal'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
            aria-label="Cerrar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-2">
              ¿Qué cubre esta factura o medición estatal?
            </label>
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setScope('total')}
                className={`min-h-[42px] px-2 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  scope === 'total' ? 'bg-slate-900 text-white' : 'text-slate-700'
                }`}
              >
                Ambas calles
              </button>
              <button
                type="button"
                onClick={() => setScope('democracia')}
                className={`min-h-[42px] px-2 py-1.5 rounded-lg text-xs font-semibold transition-colors truncate ${
                  scope === 'democracia' ? 'bg-sky-600 text-white' : 'text-slate-700'
                }`}
              >
                {meterNames.democracia}
              </button>
              <button
                type="button"
                onClick={() => setScope('oquendo')}
                className={`min-h-[42px] px-2 py-1.5 rounded-lg text-xs font-semibold transition-colors truncate ${
                  scope === 'oquendo' ? 'bg-teal-600 text-white' : 'text-slate-700'
                }`}
              >
                {meterNames.oquendo}
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="bill-label" className="block text-xs font-semibold text-slate-600 mb-1">
              Nombre del período
            </label>
            <input
              id="bill-label"
              type="text"
              maxLength={80}
              value={periodLabel}
              onChange={(e) => setPeriodLabel(e.target.value)}
              placeholder="Ej. Noviembre 2026 / Ciclo 11"
              className="w-full h-11 px-3 text-sm text-slate-900 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="bill-start" className="block text-xs font-semibold text-slate-600 mb-1">
                Desde
              </label>
              <input
                id="bill-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full h-11 px-3 text-sm font-mono text-slate-900 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
            <div>
              <label htmlFor="bill-end" className="block text-xs font-semibold text-slate-600 mb-1">
                Hasta
              </label>
              <input
                id="bill-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full h-11 px-3 text-sm font-mono text-slate-900 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="bill-m3" className="block text-xs font-semibold text-slate-600 mb-1">
                Consumo Ente Estatal (m³)
              </label>
              <input
                id="bill-m3"
                type="text"
                inputMode="decimal"
                value={billedInput}
                onChange={(e) => setBilledInput(e.target.value)}
                placeholder="Ej. 468.0"
                className="w-full h-12 px-3 text-lg font-mono font-bold tabular-nums text-slate-900 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
            <div>
              <label htmlFor="bill-ref" className="block text-xs font-semibold text-slate-600 mb-1">
                N° Factura / Referencia
              </label>
              <input
                id="bill-ref"
                type="text"
                maxLength={60}
                value={referenceCode}
                onChange={(e) => setReferenceCode(e.target.value)}
                placeholder="Opcional"
                className="w-full h-12 px-3 text-sm text-slate-900 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
          </div>

          {livePreview && (
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-1">
              <div className="flex justify-between font-mono tabular-nums">
                <span className="text-slate-600">Medido por tus caudalímetros:</span>
                <span className="font-bold text-slate-900">{livePreview.measuredM3.toFixed(1)} m³</span>
              </div>
              <div className="flex justify-between font-mono tabular-nums">
                <span className="text-slate-600">Diferencia detectada:</span>
                <span
                  className={`font-bold ${
                    livePreview.differenceM3 > 0 ? 'text-amber-700' : 'text-sky-700'
                  }`}
                >
                  {livePreview.differenceM3 >= 0 ? '+' : ''}
                  {livePreview.differenceM3.toFixed(1)} m³{' '}
                  {livePreview.differencePct !== null
                    ? `(${livePreview.differencePct > 0 ? '+' : ''}${livePreview.differencePct}%)`
                    : ''}
                </span>
              </div>
              <div className="text-slate-500">
                Cobertura de lecturas propias: {livePreview.coveredDays}/{livePreview.totalDays} días
              </div>
            </div>
          )}

          <div>
            <label htmlFor="bill-notes" className="block text-xs font-semibold text-slate-600 mb-1">
              Notas para reclamo (opcional)
            </label>
            <input
              id="bill-notes"
              type="text"
              maxLength={300}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Lectura estimada por el ente sin visita presencial"
              className="w-full h-11 px-3 text-sm text-slate-900 border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-600"
            />
          </div>

          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 font-medium">
              {error}
            </div>
          )}

          <div className="flex items-center gap-3 pt-1 pb-safe">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 h-12 rounded-xl border border-slate-300 text-slate-700 font-semibold text-sm hover:bg-slate-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex-[2] h-12 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-semibold text-sm"
            >
              {isSaving ? 'Guardando...' : 'Guardar boleta'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
