import { FormEvent, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { MeterId, MeterNames, MeterReading } from '../types';
import { diffCalendarDays, formatDisplayDate } from '../utils/waterAnalytics';

interface ReadingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (
    data: { meterId: MeterId; date: string; time: string; valueM3: number; notes: string },
    existingId?: string
  ) => Promise<void>;
  initialMeterId?: MeterId;
  editingReading?: MeterReading | null;
  latestByMeter: Record<MeterId, MeterReading | null>;
  meterNames: MeterNames;
}

export function ReadingModal({
  isOpen,
  onClose,
  onSave,
  initialMeterId = 'democracia',
  editingReading = null,
  latestByMeter,
  meterNames,
}: ReadingModalProps) {
  const [meterId, setMeterId] = useState<MeterId>(initialMeterId);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [valueInput, setValueInput] = useState('');
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    if (editingReading) {
      setMeterId(editingReading.meterId);
      setDate(editingReading.date);
      setTime(editingReading.time);
      setValueInput(String(editingReading.valueM3));
      setNotes(editingReading.notes);
    } else {
      const now = new Date();
      setMeterId(initialMeterId);
      setDate(now.toISOString().slice(0, 10));
      setTime(now.toTimeString().slice(0, 5));
      setValueInput('');
      setNotes('');
    }
  }, [isOpen, editingReading, initialMeterId]);

  if (!isOpen) return null;

  const prevReading =
    editingReading && latestByMeter[meterId]?.id === editingReading.id
      ? null
      : latestByMeter[meterId];

  const parsedValue = Number(valueInput.replace(',', '.'));
  const hasValidNumber = valueInput.trim() !== '' && !Number.isNaN(parsedValue) && parsedValue >= 0;

  const previewDelta =
    hasValidNumber && prevReading ? Number((parsedValue - prevReading.valueM3).toFixed(2)) : null;
  const previewDays =
    prevReading && date ? Math.max(1, diffCalendarDays(prevReading.date, date)) : null;
  const previewRate =
    previewDelta !== null && previewDelta >= 0 && previewDays
      ? Number((previewDelta / previewDays).toFixed(2))
      : null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!hasValidNumber) {
      setError('Ingresa un valor numérico válido en m³.');
      return;
    }
    if (!date) {
      setError('Selecciona la fecha de la lectura.');
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      await onSave(
        {
          meterId,
          date,
          time: time || '08:00',
          valueM3: parsedValue,
          notes: notes.slice(0, 300),
        },
        editingReading?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la lectura.');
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
        aria-labelledby="reading-modal-title"
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3" />

        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-slate-100">
          <h2 id="reading-modal-title" className="text-lg font-bold text-slate-900">
            {editingReading ? 'Editar lectura' : 'Cargar lectura de caudalímetro'}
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

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          {/* Street Selector */}
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-2">
              Caudalímetro / Calle
            </label>
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setMeterId('democracia')}
                className={`min-h-[44px] px-3 py-2 rounded-lg text-sm font-semibold transition-colors truncate ${
                  meterId === 'democracia'
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                {meterNames.democracia}
              </button>
              <button
                type="button"
                onClick={() => setMeterId('oquendo')}
                className={`min-h-[44px] px-3 py-2 rounded-lg text-sm font-semibold transition-colors truncate ${
                  meterId === 'oquendo'
                    ? 'bg-teal-600 text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                {meterNames.oquendo}
              </button>
            </div>
          </div>

          {/* Previous reference */}
          {prevReading && (
            <div className="px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
              <span className="text-slate-600">Última lectura ({formatDisplayDate(prevReading.date)})</span>
              <span className="font-mono font-bold text-slate-900 tabular-nums">
                {prevReading.valueM3.toFixed(2)} m³
              </span>
            </div>
          )}

          {/* Numeric reading input - iPhone optimized decimal keyboard */}
          <div>
            <label htmlFor="reading-value" className="block text-xs font-semibold text-slate-600 mb-1.5">
              Lectura actual del reloj (m³)
            </label>
            <input
              id="reading-value"
              type="text"
              inputMode="decimal"
              value={valueInput}
              onChange={(e) => setValueInput(e.target.value)}
              placeholder={prevReading ? `Mayor a ${prevReading.valueM3}` : 'Ej. 1420.5'}
              autoFocus
              className="w-full h-14 px-4 text-2xl font-mono font-bold tabular-nums text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-sky-600"
            />

            {/* Live consumption calculation preview */}
            {previewDelta !== null && (
              <div
                className={`mt-2 text-xs px-3 py-2 rounded-lg font-medium ${
                  previewDelta < 0
                    ? 'bg-red-50 text-red-700 border border-red-200'
                    : 'bg-sky-50 text-sky-900 border border-sky-200'
                }`}
              >
                {previewDelta < 0 ? (
                  <span>
                    Atención: este valor es {Math.abs(previewDelta)} m³ menor que la lectura anterior.
                  </span>
                ) : (
                  <span className="font-mono tabular-nums">
                    Consumo calculado: +{previewDelta} m³{' '}
                    {previewRate !== null ? `(${previewRate} m³/día en ${previewDays} d)` : ''}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Date & Time */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="reading-date" className="block text-xs font-semibold text-slate-600 mb-1.5">
                Fecha
              </label>
              <input
                id="reading-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-11 px-3 text-sm font-mono text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
            <div>
              <label htmlFor="reading-time" className="block text-xs font-semibold text-slate-600 mb-1.5">
                Hora
              </label>
              <input
                id="reading-time"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full h-11 px-3 text-sm font-mono text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-600"
              />
            </div>
          </div>

          {/* Notes */}
          <div>
            <label htmlFor="reading-notes" className="block text-xs font-semibold text-slate-600 mb-1.5">
              Observaciones (opcional)
            </label>
            <input
              id="reading-notes"
              type="text"
              maxLength={300}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Lectura tomada antes del riego / limpieza"
              className="w-full h-11 px-3 text-sm text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-600"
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
              className="flex-1 h-12 rounded-xl border border-slate-300 text-slate-700 font-semibold text-sm hover:bg-slate-50 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="flex-[2] h-12 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white font-semibold text-sm transition-colors"
            >
              {isSaving ? 'Guardando...' : editingReading ? 'Guardar cambios' : 'Guardar lectura'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
