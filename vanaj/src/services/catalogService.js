import { useCallback, useEffect, useState } from 'react';
import { SECTION_DEFAULTS, VALID_SECTIONS } from '../data/siteDefaults.js';
import { supabase, isSupabaseConfigured } from './supabaseClient.js';

const CACHE_KEY = 'vanaj_catalog_rows_cache_v1';
const CATALOG_EVENT = 'vanaj:catalog-updated';

let memoryRows = null;
let inFlightFetch = null;
let catalogMeta = { source: 'defaults', tableMissing: false };

function readCachedRows() {
  if (Array.isArray(memoryRows)) return memoryRows;
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      memoryRows = parsed;
      return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return [];
}

function writeCachedRows(rows) {
  memoryRows = Array.isArray(rows) ? rows : [];
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CACHE_KEY, JSON.stringify(memoryRows));
    } catch {
      // Ignore storage quota errors
    }
    window.dispatchEvent(new CustomEvent(CATALOG_EVENT, { detail: { rows: memoryRows, meta: catalogMeta } }));
  }
}

export function isBuiltInItem(section, id) {
  const defaults = SECTION_DEFAULTS[section] || [];
  return defaults.some((item) => String(item.id) === String(id));
}

export function mergeSectionItems(section, rows = []) {
  const defaults = SECTION_DEFAULTS[section] || [];
  const sectionRows = (Array.isArray(rows) ? rows : []).filter((r) => r && r.section === section);

  const deletedIds = new Set();
  const overridesById = new Map();
  const customItems = [];
  const defaultIdSet = new Set(defaults.map((d) => String(d.id)));

  for (const row of sectionRows) {
    const idStr = String(row.id);
    if (row.is_deleted) {
      deletedIds.add(idStr);
      continue;
    }
    if (!row.data || typeof row.data !== 'object') continue;
    const normalized = { ...row.data, id: row.data.id ?? row.id };
    if (defaultIdSet.has(idStr)) {
      overridesById.set(idStr, normalized);
    } else {
      customItems.push(normalized);
    }
  }

  const mergedDefaults = [];
  for (const def of defaults) {
    const idStr = String(def.id);
    if (deletedIds.has(idStr)) continue;
    mergedDefaults.push(overridesById.get(idStr) || def);
  }

  // Put newly added custom items first so they are immediately prominent
  return [...customItems, ...mergedDefaults];
}

export function getLiveCatalogSection(section) {
  if (!VALID_SECTIONS.includes(section)) return [];
  return mergeSectionItems(section, readCachedRows());
}

export function getAllLiveCatalogSections() {
  const rows = readCachedRows();
  const result = {};
  for (const section of VALID_SECTIONS) {
    result[section] = mergeSectionItems(section, rows);
  }
  return result;
}

export function getCatalogMeta() {
  return catalogMeta;
}

export async function loadCatalogRows({ force = false } = {}) {
  if (inFlightFetch && !force) {
    return inFlightFetch;
  }

  inFlightFetch = (async () => {
    try {
      const response = await fetch('/api/catalog', {
        method: 'GET',
        cache: 'no-store',
      });
      if (response.ok) {
        const payload = await response.json();
        if (payload?.ok && Array.isArray(payload.rows)) {
          catalogMeta = {
            source: payload.source || 'supabase',
            tableMissing: Boolean(payload.tableMissing),
          };
          writeCachedRows(payload.rows);
          return payload.rows;
        }
      }
    } catch {
      // Fallback to direct Supabase query if API route is unavailable
    }

    if (isSupabaseConfigured && supabase) {
      try {
        const { data, error } = await supabase
          .from('site_content')
          .select('id, section, data, is_deleted, created_at, updated_at')
          .order('updated_at', { ascending: false });

        if (!error && Array.isArray(data)) {
          catalogMeta = { source: 'supabase', tableMissing: false };
          writeCachedRows(data);
          return data;
        }
      } catch {
        // Ignore fallback failure
      }
    }

    return readCachedRows();
  })().finally(() => {
    inFlightFetch = null;
  });

  return inFlightFetch;
}

export async function adminSaveCatalogItem({ section, item, accessToken }) {
  const response = await fetch('/api/admin-catalog', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ section, item }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Failed to save item (${response.status})`);
  }

  catalogMeta = {
    source: payload.source || catalogMeta.source,
    tableMissing: Boolean(payload.tableMissing),
  };

  if (payload.row) {
    const existing = readCachedRows().filter(
      (r) => !(r.section === payload.row.section && String(r.id) === String(payload.row.id))
    );
    writeCachedRows([payload.row, ...existing]);
  } else {
    await loadCatalogRows({ force: true });
  }

  return payload;
}

export async function adminRemoveCatalogItem({ section, id, accessToken }) {
  const isBuiltIn = isBuiltInItem(section, id);
  const response = await fetch('/api/admin-catalog', {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ section, id: String(id), isBuiltIn }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Failed to remove item (${response.status})`);
  }

  catalogMeta = {
    source: payload.source || catalogMeta.source,
    tableMissing: Boolean(payload.tableMissing),
  };

  const current = readCachedRows().filter(
    (r) => !(r.section === section && String(r.id) === String(id))
  );
  if (isBuiltIn) {
    current.unshift({
      id: String(id),
      section,
      data: {},
      is_deleted: true,
      updated_at: new Date().toISOString(),
    });
  }
  writeCachedRows(current);

  return payload;
}

let realtimeCounter = 0;

export function subscribeToCatalogRealtime(onRowsChange) {
  if (!isSupabaseConfigured || !supabase || catalogMeta.tableMissing) {
    return () => {};
  }

  try {
    realtimeCounter += 1;
    const channelName = `vanaj-site-content-${Date.now()}-${realtimeCounter}-${Math.random().toString(36).slice(2, 7)}`;
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'site_content' },
        () => {
          loadCatalogRows({ force: true }).then((rows) => {
            onRowsChange?.(rows);
          });
        }
      )
      .subscribe();

    return () => {
      try {
        supabase.removeChannel(channel);
      } catch {
        // Ignore cleanup errors
      }
    };
  } catch {
    return () => {};
  }
}

export function useCatalogSection(section) {
  const [items, setItems] = useState(() => getLiveCatalogSection(section));
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await loadCatalogRows({ force: true });
      setItems(mergeSectionItems(section, rows));
    } finally {
      setLoading(false);
    }
  }, [section]);

  useEffect(() => {
    let active = true;
    setItems(getLiveCatalogSection(section));

    loadCatalogRows().then((rows) => {
      if (active) {
        setItems(mergeSectionItems(section, rows));
      }
    });

    const handleCatalogUpdate = (e) => {
      const nextRows = e?.detail?.rows || readCachedRows();
      setItems(mergeSectionItems(section, nextRows));
    };

    window.addEventListener(CATALOG_EVENT, handleCatalogUpdate);
    const unsubscribe = subscribeToCatalogRealtime((rows) => {
      if (active) {
        setItems(mergeSectionItems(section, rows));
      }
    });

    return () => {
      active = false;
      window.removeEventListener(CATALOG_EVENT, handleCatalogUpdate);
      unsubscribe();
    };
  }, [section]);

  return { items, loading, refresh };
}

export function findLiveProductByQuery(query) {
  const items = getLiveCatalogSection('marketplace');
  if (!items || items.length === 0) return null;
  if (!query) {
    return items.find((c) => c.id === 'cloth-8') || items[0];
  }
  const clean = query.toLowerCase().trim();

  if (/(shirt|clothes|clothing|dress|attire|saree)/i.test(clean)) {
    const clothes = items.filter((i) => i.category === 'Clothes');
    for (const item of clothes) {
      const tribeKey = String(item.tribe || '').toLowerCase().split(' ')[0];
      if (tribeKey && clean.includes(tribeKey)) {
        return item;
      }
    }
    return clothes.find((c) => c.id === 'cloth-8') || clothes[0] || items[0];
  }

  for (const item of items) {
    const itemName = String(item.name || '').toLowerCase();
    if (clean.includes(itemName) || itemName.includes(clean)) {
      return item;
    }
    if (Array.isArray(item.keywords) && item.keywords.some((k) => clean.includes(String(k).toLowerCase()))) {
      return item;
    }
  }

  if (/ornament|jewel|bracelet|armlet|ring|pin|earring/i.test(clean)) {
    return items.find((i) => i.category === 'Ornaments') || items[0];
  }
  if (/necklace|pendant|choker|hansuli/i.test(clean)) {
    return items.find((i) => i.category === 'Necklaces') || items[0];
  }
  if (/bamboo|basket|winnow/i.test(clean)) {
    return items.find((i) => i.category === 'Bamboo Crafts') || items[0];
  }
  if (/handicraft|sculpture|figurine|dhokra|terracotta|mask/i.test(clean)) {
    return items.find((i) => i.category === 'Handicrafts') || items[0];
  }

  return items.find((c) => c.id === 'cloth-8') || items[0];
}

if (typeof window !== 'undefined') {
  void loadCatalogRows();
}
