import * as XLSX from 'xlsx';
import { addDaysISO, toISODate } from './memberEnrich';

function normalizeHeaderKey(key = '') {
  return String(key || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function cleanTextFragment(val) {
  if (val === undefined || val === null) return '';
  if (typeof val === 'number' && Number.isNaN(val)) return '';
  const str = String(val).trim();
  if (!str || /^undefined$/i.test(str) || /^nan$/i.test(str) || /^null$/i.test(str)) {
    return '';
  }
  return str.replace(/\s+/g, ' ').trim();
}

export function cleanExcelPhone(rawPhone) {
  const raw = cleanTextFragment(rawPhone);
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 10) return '';
  return digits.slice(-10);
}

function parseExcelCreatedDate(rawDate, fallbackISO) {
  if (!rawDate && rawDate !== 0) return fallbackISO;
  if (rawDate instanceof Date && !Number.isNaN(rawDate.getTime())) {
    return toISODate(rawDate);
  }
  if (typeof rawDate === 'number' && rawDate > 20000 && rawDate < 90000) {
    // Excel serial date epoch (1899-12-30)
    const ms = Math.round((rawDate - 25569) * 86400 * 1000);
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) return toISODate(d);
  }
  const str = cleanTextFragment(rawDate);
  if (!str) return fallbackISO;
  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }
  const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/);
  if (dmyMatch) {
    const yr = dmyMatch[3].length === 2 ? `20${dmyMatch[3]}` : dmyMatch[3];
    return `${yr}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
  }
  return fallbackISO;
}

function resolveCell(normalizedRow, candidates = []) {
  for (const key of candidates) {
    const hit = normalizedRow[key];
    if (hit !== undefined && hit !== null && String(hit).trim() !== '') {
      return hit;
    }
  }
  return '';
}

/**
 * Convierte filas crudas de Excel (`333.xlsx` / `.xlsx` / `.csv`) en registros de socios J$O.
 * Columnas soportadas: Identificador, Clave, Nombre, Paterno, Materno, Teléfono, Correo electrónico, Fecha de creación, Estado.
 */
export function normalizeExcelMemberRows(rawRows = [], now = new Date()) {
  const today = toISODate(now);
  const nowIso = now.toISOString();
  const activeExpiryFallback = addDaysISO(today, 30);
  const inactiveExpiryFallback = addDaysISO(today, -1);

  const dedupedById = new Map();

  (Array.isArray(rawRows) ? rawRows : []).forEach((row, index) => {
    if (!row || typeof row !== 'object') return;
    const norm = {};
    for (const [k, v] of Object.entries(row)) {
      norm[normalizeHeaderKey(k)] = v;
    }

    const identificador = cleanTextFragment(
      resolveCell(norm, ['identificador', 'id', 'folio'])
    );
    const clave = cleanTextFragment(
      resolveCell(norm, ['clave', 'codigo', 'numerosocio', 'nosocio'])
    );
    const nombrePart = cleanTextFragment(resolveCell(norm, ['nombre', 'nombres']));
    const paternoPart = cleanTextFragment(resolveCell(norm, ['paterno', 'apellidopaterno']));
    const maternoPart = cleanTextFragment(resolveCell(norm, ['materno', 'apellidomaterno']));
    const fullName = [nombrePart, paternoPart, maternoPart]
      .filter(Boolean)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();

    const codeKey = String(clave || identificador || '').trim();
    if (!codeKey && !fullName) return;

    const cleanCode = codeKey || String(index + 1);
    const memberId = cleanCode.startsWith('socio_') ? cleanCode : `socio_${cleanCode}`;
    const resolvedName = fullName || `Socio ${cleanCode}`;
    const phone = cleanExcelPhone(
      resolveCell(norm, ['telefono', 'celular', 'whatsapp', 'tel', 'phone'])
    );
    const email = cleanTextFragment(
      resolveCell(norm, ['correoelectronico', 'correo', 'email'])
    );
    const createdDate = parseExcelCreatedDate(
      resolveCell(norm, ['fechadecreacion', 'fechacreacion', 'fechaalta', 'fechainicio']),
      today
    );
    const rawEstado = cleanTextFragment(resolveCell(norm, ['estado', 'status', 'estatus']));
    const status = rawEstado.toLowerCase() === 'activo' ? 'active' : 'inactive';

    dedupedById.set(memberId, {
      id: memberId,
      gym_id: 'default',
      claveSocio: cleanCode,
      identificadorOrigen: identificador,
      name: resolvedName,
      nombre: resolvedName,
      paterno: paternoPart,
      materno: maternoPart,
      phone,
      telefono: phone,
      correo: email,
      email,
      pin: '1234',
      pinPortal: '1234',
      status,
      estado: rawEstado || (status === 'active' ? 'Activo' : 'Inactivo'),
      tarifaHabitual: 'Mensualidad',
      montoHabitualMXN: 750,
      fechaInicioGym: createdDate,
      fechaVencimiento: status === 'active' ? activeExpiryFallback : inactiveExpiryFallback,
      objetivo: 'Hipertrofia',
      nivel: 'Intermedio',
      diasPorSemana: 5,
      enPiso: false,
      asistenciasTotales: 0,
      renovacionesTotales: status === 'active' ? 1 : 0,
      updated_at: nowIso,
    });
  });

  const members = Array.from(dedupedById.values());
  const withPhoneCount = members.filter((m) => m.phone.length === 10).length;
  const pendingPhoneCount = members.length - withPhoneCount;

  return {
    members,
    totalCount: members.length,
    withPhoneCount,
    pendingPhoneCount,
    summary: `Importados ${members.length} socios (${withPhoneCount} con teléfono, ${pendingPhoneCount} pendientes de teléfono)`,
  };
}

/**
 * Lee un ArrayBuffer de archivo `.xlsx`, `.xls` o `.csv` con SheetJS y normaliza los socios.
 */
export function parseMembersExcelBuffer(arrayBuffer, now = new Date()) {
  const workbook = XLSX.read(arrayBuffer, { type: 'array', cellDates: true });
  const firstSheetName = workbook.SheetNames?.[0];
  if (!firstSheetName) {
    return {
      members: [],
      totalCount: 0,
      withPhoneCount: 0,
      pendingPhoneCount: 0,
      summary: 'Importados 0 socios (0 con teléfono, 0 pendientes de teléfono)',
    };
  }
  const worksheet = workbook.Sheets[firstSheetName];
  const rawRows = XLSX.utils.sheet_to_json(worksheet, { defval: '' });
  return normalizeExcelMemberRows(rawRows, now);
}
