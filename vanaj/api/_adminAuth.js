import { createClient } from '@supabase/supabase-js';

export function getSupabaseUrl() {
  const raw = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  return raw.replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');
}

export function getServiceRoleKey() {
  return (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
}

export function getAnonKey() {
  return (
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();
}

export function createServiceClient() {
  const url = getSupabaseUrl();
  const serviceKey = getServiceRoleKey();
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export function createCallerAuthClient(token) {
  const url = getSupabaseUrl();
  const anonKey = getAnonKey();
  if (!url || !anonKey || !token) return null;
  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });
}

export function extractBearerToken(req) {
  const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
  if (typeof authHeader !== 'string') return '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

export async function verifyAdminCaller(req, { requireServiceRole = false } = {}) {
  const url = getSupabaseUrl();
  if (!url) {
    return { ok: false, status: 503, error: 'Supabase URL is not configured on the server.' };
  }

  const serviceClient = createServiceClient();
  if (requireServiceRole && !serviceClient) {
    return {
      ok: false,
      status: 503,
      missingServiceRoleKey: true,
      error: 'SUPABASE_SERVICE_ROLE_KEY is not configured on the server.',
    };
  }

  const token = extractBearerToken(req);
  if (!token) {
    return { ok: false, status: 401, error: 'Authentication required. Missing Bearer token.' };
  }

  const anonAuthClient = createCallerAuthClient(token);
  const authClient = serviceClient || anonAuthClient;
  if (!authClient) {
    return { ok: false, status: 503, error: 'Supabase keys are not configured on the server.' };
  }

  const { data: userData, error: userError } = await authClient.auth.getUser(token);
  if (userError || !userData?.user) {
    return { ok: false, status: 401, error: 'Invalid or expired session token.' };
  }

  const callerUser = userData.user;
  const dbClient = serviceClient || anonAuthClient;

  const { data: adminRow, error: adminError } = await dbClient
    .from('admins')
    .select('user_id, name, email, created_at')
    .eq('user_id', callerUser.id)
    .maybeSingle();

  if (adminError) {
    return { ok: false, status: 500, error: adminError.message || 'Failed to verify admin status.' };
  }

  if (!adminRow) {
    return { ok: false, status: 403, error: 'Access denied: admin privileges required.' };
  }

  return {
    ok: true,
    user: callerUser,
    adminRow,
    token,
    serviceClient,
    anonAuthClient,
    dbClient,
  };
}
