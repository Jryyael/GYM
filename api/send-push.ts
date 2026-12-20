import { createClient } from '@supabase/supabase-js';
import webpush from 'web-push';

const MEXICO_TZ = 'America/Mexico_City';

function getMexicoDateString(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: MEXICO_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const y = parts.find((p) => p.type === 'year')?.value;
  const m = parts.find((p) => p.type === 'month')?.value;
  const d = parts.find((p) => p.type === 'day')?.value;
  return `${y}-${m}-${d}`;
}

function getMexicoStartOfDayUtcIso(todayISO: string): string {
  // America/Mexico_City opera en UTC-6 todo el año (00:00 MX = 06:00 UTC)
  return `${todayISO}T06:00:00.000Z`;
}

function getMexicoDayOfWeek1To7(todayISO: string): number {
  const noonUtc = new Date(`${todayISO}T18:00:00.000Z`);
  const jsDay = noonUtc.getUTCDay(); // 0=Domingo .. 6=Sábado
  return jsDay === 0 ? 7 : jsDay; // 1=Lunes .. 7=Domingo
}

function diffDaysISO(fromISO: string, toISO: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromISO) || !/^\d{4}-\d{2}-\d{2}$/.test(toISO)) {
    return 9999;
  }
  const a = Date.parse(`${fromISO}T12:00:00.000Z`);
  const b = Date.parse(`${toISO}T12:00:00.000Z`);
  return Math.round((b - a) / 86400000);
}

const STREAK_MOTIVATION_TEMPLATES = [
  (name: string, streak: number, gymName: string) =>
    `🔥 ${name}, llevas ${streak} días de racha en ${gymName}. ¡Hoy toca entrenar para no perderla!`,
  (name: string, streak: number, gymName: string) =>
    `⚡ ¡No sueltes tu racha de ${streak} días, ${name}! El piso te espera hoy en ${gymName}.`,
  (name: string, streak: number) =>
    `💪 ${streak} días seguidos demostrándolo, ${name}. Registra tu huella hoy y sigue sumando.`,
  (name: string, streak: number) =>
    `🏆 ${name}, tu constancia va en ${streak} días. Un entreno hoy mantiene intacta tu racha.`,
  (name: string, streak: number, gymName: string) =>
    `🚀 ¡A defender esa racha de ${streak} días, ${name}! Nos vemos hoy en ${gymName}.`,
  (name: string, streak: number, gymName: string) =>
    `🔔 Recordatorio ${gymName}: llevas ${streak} días seguidos, ${name}. ¡Aún estás a tiempo de checar hoy!`,
  (name: string, streak: number) =>
    `🔥 La disciplina gana: ${streak} días en racha, ${name}. Haz que hoy también cuente.`,
  (name: string, streak: number, gymName: string) =>
    `⏱️ ${name}, falta tu asistencia de hoy para subir tu racha a ${streak + 1} días en ${gymName}.`,
];

function buildMotivationalStreakMessage(
  memberName: string,
  streak: number,
  gymName = 'BLACK HORSE'
) {
  const firstName = String(memberName || 'Atleta').trim().split(/\s+/)[0] || 'Atleta';
  const picker =
    STREAK_MOTIVATION_TEMPLATES[Math.floor(Math.random() * STREAK_MOTIVATION_TEMPLATES.length)];
  return picker(firstName, streak, gymName);
}

export default async function handler(req: any, res: any) {
  const expectedSecret = String(process.env.CRON_SECRET || '').trim();
  if (expectedSecret) {
    const authHeader = String(req.headers?.authorization || '').trim();
    const querySecret = String(req.query?.secret || '').trim();
    if (authHeader !== `Bearer ${expectedSecret}` && querySecret !== expectedSecret) {
      return res.status(401).json({ ok: false, error: 'Unauthorized' });
    }
  }

  const supabaseUrl = String(
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || ''
  ).trim();
  const supabaseKey = String(
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      ''
  ).trim();
  const vapidPublicKey = String(
    process.env.VAPID_PUBLIC_KEY || process.env.VITE_VAPID_PUBLIC_KEY || ''
  ).trim();
  const vapidPrivateKey = String(process.env.VAPID_PRIVATE_KEY || '').trim();

  if (!supabaseUrl || !supabaseKey || !vapidPublicKey || !vapidPrivateKey) {
    return res.status(500).json({
      ok: false,
      error: 'Missing Supabase or VAPID environment variables.',
    });
  }

  webpush.setVapidDetails(
    'mailto:soporte@blackhorsegym.mx',
    vapidPublicKey,
    vapidPrivateKey
  );

  const supabase = createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const todayISO = getMexicoDateString();
  const startOfTodayUtc = getMexicoStartOfDayUtcIso(todayISO);
  const dow = getMexicoDayOfWeek1To7(todayISO);

  try {
    const [subsRes, membersRes, checkinsRes, announcementsRes, schedulesRes, brandingRes, gymsRes] =
      await Promise.all([
        supabase.from('push_subscriptions').select('id, member_id, endpoint, p256dh, auth'),
        supabase
          .from('members')
          .select('id, gym_id, name, streak, expiry_date, last_checkin, status'),
        supabase
          .from('checkins')
          .select('member_id, gym_id, created_at')
          .gte('created_at', startOfTodayUtc),
        supabase
          .from('announcements')
          .select('id, gym_id, event_date, day_status, active')
          .eq('active', true)
          .eq('event_date', todayISO)
          .eq('day_status', 'closed'),
        supabase
          .from('gym_schedules')
          .select('gym_id, day_of_week, is_open')
          .eq('day_of_week', dow),
        supabase.from('gym_branding').select('gym_id, gym_name'),
        supabase.from('gyms').select('id, name'),
      ]);

    if (subsRes.error) {
      return res.status(500).json({ ok: false, error: subsRes.error.message });
    }

    const subscriptions = Array.isArray(subsRes.data) ? subsRes.data : [];
    const members = Array.isArray(membersRes.data) ? membersRes.data : [];
    const todayCheckins = Array.isArray(checkinsRes.data) ? checkinsRes.data : [];
    const closedAnnouncements = Array.isArray(announcementsRes.data) ? announcementsRes.data : [];
    const schedulesToday = Array.isArray(schedulesRes.data) ? schedulesRes.data : [];
    const brandRows = Array.isArray(brandingRes?.data) ? brandingRes.data : [];
    const gymRows = Array.isArray(gymsRes?.data) ? gymsRes.data : [];

    const gymNameById = new Map<string, string>();
    for (const g of gymRows) {
      const gid = String(g?.id || '').trim();
      const gname = String(g?.name || '').trim();
      if (gid && gname && !/^j\$o$/i.test(gname)) {
        gymNameById.set(gid, gname);
      }
    }
    for (const b of brandRows) {
      const bid = String(b?.gym_id || '').trim();
      const bname = String(b?.gym_name || '').trim();
      if (bid && bname && !/^j\$o$/i.test(bname)) {
        gymNameById.set(bid, bname);
      }
    }
    const resolvePushGymName = (rawGymId: string) => {
      const cleanId = String(rawGymId || 'default').trim();
      const direct = gymNameById.get(cleanId);
      if (direct) return direct;
      if (cleanId === 'gym-centro-01' || cleanId === 'black-horse') {
        return gymNameById.get('default') || gymNameById.get('black-horse') || 'BLACK HORSE';
      }
      if (cleanId === 'default') {
        return gymNameById.get('black-horse') || gymNameById.get('gym-centro-01') || 'BLACK HORSE';
      }
      return 'BLACK HORSE';
    };

    const memberById = new Map<string, any>();
    for (const m of members) {
      if (m?.id) memberById.set(String(m.id), m);
    }

    const checkedInTodaySet = new Set<string>();
    for (const c of todayCheckins) {
      if (c?.member_id && getMexicoDateString(new Date(c.created_at)) === todayISO) {
        checkedInTodaySet.add(String(c.member_id));
      }
    }
    for (const m of members) {
      if (m?.last_checkin && getMexicoDateString(new Date(m.last_checkin)) === todayISO) {
        checkedInTodaySet.add(String(m.id));
      }
    }

    let globalClosedToday = false;
    const closedGymIds = new Set<string>();
    for (const ann of closedAnnouncements) {
      if (ann?.gym_id === null || ann?.gym_id === undefined) {
        globalClosedToday = true;
      } else {
        closedGymIds.add(String(ann.gym_id));
      }
    }
    for (const sch of schedulesToday) {
      if (sch && sch.is_open === false && sch.gym_id) {
        closedGymIds.add(String(sch.gym_id));
      }
    }

    let sent = 0;
    let skipped = 0;
    let deletedExpired = 0;
    let errors = 0;

    for (const sub of subscriptions) {
      const member = memberById.get(String(sub.member_id || ''));
      if (!member || !sub?.endpoint || !sub?.p256dh || !sub?.auth) {
        skipped += 1;
        continue;
      }

      const memberGymId = String(member.gym_id || 'default');
      const memberGymName = resolvePushGymName(memberGymId);
      const isClosedForMemberGym =
        globalClosedToday ||
        closedGymIds.has(memberGymId) ||
        (memberGymId === 'gym-centro-01' && closedGymIds.has('default'));

      const expiryISO = String(member.expiry_date || '').slice(0, 10);
      const daysUntilExpiry = diffDaysISO(todayISO, expiryISO);
      const currentStreak = Math.max(0, Number(member.streak) || 0);
      const hasCheckedInToday = checkedInTodaySet.has(String(member.id));

      let notificationPayload: {
        title: string;
        body: string;
        url: string;
        tag: string;
      } | null = null;

      if (daysUntilExpiry === 3 || daysUntilExpiry === 1) {
        const firstName = String(member.name || 'Atleta').trim().split(/\s+/)[0] || 'Atleta';
        notificationPayload = {
          title:
            daysUntilExpiry === 1
              ? '⚠️ ¡Mañana vence tu membresía!'
              : '⏳ Tu membresía vence en 3 días',
          body:
            daysUntilExpiry === 1
              ? `${firstName}, mañana termina tu plan en ${memberGymName}. Renueva en recepción para seguir entrenando sin interrupción.`
              : `${firstName}, te quedan 3 días de membresía en ${memberGymName}. ¡No dejes pasar tu renovación!`,
          url: '/mi-gym',
          tag: `expiry-${daysUntilExpiry}-${todayISO}`,
        };
      } else if (currentStreak > 0 && !hasCheckedInToday && !isClosedForMemberGym) {
        notificationPayload = {
          title: `🔥 Racha de ${currentStreak} días · ${memberGymName}`,
          body: buildMotivationalStreakMessage(member.name, currentStreak, memberGymName),
          url: '/mi-gym',
          tag: `streak-${todayISO}`,
        };
      }

      if (!notificationPayload) {
        skipped += 1;
        continue;
      }

      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          JSON.stringify(notificationPayload)
        );
        sent += 1;
      } catch (pushErr: any) {
        const statusCode = Number(pushErr?.statusCode || pushErr?.status || 0);
        if (statusCode === 410 || statusCode === 404) {
          await supabase
            .from('push_subscriptions')
            .delete()
            .eq('endpoint', sub.endpoint);
          deletedExpired += 1;
        } else {
          errors += 1;
        }
      }
    }

    return res.status(200).json({
      ok: true,
      todayISO,
      totalSubscriptions: subscriptions.length,
      sent,
      skipped,
      deletedExpired,
      errors,
    });
  } catch (err: any) {
    return res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Internal push cron error',
    });
  }
}
