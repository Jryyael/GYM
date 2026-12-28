import { createClient } from '@supabase/supabase-js';

async function parseJsonBody(req) {
  if (req.body === undefined || req.body === null) {
    if (typeof req?.[Symbol.asyncIterator] !== 'function') return {};
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    }
    const raw = Buffer.concat(chunks).toString('utf8').trim();
    return raw ? JSON.parse(raw) : {};
  }
  if (typeof req.body === 'string') {
    const trimmed = req.body.trim();
    if (!trimmed) return {};
    return JSON.parse(trimmed);
  }
  if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  if (Buffer.isBuffer(req.body)) {
    const trimmed = req.body.toString('utf8').trim();
    return trimmed ? JSON.parse(trimmed) : {};
  }
  return {};
}

async function mintSupabaseSession({
  adminClient,
  anonClient,
  profile,
  syntheticEmail,
  appMetadata,
  targetTable,
  targetId,
}) {
  try {
    let authUserId = profile?.auth_user_id ? String(profile.auth_user_id).trim() : null;

    if (authUserId) {
      const { error: updErr } = await adminClient.auth.admin.updateUserById(authUserId, {
        email: syntheticEmail,
        email_confirm: true,
        app_metadata: appMetadata,
      });
      if (updErr) {
        console.error('[portal-auth] updateUserById:', updErr.message);
        authUserId = null;
      }
    }

    if (!authUserId) {
      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email: syntheticEmail,
        email_confirm: true,
        app_metadata: appMetadata,
      });
      if (!createErr && created?.user?.id) {
        authUserId = String(created.user.id);
      } else {
        const { data: existingLink, error: existingLinkErr } =
          await adminClient.auth.admin.generateLink({
            type: 'magiclink',
            email: syntheticEmail,
          });
        if (existingLink?.user?.id) {
          authUserId = String(existingLink.user.id);
          const { error: metaErr } = await adminClient.auth.admin.updateUserById(authUserId, {
            app_metadata: appMetadata,
          });
          if (metaErr) {
            console.error('[portal-auth] updateUserById:', metaErr.message);
          }
        } else {
          console.error(
            '[portal-auth] createUser/existingLookup:',
            createErr?.message || existingLinkErr?.message || 'unable to resolve user'
          );
        }
      }

      if (authUserId && targetTable && targetId) {
        const { error: dbUpdErr } = await adminClient
          .from(targetTable)
          .update({ auth_user_id: authUserId })
          .eq('id', targetId);
        if (dbUpdErr) {
          console.error('[portal-auth] update auth_user_id:', dbUpdErr.message);
        }
      }
    }

    const { data: linkData, error: linkErr } = await adminClient.auth.admin.generateLink({
      type: 'magiclink',
      email: syntheticEmail,
    });
    const hashedToken = linkData?.properties?.hashed_token;
    if (linkErr || !hashedToken) {
      console.error('[portal-auth] generateLink:', linkErr?.message || 'missing hashed_token');
      return { session: null, sessionStatus: 'err_generate_link' };
    }

    let { data: otpData, error: otpErr } = await anonClient.auth.verifyOtp({
      token_hash: hashedToken,
      type: 'magiclink',
    });

    if (otpErr || !otpData?.session?.access_token || !otpData?.session?.refresh_token) {
      const retryRes = await anonClient.auth.verifyOtp({
        token_hash: hashedToken,
        type: 'email',
      });
      otpData = retryRes.data;
      otpErr = retryRes.error;
    }

    if (otpErr || !otpData?.session?.access_token || !otpData?.session?.refresh_token) {
      console.error('[portal-auth] verifyOtp:', otpErr?.message || 'missing session');
      return { session: null, sessionStatus: 'err_verify_otp' };
    }

    return {
      session: {
        access_token: otpData.session.access_token,
        refresh_token: otpData.session.refresh_token,
      },
      sessionStatus: 'ok',
    };
  } catch (err) {
    console.error(
      '[portal-auth] mintSupabaseSession:',
      err instanceof Error ? err.message : String(err)
    );
    return { session: null, sessionStatus: 'err_exception' };
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, message: 'Method not allowed' });
  }

  const supabaseUrl = String(
    process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || ''
  ).trim();
  const serviceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = String(
    process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || ''
  ).trim();

  const missing = [];
  if (!supabaseUrl) missing.push('SUPABASE_URL');
  if (!serviceKey) missing.push('SUPABASE_SERVICE_ROLE_KEY');
  if (!anonKey) missing.push('SUPABASE_ANON_KEY');

  if (missing.length > 0) {
    console.error('[portal-auth] missing env:', missing);
    return res.status(500).json({
      ok: false,
      errorCode: 'MISSING_ENV',
      missing,
      message: 'Missing Supabase server configuration.',
    });
  }

  let body;
  try {
    body = await parseJsonBody(req);
  } catch {
    return res.status(400).json({ ok: false, message: 'Invalid JSON body.' });
  }

  const { mode, gymId, phone, pin, coachId } = body || {};
  if (mode === 'health') {
    return res.status(200).json({ ok: true, healthy: true });
  }

  const adminClient = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const anonClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    if (mode === 'member') {
      const { data: rpcData, error: rpcErr } = await adminClient.rpc(
        'rpc_authenticate_member_portal',
        {
          p_gym_id: String(gymId || ''),
          p_phone: String(phone || ''),
          p_pin: String(pin || ''),
        }
      );

      if (rpcErr || !rpcData?.ok || !rpcData?.member?.id) {
        return res.status(401).json({
          ok: false,
          locked: Boolean(rpcData?.locked),
          wrongPin: Boolean(rpcData?.wrongPin),
          notFound: Boolean(rpcData?.notFound),
          gymSuspended: Boolean(rpcData?.gymSuspended),
          message: rpcData?.message || rpcErr?.message || 'Teléfono o PIN incorrecto.',
        });
      }

      const profile = { ...rpcData.member };
      delete profile.pin;
      delete profile.pinPortal;

      const cleanId = String(profile.id).toLowerCase().replace(/[^a-z0-9._-]/g, '_');
      const syntheticEmail = `member.${cleanId}@portal.blackhorsegym.app`;
      const appMetadata = {
        bh_role: 'member',
        gym_id: String(profile.gym_id || gymId || 'default'),
        member_id: String(profile.id),
      };

      const { session, sessionStatus } = await mintSupabaseSession({
        adminClient,
        anonClient,
        profile,
        syntheticEmail,
        appMetadata,
        targetTable: 'members',
        targetId: profile.id,
      });

      return res.status(200).json({
        ok: true,
        session,
        sessionStatus,
        member: profile,
      });
    }

    if (mode === 'coach' || mode === 'staff_pin') {
      const isStaffPin = mode === 'staff_pin';
      const rpcName = isStaffPin ? 'rpc_verify_staff_pin' : 'rpc_authenticate_coach_portal';
      const rpcParams = isStaffPin
        ? {
            p_gym_id: String(gymId || 'default'),
            p_coach_id: String(coachId || ''),
            p_pin: String(pin || ''),
          }
        : {
            p_gym_id: String(gymId || 'default'),
            p_phone: String(phone || ''),
            p_pin: String(pin || ''),
          };

      const { data: rpcData, error: rpcErr } = await adminClient.rpc(rpcName, rpcParams);
      if (rpcErr || !rpcData?.ok || !rpcData?.coach?.id) {
        return res.status(401).json({
          ok: false,
          locked: Boolean(rpcData?.locked),
          message: rpcData?.message || rpcErr?.message || 'Credenciales o PIN incorrectos.',
        });
      }

      const profile = { ...rpcData.coach };
      delete profile.pin;

      const cleanId = String(profile.id).toLowerCase().replace(/[^a-z0-9._-]/g, '_');
      const syntheticEmail = `coach.${cleanId}@portal.blackhorsegym.app`;
      const rawRoleType = String(profile.role_type || 'coach').trim().toLowerCase();
      const roleType =
        rawRoleType === 'admin'
          ? 'admin'
          : rawRoleType === 'receptionist' || rawRoleType === 'recepcionista'
          ? 'receptionist'
          : 'coach';
      const bhRole = isStaffPin
        ? roleType === 'admin'
          ? 'admin'
          : roleType === 'receptionist'
          ? 'receptionist'
          : 'staff'
        : roleType;
      const appMetadata = {
        bh_role: bhRole,
        gym_id: String(profile.gym_id || gymId || 'default'),
        coach_id: String(profile.id),
        can_sell_pos: Boolean(
          profile.can_sell_pos || roleType === 'receptionist' || roleType === 'admin'
        ),
        can_manage_stock: Boolean(profile.can_manage_stock || roleType === 'admin'),
      };

      const { session, sessionStatus } = await mintSupabaseSession({
        adminClient,
        anonClient,
        profile,
        syntheticEmail,
        appMetadata,
        targetTable: 'gym_coaches',
        targetId: profile.id,
      });

      return res.status(200).json({
        ok: true,
        session,
        sessionStatus,
        coach: profile,
      });
    }

    return res.status(400).json({ ok: false, message: 'Modo inválido.' });
  } catch (err) {
    console.error('[portal-auth] unhandled:', err);
    return res.status(500).json({
      ok: false,
      message: err instanceof Error ? err.message : 'Error interno de autenticación.',
    });
  }
}
