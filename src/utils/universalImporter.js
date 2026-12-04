import * as XLSX from 'xlsx';
import { generateRandomPortalPin, normalizarTelefono } from './storage.js';
import { addDaysISO, toISODate } from './memberEnrich.js';

export const IMPORT_TARGET_FIELDS = [
  { key: 'ignore', label: '— Ignorar columna —' },
  { key: 'nombre', label: 'Nombre / Socio *' },
  { key: 'telefono', label: 'Teléfono / Celular' },
  { key: 'tarifaHabitual', label: 'Plan / Membresía' },
  { key: 'fechaVencimiento', label: 'Vencimiento / Fecha Fin' },
  { key: 'montoHabitualMXN', label: 'Monto / Precio' },
  { key: 'estadoRaw', label: 'Estado' },
  { key: 'huellaId', label: 'Huella / ID Huella' },
  { key: 'objetivo', label: 'Objetivo' },
  { key: 'estaturaCm', label: 'Estatura (cm)' },
  { key: 'notas', label: 'Notas' },
];

const HEADER_MATCHERS = [
  {
    field: 'nombre',
    patterns: ['nombre', 'socio', 'cliente', 'miembro', 'alumno', 'full name', 'name'],
  },
  {
    field: 'telefono',
    patterns: ['telefono', 'tel', 'celular', 'cel', 'whatsapp', 'wa', 'movil', 'phone'],
  },
  {
    field: 'fechaVencimiento',
    patterns: ['vencimiento', 'fecha fin', 'vence', 'expira', 'vigencia', 'caducidad', 'expiry', 'end date'],
  },
  {
    field: 'tarifaHabitual',
    patterns: ['plan', 'membresia', 'tarifa', 'mensualidad', 'paquete', 'membership'],
  },
  {
    field: 'montoHabitualMXN',
    patterns: ['monto', 'precio', 'costo', 'importe', 'amount', 'price'],
  },
  {
    field: 'estadoRaw',
    patterns: ['estado', 'estatus', 'status', 'situacion'],
  },
  {
    field: 'huellaId',
    patterns: ['id huella', 'huella', 'fingerprint', 'biometrico'],
  },
  { field: 'objetivo', patterns: ['objetivo', 'meta', 'goal', 'proposito'] },
  { field: 'estaturaCm', patterns: ['estatura', 'altura', 'cm', 'height'] },
  { field: 'notas', patterns: ['nota', 'notas', 'observacion', 'comentario', 'recomendacion', 'notes'] },
];

function normHeader(text = '') {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .trim();
}

export function autoDetectColumnMapping(headers = []) {
  const mapping = {};
  const usedFields = new Set();

  headers.forEach((rawHeader, idx) => {
    const clean = normHeader(rawHeader);
    let matched = 'ignore';
    for (const rule of HEADER_MATCHERS) {
      if (usedFields.has(rule.field)) continue;
      if (rule.patterns.some((p) => clean === p || clean.includes(p))) {
        matched = rule.field;
        usedFields.add(rule.field);
        break;
      }
    }
    mapping[idx] = matched;
  });

  return mapping;
}

export function parseCsvText(rawText = '') {
  const text = String(rawText || '').replace(/^\uFEFF/, '').trim();
  if (!text) return { headers: [], rows: [] };

  const firstLine = text.split(/\r?\n/)[0] || '';
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const delimiter = tabCount > commaCount && tabCount > semiCount ? '\t' : semiCount > commaCount ? ';' : ',';

  const parsedRows = [];
  let currentRow = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];
    if (ch === '"') {
      if (inQuotes && next === '"') {
        currentCell += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes && ch === delimiter) {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (!inQuotes && (ch === '\n' || ch === '\r')) {
      if (ch === '\r' && next === '\n') i += 1;
      currentRow.push(currentCell.trim());
      if (currentRow.some((c) => c !== '')) parsedRows.push(currentRow);
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += ch;
    }
  }
  currentRow.push(currentCell.trim());
  if (currentRow.some((c) => c !== '')) parsedRows.push(currentRow);

  if (parsedRows.length === 0) return { headers: [], rows: [] };
  const headers = parsedRows[0].map((h, i) => h || `Columna ${i + 1}`);
  const rows = parsedRows.slice(1).map((r) => headers.map((_, idx) => r[idx] ?? ''));
  return { headers, rows };
}

function decodeXmlEntities(str = '') {
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)));
}

function colRefToIndex(ref = '') {
  const letters = String(ref).replace(/[^A-Z]/gi, '').toUpperCase();
  let idx = 0;
  for (let i = 0; i < letters.length; i += 1) {
    idx = idx * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, idx - 1);
}

async function inflateRawBytes(bytes) {
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const res = await new Response(ds.readable).arrayBuffer();
    return new Uint8Array(res);
  }
  // Node.js fallback (useful in verification / SSR)
  const nodeZlibSpecifier = ['node', 'zlib'].join(':');
  const zlib = await import(/* @vite-ignore */ nodeZlibSpecifier);
  return new Uint8Array(zlib.inflateRawSync(bytes));
}

function readUint16LE(buf, offset) {
  return buf[offset] | (buf[offset + 1] << 8);
}

function readUint32LE(buf, offset) {
  return (buf[offset] | (buf[offset + 1] << 8) | (buf[offset + 2] << 16) | (buf[offset + 3] << 24)) >>> 0;
}

async function unzipXlsxEntries(arrayBuffer) {
  const buf = new Uint8Array(arrayBuffer);
  // Locate End of Central Directory signature 0x06054b50
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i -= 1) {
    if (readUint32LE(buf, i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Archivo .xlsx inválido (no se encontró cabecera ZIP).');
  }
  const cdOffset = readUint32LE(buf, eocdOffset + 16);
  const totalEntries = readUint16LE(buf, eocdOffset + 10);
  const entries = new Map();
  const decoder = new TextDecoder('utf-8');

  let ptr = cdOffset;
  for (let n = 0; n < totalEntries && ptr < eocdOffset; n += 1) {
    if (readUint32LE(buf, ptr) !== 0x02014b50) break;
    const method = readUint16LE(buf, ptr + 10);
    const compSize = readUint32LE(buf, ptr + 20);
    const nameLen = readUint16LE(buf, ptr + 28);
    const extraLen = readUint16LE(buf, ptr + 30);
    const commentLen = readUint16LE(buf, ptr + 32);
    const localHeaderOffset = readUint32LE(buf, ptr + 42);
    const name = decoder.decode(buf.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;

    if (
      name === 'xl/sharedStrings.xml' ||
      /^xl\/worksheets\/sheet\d+\.xml$/i.test(name)
    ) {
      const lfhNameLen = readUint16LE(buf, localHeaderOffset + 26);
      const lfhExtraLen = readUint16LE(buf, localHeaderOffset + 28);
      const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
      const compSlice = buf.subarray(dataStart, dataStart + compSize);
      const rawBytes = method === 0 ? compSlice : await inflateRawBytes(compSlice);
      entries.set(name, decoder.decode(rawBytes));
    }
  }
  return entries;
}

export async function parseXlsxArrayBuffer(arrayBuffer) {
  try {
    const workbook = XLSX.read(arrayBuffer, { type: 'array', cellDates: false });
    const firstSheetName = workbook.SheetNames?.[0];
    if (!firstSheetName) {
      throw new Error('El archivo Excel no contiene hojas de cálculo.');
    }
    const worksheet = workbook.Sheets[firstSheetName];
    const matrix = XLSX.utils.sheet_to_json(worksheet, {
      header: 1,
      raw: true,
      defval: '',
    });
    const grid = (matrix || [])
      .map((r) => (Array.isArray(r) ? r.map((cell) => String(cell ?? '').trim()) : []))
      .filter((r) => r.some((cell) => cell !== ''));
    if (grid.length === 0) return { headers: [], rows: [] };
    const maxCols = Math.max(...grid.map((r) => r.length));
    const headers = Array.from({ length: maxCols }, (_, i) => grid[0][i] || `Columna ${i + 1}`);
    const rows = grid.slice(1).map((r) => Array.from({ length: maxCols }, (_, i) => r[i] ?? ''));
    return { headers, rows };
  } catch (xlsxErr) {
    // ZIP/XML fallback if needed
    const entries = await unzipXlsxEntries(arrayBuffer);
    const sharedStrings = [];
    const ssXml = entries.get('xl/sharedStrings.xml');
    if (ssXml) {
      const siMatches = ssXml.match(/<si\b[^>]*>[\s\S]*?<\/si>/g) || [];
      for (const si of siMatches) {
        const tMatches = si.match(/<t\b[^>]*>([\s\S]*?)<\/t>/g) || [];
        const text = tMatches.map((m) => decodeXmlEntities(m.replace(/<[^>]+>/g, ''))).join('');
        sharedStrings.push(text);
      }
    }

    const sheetKey =
      entries.get('xl/worksheets/sheet1.xml')
        ? 'xl/worksheets/sheet1.xml'
        : [...entries.keys()].find((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k));

    if (!sheetKey) {
      throw new Error(xlsxErr?.message || 'El archivo .xlsx no contiene hojas de cálculo legibles.');
    }

    const sheetXml = entries.get(sheetKey);
    const rowMatches = sheetXml.match(/<row\b[^>]*>[\s\S]*?<\/row>/g) || [];
    const grid = [];

    for (const rowXml of rowMatches) {
      const rowArr = [];
      const cellMatches = rowXml.match(/<c\b[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g) || [];
      for (const cellXml of cellMatches) {
        const refMatch = cellXml.match(/\br="([A-Z]+\d+)"/i);
        const typeMatch = cellXml.match(/\bt="([^"]+)"/);
        const colIdx = refMatch ? colRefToIndex(refMatch[1]) : rowArr.length;
        const cellType = typeMatch ? typeMatch[1] : 'n';

        let val = '';
        if (cellType === 'inlineStr') {
          const tMatch = cellXml.match(/<t\b[^>]*>([\s\S]*?)<\/t>/);
          val = tMatch ? decodeXmlEntities(tMatch[1]) : '';
        } else {
          const vMatch = cellXml.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
          const rawVal = vMatch ? decodeXmlEntities(vMatch[1]) : '';
          if (cellType === 's') {
            val = sharedStrings[Number(rawVal)] ?? '';
          } else {
            val = rawVal;
          }
        }
        rowArr[colIdx] = String(val ?? '').trim();
      }
      if (rowArr.some((c) => c !== undefined && c !== '')) {
        grid.push(rowArr.map((c) => c ?? ''));
      }
    }

    if (grid.length === 0) return { headers: [], rows: [] };
    const maxCols = Math.max(...grid.map((r) => r.length));
    const headers = Array.from({ length: maxCols }, (_, i) => grid[0][i] || `Columna ${i + 1}`);
    const rows = grid.slice(1).map((r) => Array.from({ length: maxCols }, (_, i) => r[i] ?? ''));
    return { headers, rows };
  }
}

export async function parseSpreadsheetFile(file) {
  if (!file) throw new Error('Selecciona un archivo .xlsx, .xls o .csv.');
  const name = String(file.name || '').toLowerCase();
  if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
    const buffer = await file.arrayBuffer();
    return parseXlsxArrayBuffer(buffer);
  }
  const text = await file.text();
  return parseCsvText(text);
}

export function normalizeImportedDate(raw) {
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return { iso: toISODate(raw), valid: true };
  }
  const val = String(raw ?? '').trim();
  if (!val) return { iso: addDaysISO(toISODate(), 30), valid: true, assumedDefault: true };

  if (/^\d{4}[-/]\d{2}[-/]\d{2}$/.test(val)) {
    const isoNorm = val.replace(/\//g, '-');
    const ms = Date.parse(`${isoNorm}T12:00:00`);
    return Number.isFinite(ms) ? { iso: isoNorm, valid: true } : { iso: '', valid: false };
  }

  const slashMatch = val.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (slashMatch) {
    const day = Number(slashMatch[1]);
    const month = Number(slashMatch[2]);
    let year = Number(slashMatch[3]);
    if (year < 100) year += 2000;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      return { iso, valid: true };
    }
    return { iso: '', valid: false };
  }

  // Excel serial date (days since 1899-12-30)
  if (/^\d{5}(?:\.\d+)?$/.test(val)) {
    const serial = Math.floor(Number(val));
    if (serial > 30000 && serial < 70000) {
      const utc = new Date(Date.UTC(1899, 11, 30) + serial * 86400000);
      const iso = `${utc.getUTCFullYear()}-${String(utc.getUTCMonth() + 1).padStart(2, '0')}-${String(
        utc.getUTCDate()
      ).padStart(2, '0')}`;
      return { iso, valid: true };
    }
  }

  return { iso: '', valid: false };
}

function normalizeImportedPlan(raw) {
  const low = normHeader(raw);
  if (low.includes('semana') || low.includes('semanal')) return 'Semana';
  if (low.includes('visita') || low.includes('dia')) return 'Visita';
  return 'Mensualidad';
}

function normalizeImportedGoal(raw) {
  const low = normHeader(raw);
  if (low.includes('grasa') || low.includes('defin') || low.includes('bajar')) return 'Pérdida de grasa';
  if (low.includes('fuerza')) return 'Fuerza';
  if (low.includes('hipertrof')) return 'Hipertrofia';
  if (low.includes('mant')) return 'Mantenimiento';
  return String(raw || '').trim() || 'Ganar masa muscular';
}

export function validateAndPreviewImportRows({
  rows = [],
  columnMap = {},
  existingMembers = [],
  gymId = 'gym-centro-01',
  preciosPlanes = { Mensualidad: 750, Semana: 260, Visita: 90 },
}) {
  const existingPhones = new Set(
    (existingMembers || [])
      .filter((m) => (m.gym_id || gymId) === gymId)
      .map((m) => normalizarTelefono(m.telefono || ''))
      .filter(Boolean)
  );
  const existingNames = new Set(
    (existingMembers || [])
      .filter((m) => (m.gym_id || gymId) === gymId)
      .map((m) => normHeader(m.nombre || ''))
      .filter(Boolean)
  );
  const seenPhones = new Set();
  const seenNames = new Set();

  const fieldIndex = {};
  Object.entries(columnMap || {}).forEach(([colIdx, fieldKey]) => {
    if (fieldKey && fieldKey !== 'ignore' && fieldIndex[fieldKey] === undefined) {
      fieldIndex[fieldKey] = Number(colIdx);
    }
  });

  return (rows || []).map((row, idx) => {
    const pick = (key) =>
      fieldIndex[key] !== undefined ? String(row[fieldIndex[key]] ?? '').trim() : '';

    const nombre = pick('nombre');
    const rawPhone = pick('telefono');
    const telefono = normalizarTelefono(rawPhone);
    const rawDate = pick('fechaVencimiento');
    const parsedDate = normalizeImportedDate(rawDate);
    const tarifaHabitual = normalizeImportedPlan(pick('tarifaHabitual'));
    const rawAmountNum = Number(pick('montoHabitualMXN').replace(/[^\d.]/g, ''));
    const montoHabitualMXN =
      Number.isFinite(rawAmountNum) && rawAmountNum > 0
        ? Math.round(rawAmountNum)
        : preciosPlanes[tarifaHabitual] || 750;
    const estadoRaw = pick('estadoRaw');
    const huellaId = pick('huellaId');
    const objetivo = normalizeImportedGoal(pick('objetivo'));
    const rawHeight = Number(pick('estaturaCm').replace(/[^\d.]/g, ''));
    const estaturaCm =
      Number.isFinite(rawHeight) && rawHeight >= 100 && rawHeight <= 250
        ? Math.round(rawHeight)
        : null;
    const notas = [pick('notas'), estadoRaw ? `Estado importado: ${estadoRaw}` : '']
      .filter(Boolean)
      .join(' · ')
      .slice(0, 240);

    const pinPortal =
      telefono && telefono.length >= 4
        ? telefono.slice(-4)
        : generateRandomPortalPin();

    const errors = [];
    let status = 'listo';

    if (!nombre || nombre.length < 2) {
      status = 'error';
      errors.push('Nombre obligatorio');
    }
    if (rawPhone && (!telefono || telefono.length < 10)) {
      status = 'error';
      errors.push('Teléfono inválido (<10 dígitos)');
    }
    if (!parsedDate.valid) {
      status = 'error';
      errors.push('Fecha inválida');
    }

    const cleanNameKey = normHeader(nombre);
    if (status === 'listo') {
      if (telefono && (existingPhones.has(telefono) || seenPhones.has(telefono))) {
        status = 'duplicado';
        errors.push(`Teléfono duplicado (${telefono})`);
      } else if (!telefono && cleanNameKey && (existingNames.has(cleanNameKey) || seenNames.has(cleanNameKey))) {
        status = 'duplicado';
        errors.push('Socio duplicado (mismo nombre)');
      }
    }

    if (status === 'listo') {
      if (telefono) seenPhones.add(telefono);
      if (cleanNameKey) seenNames.add(cleanNameKey);
    }

    return {
      rowIndex: idx + 1,
      valid: status === 'listo',
      status,
      reason: errors.join(' · ') || 'Listo para importar',
      memberPayload: {
        gym_id: gymId,
        nombre,
        telefono: telefono || '',
        pinPortal,
        huellaId,
        fechaVencimiento: parsedDate.iso || addDaysISO(toISODate(), 30),
        tarifaHabitual,
        montoHabitualMXN,
        objetivo,
        estaturaCm,
        notasRecomendacion: notas,
      },
    };
  });
}

export function buildCsvTemplateContent() {
  const header = 'Nombre completo,Telefono,Plan,Vencimiento,Monto,Estado,ID Huella,Objetivo,Estatura cm,Notas';
  const rows = [
    'Ana López Pérez,5512345678,Mensualidad,2026-12-31,750,Activo,FP-101,Perder grasa,165,Prefiere cardio ligero al final',
    'Luis Ramírez Soto,+52 971 222 3344,Mensualidad,15/01/2027,750,Activo,,Ganar músculo,176,Priorizar espalda y hombro',
  ];
  return `\uFEFF${header}\n${rows.join('\n')}\n`;
}

export function buildXlsxTemplateAoA() {
  return [
    ['Nombre', 'Telefono', 'Plan', 'Vencimiento', 'Monto', 'Estado', 'ID Huella', 'Objetivo', 'Estatura cm', 'Notas'],
    ['Ana López Pérez', '5512345678', 'Mensualidad', '2026-12-31', 750, 'Activo', 'FP-101', 'Perder grasa', 165, 'Prefiere cardio ligero al final'],
    ['Luis Ramírez Soto', '9712223344', 'Mensualidad', '2027-01-15', 750, 'Activo', '', 'Ganar músculo', 176, 'Priorizar espalda y hombro'],
  ];
}

export function downloadImportTemplateXlsx() {
  if (typeof window === 'undefined') return;
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(buildXlsxTemplateAoA());
  ws['!cols'] = [
    { wch: 22 },
    { wch: 15 },
    { wch: 14 },
    { wch: 14 },
    { wch: 10 },
    { wch: 12 },
    { wch: 12 },
    { wch: 20 },
    { wch: 12 },
    { wch: 28 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Socios');
  XLSX.writeFile(wb, 'plantilla_socios_jso.xlsx');
}

export function downloadImportTemplateCsv() {
  if (typeof window === 'undefined') return;
  const blob = new Blob([buildCsvTemplateContent()], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'plantilla_socios_jso.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
