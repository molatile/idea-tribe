import { verifyAdminCaller } from './_adminAuth.js';
import {
  VALID_SECTIONS,
  deleteLocalCatalogRow,
  isMissingTableError,
  upsertLocalCatalogRow,
} from './_catalogStore.js';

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

function slugifyId(prefix, name) {
  const slug = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${slug || 'item'}-${Date.now().toString(36)}-${rand}`;
}

function formatInrPrice(raw) {
  const str = String(raw || '').trim();
  if (!str) return '';
  if (str.startsWith('₹')) return str;
  const num = parseInt(str.replace(/[^\d]/g, ''), 10);
  if (!Number.isFinite(num) || num <= 0) return str;
  return `₹${num.toLocaleString('en-IN')}`;
}

function normalizeSectionItem(section, rawItem = {}) {
  const cleanName = String(rawItem.name || rawItem.word || '').trim();
  const id = String(rawItem.id || '').trim() || slugifyId(section.replace(/[^a-z]/g, '').slice(0, 6), cleanName);

  switch (section) {
    case 'marketplace': {
      const name = String(rawItem.name || '').trim();
      const category = String(rawItem.category || '').trim() || 'Handicrafts';
      const price = formatInrPrice(rawItem.price);
      const discountPrice = formatInrPrice(rawItem.discountPrice);
      if (!name || !price) {
        return { error: 'Product name and price are required.' };
      }
      const keywords = Array.isArray(rawItem.keywords)
        ? rawItem.keywords.map((k) => String(k).trim()).filter(Boolean)
        : String(rawItem.keywords || '')
            .split(',')
            .map((k) => k.trim().toLowerCase())
            .filter(Boolean);
      return {
        item: {
          id,
          name,
          category,
          tribe: String(rawItem.tribe || 'Various Tribes').trim(),
          price,
          discountPrice: discountPrice || price,
          materials: String(rawItem.materials || '').trim(),
          significance: String(rawItem.significance || '').trim(),
          description: String(rawItem.description || '').trim(),
          image: String(rawItem.image || '/models/handicrafts/dhokra%20tribal%20family%20figurine.png').trim(),
          keywords: keywords.length > 0 ? keywords : [name.toLowerCase(), category.toLowerCase()],
        },
      };
    }

    case 'tourism_places': {
      const name = String(rawItem.name || '').trim();
      const district = String(rawItem.district || '').trim();
      const type = String(rawItem.type || 'Heritage').trim();
      if (!name || !district) {
        return { error: 'Place name and district are required.' };
      }
      const lat = Number(rawItem.lat ?? rawItem.coordinates?.[0]);
      const lng = Number(rawItem.lng ?? rawItem.coordinates?.[1]);
      const coordinates = [
        Number.isFinite(lat) && lat >= -90 && lat <= 90 ? lat : 23.3441,
        Number.isFinite(lng) && lng >= -180 && lng <= 180 ? lng : 85.3096,
      ];
      return {
        item: {
          id,
          name,
          district,
          type,
          shortDesc: String(rawItem.shortDesc || rawItem.description || `${name} in ${district}, Jharkhand.`).trim(),
          description: String(rawItem.description || rawItem.shortDesc || `${name} is a scenic destination in ${district}.`).trim(),
          bestTime: String(rawItem.bestTime || 'October to March').trim(),
          howToReach: String(rawItem.howToReach || `Accessible by road from ${district}.`).trim(),
          nearbyAttractions: String(rawItem.nearbyAttractions || district).trim(),
          coordinates,
          image: String(rawItem.image || '/images/tourism/hundru%20falls.png').trim(),
        },
      };
    }

    case 'workshops': {
      const name = String(rawItem.name || '').trim();
      const artisanName = String(rawItem.artisanName || rawItem.artisan?.name || '').trim();
      if (!name || !artisanName) {
        return { error: 'Workshop title and artisan name are required.' };
      }
      const learnArr = Array.isArray(rawItem.learn)
        ? rawItem.learn.map((l) => String(l).trim()).filter(Boolean)
        : String(rawItem.learn || '')
            .split(/\r?\n|,/)
            .map((l) => l.trim())
            .filter(Boolean);
      const totalSeats = Math.max(1, parseInt(rawItem.totalSeats ?? rawItem.seats?.total ?? 12, 10) || 12);
      const filledSeats = Math.min(totalSeats, Math.max(0, parseInt(rawItem.filledSeats ?? rawItem.seats?.filled ?? 0, 10) || 0));
      return {
        item: {
          id,
          name,
          artisan: {
            name: artisanName,
            tribe: String(rawItem.artisanTribe || rawItem.artisan?.tribe || 'Jharkhand').trim(),
            experience: String(rawItem.artisanExperience || rawItem.artisan?.experience || '10 Years').trim(),
            avatar: String(
              rawItem.artisanAvatar ||
                rawItem.artisan?.avatar ||
                `https://api.dicebear.com/8.x/avataaars/svg?seed=${encodeURIComponent(artisanName)}`
            ).trim(),
          },
          duration: String(rawItem.duration || '2 hours').trim(),
          price: formatInrPrice(rawItem.price || '800'),
          difficulty: String(rawItem.difficulty || 'Beginner').trim(),
          languages: String(rawItem.languages || 'Hindi, Sadri').trim(),
          seats: { filled: filledSeats, total: totalSeats },
          learn: learnArr.length > 0 ? learnArr : ['Hands-on traditional craft basics'],
          image: String(
            rawItem.image ||
              'https://images.unsplash.com/photo-1606760227091-3dd870d97f1d?auto=format&fit=crop&q=80&w=800'
          ).trim(),
          about: String(rawItem.about || `${name} led by ${artisanName}.`).trim(),
        },
      };
    }

    case 'dance': {
      const name = String(rawItem.name || '').trim();
      const tribe = String(rawItem.tribe || '').trim();
      if (!name || !tribe) {
        return { error: 'Dance name and tribe are required.' };
      }
      const videoSrc = String(rawItem.videoSrc || '').trim();
      return {
        item: {
          id,
          name,
          tribe,
          occasion: String(rawItem.occasion || 'Tribal festivals').trim(),
          region: String(rawItem.region || 'Jharkhand').trim(),
          significance: String(rawItem.significance || `${name} of the ${tribe} tribe.`).trim(),
          videoSrc,
          hasVideo: Boolean(videoSrc),
        },
      };
    }

    case 'food': {
      const name = String(rawItem.name || '').trim();
      const tribe = String(rawItem.tribe || '').trim();
      if (!name || !tribe) {
        return { error: 'Dish name and tribe/origin are required.' };
      }
      return {
        item: {
          id,
          name,
          tribe,
          image: String(rawItem.image || '/images/food/dhuska-pan%20jharkhand.png').trim(),
          ingredients: String(rawItem.ingredients || 'Local grains and forest herbs').trim(),
          howItsMade: String(rawItem.howItsMade || 'Prepared using traditional tribal hearth methods.').trim(),
          season: String(rawItem.season || 'Year-round').trim(),
          district: String(rawItem.district || 'Across Jharkhand').trim(),
        },
      };
    }

    case 'flashcards': {
      const language = String(rawItem.language || 'Santali').trim();
      const word = String(rawItem.word || '').trim();
      const meaning = String(rawItem.meaning || '').trim();
      if (!language || !word || !meaning) {
        return { error: 'Language, word, and meaning are required.' };
      }
      return {
        item: {
          id,
          language,
          word,
          meaning,
        },
      };
    }

    case 'festivals': {
      const name = String(rawItem.name || '').trim();
      if (!name) {
        return { error: 'Festival name is required.' };
      }
      return {
        item: {
          id,
          name,
          emoji: String(rawItem.emoji || '🥁').trim() || '🥁',
        },
      };
    }

    case 'sacred_symbols': {
      const tribe = String(rawItem.tribe || '').trim();
      const name = String(rawItem.name || '').trim();
      const meaning = String(rawItem.meaning || '').trim();
      if (!tribe || !name || !meaning) {
        return { error: 'Tribe, symbol name, and meaning are required.' };
      }
      return {
        item: {
          id,
          tribe,
          name,
          meaning,
          iconKey: String(rawItem.iconKey || 'custom').trim(),
          emoji: String(rawItem.emoji || '🌿').trim(),
        },
      };
    }

    default:
      return { error: 'Unsupported content section.' };
  }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (!['POST', 'DELETE'].includes(req.method)) {
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const auth = await verifyAdminCaller(req, { requireServiceRole: false });
  if (!auth.ok) {
    return res.status(auth.status).json({ error: auth.error });
  }

  const body = parseBody(req);
  if (body === null) {
    return res.status(400).json({ error: 'Invalid JSON body.' });
  }

  const section = String(body.section || req.query?.section || '').trim();
  if (!VALID_SECTIONS.includes(section)) {
    return res.status(400).json({ error: 'Invalid site content section.' });
  }

  const writeClient = auth.serviceClient || auth.dbClient;

  if (req.method === 'POST') {
    const normalized = normalizeSectionItem(section, body.item || {});
    if (normalized.error) {
      return res.status(400).json({ error: normalized.error });
    }

    const row = {
      id: String(normalized.item.id),
      section,
      data: normalized.item,
      is_deleted: false,
    };

    const { data, error } = await writeClient
      .from('site_content')
      .upsert(row, { onConflict: 'section,id' })
      .select('id, section, data, is_deleted, created_at, updated_at')
      .single();

    if (!error && data) {
      return res.status(200).json({
        ok: true,
        source: 'supabase',
        tableMissing: false,
        row: data,
      });
    }

    if (isMissingTableError(error)) {
      const localSave = upsertLocalCatalogRow(row);
      if (!localSave.ok) {
        return res.status(503).json({
          error:
            'Database table public.site_content is missing and local filesystem is read-only. Please run supabase/site_content_migration.sql in Supabase SQL Editor.',
          tableMissing: true,
        });
      }
      return res.status(200).json({
        ok: true,
        source: 'local_file',
        tableMissing: true,
        row,
      });
    }

    return res.status(500).json({ error: error?.message || 'Failed to save item.' });
  }

  if (req.method === 'DELETE') {
    const id = String(body.id || req.query?.id || '').trim();
    const isBuiltIn = Boolean(body.isBuiltIn);
    if (!id) {
      return res.status(400).json({ error: 'Item id is required.' });
    }

    if (isBuiltIn) {
      const tombstone = {
        id,
        section,
        data: {},
        is_deleted: true,
      };
      const { data, error } = await writeClient
        .from('site_content')
        .upsert(tombstone, { onConflict: 'section,id' })
        .select('id, section, data, is_deleted, updated_at')
        .single();

      if (!error && data) {
        return res.status(200).json({
          ok: true,
          source: 'supabase',
          tableMissing: false,
          removedId: id,
          row: data,
        });
      }

      if (isMissingTableError(error)) {
        const localDel = deleteLocalCatalogRow({ section, id, isBuiltIn: true });
        if (!localDel.ok) {
          return res.status(503).json({
            error:
              'Database table public.site_content is missing and local filesystem is read-only. Please run supabase/site_content_migration.sql in Supabase SQL Editor.',
            tableMissing: true,
          });
        }
        return res.status(200).json({
          ok: true,
          source: 'local_file',
          tableMissing: true,
          removedId: id,
          row: tombstone,
        });
      }

      return res.status(500).json({ error: error?.message || 'Failed to permanently remove item.' });
    }

    const { error } = await writeClient
      .from('site_content')
      .delete()
      .eq('section', section)
      .eq('id', id);

    if (!error) {
      return res.status(200).json({
        ok: true,
        source: 'supabase',
        tableMissing: false,
        removedId: id,
      });
    }

    if (isMissingTableError(error)) {
      const localDel = deleteLocalCatalogRow({ section, id, isBuiltIn: false });
      if (!localDel.ok) {
        return res.status(503).json({
          error:
            'Database table public.site_content is missing and local filesystem is read-only. Please run supabase/site_content_migration.sql in Supabase SQL Editor.',
          tableMissing: true,
        });
      }
      return res.status(200).json({
        ok: true,
        source: 'local_file',
        tableMissing: true,
        removedId: id,
      });
    }

    return res.status(500).json({ error: error?.message || 'Failed to permanently remove item.' });
  }

  return res.status(405).json({ error: 'Method not allowed.' });
}
