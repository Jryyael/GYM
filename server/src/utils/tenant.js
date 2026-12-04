import { AppError } from './errors.js';

export const DEFAULT_GYM_ID = 'gym-centro-01';

export function normalizarTelefono(tel = '') {
  const digits = String(tel || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length > 10 && digits.startsWith('0052')) {
    return digits.slice(4).slice(-10);
  }
  if (digits.length > 10 && digits.startsWith('52')) {
    return digits.slice(2).slice(-10);
  }
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

export function resolveGymId(req, data) {
  const fromHeader =
    typeof req?.headers?.['x-gym-id'] === 'string' && req.headers['x-gym-id'].trim()
      ? req.headers['x-gym-id'].trim()
      : '';
  const fromQuery =
    typeof req?.query?.gym_id === 'string' && req.query.gym_id.trim()
      ? req.query.gym_id.trim()
      : '';
  const fromBody =
    typeof req?.body?.gym_id === 'string' && req.body.gym_id.trim()
      ? req.body.gym_id.trim()
      : '';
  if (fromHeader && fromQuery && fromHeader !== fromQuery) {
    throw new AppError('Conflicto de gimnasio (gym_id) en la petición.', 403, 'TENANT_MISMATCH');
  }
  if (fromHeader && fromBody && fromHeader !== fromBody) {
    throw new AppError('Conflicto de gimnasio (gym_id) en la petición.', 403, 'TENANT_MISMATCH');
  }
  return fromHeader || fromQuery || fromBody || data?.gym?.gym_id || DEFAULT_GYM_ID;
}

export function belongsToGym(record, gymId, fallbackGymId = DEFAULT_GYM_ID) {
  if (!record || typeof record !== 'object') return false;
  const recGymId = record.gym_id || fallbackGymId;
  return recGymId === gymId;
}

export function filterByGym(list = [], gymId, fallbackGymId = DEFAULT_GYM_ID) {
  if (!Array.isArray(list)) return [];
  return list.filter((item) => belongsToGym(item, gymId, fallbackGymId));
}

export function stampGymId(record, gymId = DEFAULT_GYM_ID) {
  if (!record || typeof record !== 'object') return record;
  return {
    ...record,
    gym_id: record.gym_id || gymId,
  };
}

export function deriveDefaultPortalPin(member = {}) {
  const explicitPin = member?.pinPortal ?? member?.pin ?? '';
  if (typeof explicitPin === 'string' && /^\d{4}$/.test(explicitPin.trim())) {
    return explicitPin.trim();
  }
  const cleanPhone = normalizarTelefono(member.telefono || '');
  if (cleanPhone.length >= 4) {
    return cleanPhone.slice(-4);
  }
  return '1234';
}

export function ensureMultiTenantStoreShape(data) {
  if (!data || typeof data !== 'object') return data;
  const activeGymId = data.gym?.gym_id || DEFAULT_GYM_ID;
  const defaultDiasApertura = {
    lunes: true,
    martes: true,
    miercoles: true,
    jueves: true,
    viernes: true,
    sabado: true,
    domingo: false,
  };
  data.gym = {
    ...(data.gym || {}),
    gym_id: activeGymId,
    diasApertura: {
      ...defaultDiasApertura,
      ...(data.gym?.diasApertura && typeof data.gym.diasApertura === 'object'
        ? data.gym.diasApertura
        : {}),
    },
  };

  if (!Array.isArray(data.gyms) || data.gyms.length === 0) {
    data.gyms = [
      {
        gym_id: activeGymId,
        nombreGym: data.gym.nombreGym || 'GymFlow Centro',
        whatsappNumero: data.gym.whatsappNumero || '525512345678',
        planSaas: 'pro',
      },
    ];
  } else if (!data.gyms.some((g) => g.gym_id === activeGymId)) {
    data.gyms.push({
      gym_id: activeGymId,
      nombreGym: data.gym.nombreGym || activeGymId,
      whatsappNumero: data.gym.whatsappNumero || '',
      planSaas: 'pro',
    });
  }

  const stampArray = (arr) =>
    Array.isArray(arr) ? arr.map((item) => stampGymId(item, activeGymId)) : [];

  data.members = stampArray(data.members).map((m) => ({
    ...m,
    pinPortal: deriveDefaultPortalPin(m),
  }));
  data.renewals = stampArray(data.renewals);
  data.products = stampArray(data.products);
  data.machines = stampArray(data.machines);
  data.accessLogs = stampArray(data.accessLogs);
  const defaultUsersBackfill = [
    {
      id: 'USR-ADMIN',
      nombre: 'Dueño / Administrador',
      email: 'admin@gymflow.mx',
      telefono: '5500000001',
      password: 'admin1234',
      rol: 'Admin',
      pin: '1234',
      activo: true,
      permisos: { editarRutinasCoach: true, atiendeRecepcion: true },
    },
    {
      id: 'USR-COACH',
      nombre: 'Coach Principal',
      email: 'coach@gymflow.mx',
      telefono: '5500000002',
      password: 'coach2222',
      rol: 'Coach',
      pin: '2222',
      activo: true,
      permisos: { editarRutinasCoach: true, atiendeRecepcion: false },
    },
    {
      id: 'USR-RECEP',
      nombre: 'Recepcionista Turno',
      email: 'recepcion@gymflow.mx',
      telefono: '5500000003',
      password: 'recep1234',
      rol: 'Recepcionista',
      pin: '1111',
      activo: true,
      permisos: { editarRutinasCoach: false, atiendeRecepcion: true },
    },
    {
      id: 'USR-STAFF',
      nombre: 'Recepción / Trabajador',
      email: 'trabajador@gymflow.mx',
      telefono: '5500000004',
      password: 'staff0000',
      rol: 'Trabajador',
      pin: '0000',
      activo: true,
      permisos: { editarRutinasCoach: false, atiendeRecepcion: true },
    },
  ];
  const defById = new Map(defaultUsersBackfill.map((d) => [d.id, d]));
  const rawUsers = stampArray(data.users).map((u) => {
    const def = defById.get(u.id);
    return {
      ...(def || {}),
      ...u,
      email: String(u.email || def?.email || '').trim().toLowerCase(),
      password:
        typeof u.password === 'string' && u.password.trim()
          ? u.password.trim()
          : def?.password || '',
      telefono: u.telefono || def?.telefono || '',
      pin: String(u.pin || def?.pin || '1234').trim(),
    };
  });
  for (const def of defaultUsersBackfill) {
    if (!rawUsers.some((u) => u.id === def.id || (u.email && u.email === def.email))) {
      rawUsers.push({ ...def, gym_id: activeGymId });
    }
  }
  data.users = rawUsers;
  data.bitacora = stampArray(data.bitacora);
  data.shiftHistory = stampArray(data.shiftHistory);
  data.paymentNotices = stampArray(data.paymentNotices);
  data.frequencyRequests = stampArray(data.frequencyRequests);

  if (data.cashRegister && typeof data.cashRegister === 'object') {
    data.cashRegister.gym_id = data.cashRegister.gym_id || activeGymId;
    data.cashRegister.turnoActual = data.cashRegister.turnoActual || 'Matutino';
    data.cashRegister.movements = stampArray(data.cashRegister.movements);
    data.cashRegister.expenses = stampArray(data.cashRegister.expenses);
    data.cashRegister.history = stampArray(data.cashRegister.history);
  }

  if (data.gym.plantillasManualesCoach) {
    data.gym.plantillasManualesCoach = stampArray(data.gym.plantillasManualesCoach);
  }

  if (!Array.isArray(data.syncedOperationIds)) {
    data.syncedOperationIds = [];
  }

  return data;
}
