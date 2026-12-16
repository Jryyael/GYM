import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Upload,
} from 'lucide-react';
import {
  IMPORT_TARGET_FIELDS,
  autoDetectColumnMapping,
  downloadImportTemplateXlsx,
  parseSpreadsheetFile,
  validateAndPreviewImportRows,
} from '../utils/universalImporter';
import { DEFAULT_GYM_ID } from '../utils/storage';

export default function DataMigrationWizard({
  gymConfig,
  existingMembers = [],
  theme,
  canImport = true,
  onImportMembersBulk,
}) {
  const gymId = gymConfig?.gym_id || DEFAULT_GYM_ID;
  const fileInputRef = useRef(null);

  const [step, setStep] = useState(1);
  const [fileName, setFileName] = useState('');
  const [headers, setHeaders] = useState([]);
  const [rawRows, setRawRows] = useState([]);
  const [columnMap, setColumnMap] = useState({});
  const [parseError, setParseError] = useState('');
  const [isImporting, setIsImporting] = useState(false);
  const [importResult, setImportResult] = useState(null);

  const previewRows = useMemo(() => {
    if (rawRows.length === 0) return [];
    return validateAndPreviewImportRows({
      rows: rawRows,
      columnMap,
      existingMembers,
      gymId,
      preciosPlanes: gymConfig?.preciosPlanes,
    });
  }, [rawRows, columnMap, existingMembers, gymId, gymConfig?.preciosPlanes]);

  const validCount = useMemo(
    () => previewRows.filter((r) => r.valid).length,
    [previewRows]
  );
  const omittedCount = previewRows.length - validCount;

  const handleFileSelected = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError('');
    setImportResult(null);
    try {
      const parsed = await parseSpreadsheetFile(file);
      if (!parsed.headers || parsed.headers.length === 0 || parsed.rows.length === 0) {
        setParseError('El archivo está vacío o no tiene filas de datos debajo de los encabezados.');
        return;
      }
      setFileName(file.name);
      setHeaders(parsed.headers);
      setRawRows(parsed.rows);
      setColumnMap(autoDetectColumnMapping(parsed.headers));
      setStep(2);
    } catch (err) {
      setParseError(err?.message || 'No se pudo leer el archivo .csv o .xlsx.');
    } finally {
      e.target.value = '';
    }
  };

  const handleExecuteImport = async () => {
    if (!canImport || isImporting || validCount === 0) return;
    setIsImporting(true);
    setParseError('');
    try {
      const res = await onImportMembersBulk?.(previewRows);
      setImportResult(
        res || {
          importedCount: validCount,
          skippedCount: omittedCount,
          message: `${validCount} socios importados, ${omittedCount} omitidos por duplicado/error.`,
        }
      );
      setStep(4);
    } catch (err) {
      setParseError(err?.message || 'Error al importar socios.');
    } finally {
      setIsImporting(false);
    }
  };

  const handleReset = () => {
    setStep(1);
    setFileName('');
    setHeaders([]);
    setRawRows([]);
    setColumnMap({});
    setParseError('');
    setImportResult(null);
  };

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white text-zinc-900 p-5 sm:p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-zinc-900 flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-[#E10600]" /> Importar Datos / Migración Universal (CSV / Excel)
          </h2>
          <p className="text-xs text-zinc-600 mt-0.5">
            Migra socios de otro sistema a <strong className="text-zinc-900">{gymConfig?.nombreGym || 'BLACK HORSE'}</strong> normalizando teléfonos, validando duplicados y generando PIN automático de 4 dígitos.
          </p>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] font-bold">
          {[1, 2, 3, 4].map((n) => (
            <span
              key={n}
              className={`rounded-full px-2.5 py-1 border ${
                step === n
                  ? 'border-[#E10600] bg-[#E10600] text-white'
                  : step > n
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-zinc-200 bg-slate-50 text-zinc-500'
              }`}
            >
              Paso {n}
            </span>
          ))}
        </div>
      </div>

      {parseError && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700 flex items-center gap-2"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-[#E10600]" />
          <span>{parseError}</span>
        </div>
      )}

      {/* Paso 1: Subir archivo o descargar plantilla */}
      {step === 1 && (
        <div className="rounded-xl border border-dashed border-zinc-300 bg-slate-50 p-5 text-center space-y-3">
          <Upload className="h-7 w-7 text-zinc-400 mx-auto" />
          <div className="space-y-1">
            <div className="text-sm font-bold text-zinc-900">
              Paso 1: Sube tu archivo Excel (.xlsx, .xls) o .CSV
            </div>
            <p className="text-xs text-zinc-600 max-w-md mx-auto">
              Acepta columnas flexibles (Nombre/Socio, Teléfono/Celular, Plan, Vencimiento, Monto, Estado, Huella) o descarga la plantilla Excel.
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv,.tsv,.txt"
            onChange={handleFileSelected}
            className="hidden"
          />

          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={!canImport}
              onClick={() => fileInputRef.current?.click()}
              className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl bg-[#E10600] px-4 py-2 text-xs font-bold text-white hover:brightness-110 disabled:opacity-40 cursor-pointer shadow-sm"
            >
              <Upload className="h-3.5 w-3.5" /> Seleccionar archivo (.xlsx / .xls / .csv)
            </button>

            <button
              type="button"
              onClick={downloadImportTemplateXlsx}
              className="whitespace-nowrap inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-4 py-2 text-xs font-bold text-zinc-900 hover:border-zinc-500 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" /> Descargar Plantilla Excel (.xlsx)
            </button>
          </div>
        </div>
      )}

      {/* Paso 2: Mapeo inteligente de columnas */}
      {step === 2 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-slate-50 px-3.5 py-2.5 text-xs text-zinc-700">
            <span>
              Archivo: <strong className="text-zinc-900">{fileName}</strong> ·{' '}
              <strong className="font-mono text-zinc-900">{rawRows.length}</strong> fila(s) detectadas
            </span>
            <button
              type="button"
              onClick={handleReset}
              className="text-xs font-bold text-zinc-700 underline hover:text-zinc-900 cursor-pointer"
            >
              Cambiar archivo
            </button>
          </div>

          <div className="text-xs font-bold uppercase tracking-wider text-zinc-600">
            Paso 2: Empareja las columnas de tu archivo con el sistema
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {headers.map((h, idx) => (
              <div
                key={`map-${idx}`}
                className="rounded-xl border border-zinc-200 bg-slate-50 p-3 flex flex-col justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-extrabold text-zinc-900 truncate">{h}</div>
                  <div className="text-[11px] text-zinc-500 truncate">
                    Ej: {rawRows[0]?.[idx] || '—'}
                  </div>
                </div>
                <select
                  value={columnMap[idx] || 'ignore'}
                  onChange={(e) =>
                    setColumnMap((prev) => ({ ...prev, [idx]: e.target.value }))
                  }
                  className="w-full rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-900 focus:border-[#E10600] focus:outline-none"
                >
                  {IMPORT_TARGET_FIELDS.map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={handleReset}
              className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-bold text-zinc-700 hover:border-zinc-400 cursor-pointer"
            >
              Volver
            </button>
            <button
              type="button"
              onClick={() => setStep(3)}
              className="rounded-xl bg-[#E10600] px-4 py-2 text-xs font-bold text-white hover:brightness-110 cursor-pointer"
            >
              Continuar a validación y vista previa →
            </button>
          </div>
        </div>
      )}

      {/* Paso 3: Limpieza, validación y vista previa */}
      {step === 3 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold uppercase tracking-wider text-zinc-600">
              Paso 3: Vista previa y detección de duplicados
            </div>
            <div className="flex items-center gap-2 text-xs font-bold">
              <span className="rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 px-2.5 py-0.5">
                {validCount} listos
              </span>
              <span className="rounded-full bg-amber-50 border border-amber-200 text-amber-800 px-2.5 py-0.5">
                {omittedCount} omitidos (duplicado/error)
              </span>
            </div>
          </div>

          <div className="w-full overflow-x-auto rounded-xl border border-zinc-200 max-h-64 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-200 bg-slate-50 text-[11px] font-bold uppercase text-zinc-600">
                  <th className="py-2 px-3">#</th>
                  <th className="py-2 px-3">Nombre</th>
                  <th className="py-2 px-3">Tel (10 díg.)</th>
                  <th className="py-2 px-3">PIN</th>
                  <th className="py-2 px-3">Vence</th>
                  <th className="py-2 px-3">Estatus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 bg-white">
                {previewRows.slice(0, 50).map((row) => (
                  <tr key={row.rowIndex} className={row.valid ? '' : 'bg-red-50'}>
                    <td className="py-2 px-3 font-mono text-zinc-500">{row.rowIndex}</td>
                    <td className="py-2 px-3 font-bold text-zinc-900">
                      {row.memberPayload.nombre || '—'}
                    </td>
                    <td className="py-2 px-3 font-mono text-zinc-700">
                      {row.memberPayload.telefono || 'Sin tel.'}
                    </td>
                    <td className="py-2 px-3 font-mono font-bold text-zinc-900">
                      {row.memberPayload.pinPortal}
                    </td>
                    <td className="py-2 px-3 font-mono text-zinc-700">{row.memberPayload.fechaVencimiento}</td>
                    <td className="py-2 px-3">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          row.valid
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-red-50 text-red-700 border border-red-200'
                        }`}
                      >
                        {row.reason}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-bold text-zinc-700 hover:border-zinc-400 cursor-pointer"
            >
              ← Ajustar columnas
            </button>
            <button
              type="button"
              disabled={!canImport || isImporting || validCount === 0}
              onClick={handleExecuteImport}
              className="whitespace-nowrap rounded-xl bg-[#E10600] px-5 py-2.5 text-xs font-extrabold text-white hover:brightness-110 disabled:opacity-40 cursor-pointer shadow-sm"
            >
              {isImporting
                ? 'Importando...'
                : `Importar ${validCount} socio(s) válidos y guardar`}
            </button>
          </div>
        </div>
      )}

      {/* Paso 4: Resumen final */}
      {step === 4 && importResult && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 space-y-3">
          <div className="flex items-center gap-2 text-emerald-800 font-extrabold text-sm">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            Se importaron {importResult.importedCount} socios correctamente
          </div>
          <p className="text-xs font-semibold text-emerald-700">
            {importResult.omittedCount ?? importResult.skippedCount ?? 0} fila(s) omitidas por
            duplicado o datos incompletos. Ya están disponibles en Membresías, Acceso y /mi-gym.
          </p>
          <button
            type="button"
            onClick={handleReset}
            className="rounded-xl border border-emerald-300 bg-white px-4 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
          >
            Importar otro archivo
          </button>
        </div>
      )}
    </section>
  );
}
