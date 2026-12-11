import { verifyAdminCaller } from './_adminAuth.js';

function parseBody(req) {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return null;
    }
  }
  return req.body;
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (!['GET', 'POST', 'DELETE'].includes(req.method)) {
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const auth = await verifyAdminCaller(req, { requireServiceRole: true });
  if (!auth.ok) {
    return res.status(auth.status).json({
      error: auth.error,
      ...(auth.missingServiceRoleKey ? { missingServiceRoleKey: true } : {}),
    });
  }

  const { serviceClient, user: callerUser } = auth;

  if (req.method === 'GET') {
    const { data: adminRows, error: listError } = await serviceClient
      .from('admins')
      .select('user_id, name, email, created_at')
      .order('created_at', { ascending: false });

    if (listError) {
      return res.status(500).json({ error: listError.message || 'Failed to fetch admins.' });
    }

    let userEmailMap = new Map();
    try {
      const { data: usersData } = await serviceClient.auth.admin.listUsers({ page: 1, perPage: 1000 });
      for (const u of usersData?.users || []) {
        userEmailMap.set(u.id, {
          email: u.email || '',
          lastSignInAt: u.last_sign_in_at || null,
        });
      }
    } catch {
      // Fallback gracefully to email stored on admins row
    }

    const admins = (adminRows || []).map((row) => {
      const authMeta = userEmailMap.get(row.user_id);
      return {
        user_id: row.user_id,
        name: row.name || '',
        email: authMeta?.email || row.email || '',
        last_sign_in_at: authMeta?.lastSignInAt || null,
        created_at: row.created_at,
      };
    });

    return res.status(200).json({ admins });
  }

  const body = parseBody(req);
  if (body === null) {
    return res.status(400).json({ error: 'Invalid JSON body.' });
  }

  if (req.method === 'POST') {
    const cleanName = String(body.name || '').trim();
    const cleanEmail = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!cleanName) {
      return res.status(400).json({ error: 'Admin name is required.' });
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }

    let targetUserId = '';
    let existingUser = null;

    try {
      const { data: usersData } = await serviceClient.auth.admin.listUsers({ page: 1, perPage: 1000 });
      existingUser = (usersData?.users || []).find(
        (u) => String(u.email || '').toLowerCase() === cleanEmail
      );
    } catch {
      existingUser = null;
    }

    if (existingUser) {
      targetUserId = existingUser.id;
    } else {
      if (password.length < 6) {
        return res.status(400).json({
          error: 'Password must be at least 6 characters when creating a new user.',
        });
      }

      const { data: createdData, error: createError } = await serviceClient.auth.admin.createUser({
        email: cleanEmail,
        password,
        email_confirm: true,
        user_metadata: { name: cleanName },
      });

      if (createError || !createdData?.user) {
        return res.status(400).json({
          error: createError?.message || 'Failed to create auth user.',
        });
      }
      targetUserId = createdData.user.id;
    }

    const { data: insertedAdmin, error: upsertError } = await serviceClient
      .from('admins')
      .upsert(
        {
          user_id: targetUserId,
          name: cleanName,
          email: cleanEmail,
        },
        { onConflict: 'user_id' }
      )
      .select('user_id, name, email, created_at')
      .single();

    if (upsertError) {
      return res.status(500).json({ error: upsertError.message || 'Failed to save admin record.' });
    }

    return res.status(201).json({
      ok: true,
      admin: insertedAdmin,
      existedInAuth: Boolean(existingUser),
    });
  }

  if (req.method === 'DELETE') {
    const userId = String(body.userId || req.query?.userId || '').trim();
    if (!userId) {
      return res.status(400).json({ error: 'userId is required.' });
    }

    if (userId === callerUser.id) {
      return res.status(400).json({ error: 'You cannot remove your own admin access.' });
    }

    const { error: deleteError } = await serviceClient
      .from('admins')
      .delete()
      .eq('user_id', userId);

    if (deleteError) {
      return res.status(500).json({ error: deleteError.message || 'Failed to remove admin.' });
    }

    return res.status(200).json({ ok: true, removedUserId: userId });
  }

  return res.status(405).json({ error: 'Method not allowed.' });
}
