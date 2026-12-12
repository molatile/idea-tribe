import { createClient } from '@supabase/supabase-js';
import { getAnonKey, getServiceRoleKey, getSupabaseUrl } from './_adminAuth.js';
import { isMissingTableError, readLocalCatalogRows } from './_catalogStore.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const url = getSupabaseUrl();
  const key = getServiceRoleKey() || getAnonKey();

  if (url && key) {
    try {
      const client = createClient(url, key, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await client
        .from('site_content')
        .select('id, section, data, is_deleted, created_at, updated_at')
        .order('updated_at', { ascending: false });

      if (!error) {
        return res.status(200).json({
          ok: true,
          source: 'supabase',
          tableMissing: false,
          rows: data || [],
        });
      }

      if (isMissingTableError(error)) {
        return res.status(200).json({
          ok: true,
          source: 'local_file',
          tableMissing: true,
          rows: readLocalCatalogRows(),
        });
      }

      return res.status(500).json({ error: error.message || 'Failed to load site catalog.' });
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Failed to load site catalog.' });
    }
  }

  return res.status(200).json({
    ok: true,
    source: 'local_file',
    tableMissing: true,
    rows: readLocalCatalogRows(),
  });
}
