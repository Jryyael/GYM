export type ShiftName = 'Matutino' | 'Vespertino' | 'Fin de Semana';

/** Normaliza etiquetas heredadas de turno hacia el catálogo estándar. */
export function normalizeShiftLabel(raw?: unknown): ShiftName | null {
  const clean = String(raw || '').trim().toLowerCase();
  if (!clean) return null;
  if (clean === 'vespertino') return 'Vespertino';
  if (clean === 'fin de semana' || clean === 'findesemana') return 'Fin de Semana';
  if (clean === 'matutino') return 'Matutino';
  return null;
}

/**
 * Calcula automáticamente el turno activo según el día y hora real del sistema:
 * - Sábado (6) o Domingo (0): "Fin de Semana"
 * - Lunes a Viernes antes de las 14:00: "Matutino"
 * - Lunes a Viernes desde las 14:00: "Vespertino"
 */
export function detectShiftFromDate(now: Date = new Date()): ShiftName {
  const safeDate = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  const day = safeDate.getDay();
  if (day === 0 || day === 6) {
    return 'Fin de Semana';
  }
  const hour = safeDate.getHours();
  return hour < 14 ? 'Matutino' : 'Vespertino';
}

export interface ResolvedShiftInfo {
  /** Turno calculado en tiempo real por reloj y calendario del sistema. */
  detectedShift: ShiftName;
  /** Turno abierto de la sesión de caja actual si pertenece a un bloque anterior distinto. */
  previousOpenShift: ShiftName | null;
  /** Turno vigente mostrado/operado (coincide con el reloj salvo sesión previa aún abierta). */
  effectiveShift: ShiftName;
}

/**
 * Resuelve el estado del turno actual sin permitir selección manual de bloques inválidos.
 */
export function resolveAutoShiftInfo({
  cashShiftSession,
  currentShift,
  now = new Date(),
}: {
  cashShiftSession?: { isOpen?: boolean; turno?: string } | null;
  currentShift?: string | { turno?: string } | null;
  now?: Date;
} = {}): ResolvedShiftInfo {
  const detectedShift = detectShiftFromDate(now);
  const isOpen = cashShiftSession ? cashShiftSession.isOpen !== false : false;
  const sessionShift =
    normalizeShiftLabel(cashShiftSession?.turno) ||
    normalizeShiftLabel(typeof currentShift === 'string' ? currentShift : currentShift?.turno);

  const previousOpenShift =
    isOpen && sessionShift && sessionShift !== detectedShift ? sessionShift : null;

  return {
    detectedShift,
    previousOpenShift,
    effectiveShift: detectedShift,
  };
}
