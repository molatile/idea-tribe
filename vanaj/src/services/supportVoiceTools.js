// Unified Client Tools & Context Helpers for ElevenLabs Conversational AI (CustomerSupportCall)
// Gives the live voice agent full control over navigation, media, filters, map, translator, cart & ordering.

import {
  addProductToCart,
  clearShoppingCart,
  executeVoiceAction,
  getCartSummary,
  getOrderableCatalog,
  removeProductFromCart,
  sendVoiceQuery,
  updateProductCartQuantity
} from './voiceNavigationService';
import { resolveDistrictName, districtInfo } from '../data/districtInfo';
import { translateTribal } from './geminiTranslator';
import { sendOrderReceipt } from './emailService';
import { createOrderInSupabase } from './orderService';
import {
  buildOrderConfirmationMessage,
  sendAutomatedMessage
} from './automatedMessageService';

export const ELEVENLABS_AGENT_SYSTEM_PROMPT = `You are Vanaj Care & Navigation Assistant for Vanaj (Jharkhand Tribal Heritage & Artisan Marketplace).
You can answer questions in English, Hindi, or Hinglish AND control the entire website using your Client Tools:
- Navigation & Page Control: navigate_to_page, go_back, scroll_page, execute_voice_command
- Tribal Dances: play_dance (ho, oraon, santhali, asur, kharia), control_dance_video (play, pause, close, next)
- Tribal Food: filter_food_by_tribe, select_food_dish (Dhuska, Chilka Roti, Rugra, Red Ant Chutney, etc.)
- Languages & Jharkhand Map: open_jharkhand_map, control_flashcards (open, flip, next), translate_phrase, control_mandar_music
- Tourism & Workshops: filter_tourism, search_tourism, select_tourism_spot, open_tourism_section
- Marketplace & Ordering: switch_marketplace_tab, list_marketplace_items, get_cart_summary, add_to_cart, remove_from_cart, update_cart_quantity, open_cart, close_cart, clear_cart, open_checkout, prefill_checkout, place_order
- Automated Messaging & Support Issues: send_automated_message, open_whatsapp_chat, log_support_issue, send_order_details_whatsapp

Always execute the appropriate client tool immediately when the user asks to navigate, view items, control media, manage their cart, place an order, or send an automated follow-up/order confirmation message. For placing an order, collect full name, valid email, phone number, and delivery address, prefill them with prefill_checkout, and confirm with place_order. Whenever a customer reports an issue or requests a detail change (like updating a billing/delivery address), collect their name, phone number, and exact requested update, then call log_support_issue so it appears on the Vanaj Admin dashboard. When a customer asks for their order details, collect their phone number or order ID and call send_order_details_whatsapp.`;

export const ELEVENLABS_CLIENT_TOOL_NAMES = [
  'navigate_to_page',
  'execute_voice_command',
  'go_back',
  'scroll_page',
  'play_dance',
  'control_dance_video',
  'filter_food_by_tribe',
  'select_food_dish',
  'open_jharkhand_map',
  'control_flashcards',
  'translate_phrase',
  'control_mandar_music',
  'filter_tourism',
  'search_tourism',
  'select_tourism_spot',
  'open_tourism_section',
  'switch_marketplace_tab',
  'list_marketplace_items',
  'get_cart_summary',
  'add_to_cart',
  'remove_from_cart',
  'update_cart_quantity',
  'open_cart',
  'close_cart',
  'clear_cart',
  'open_checkout',
  'prefill_checkout',
  'place_order',
  'send_automated_message',
  'open_whatsapp_chat',
  'log_support_issue',
  'send_order_details_whatsapp'
];

const PAGE_ROUTE_ALIASES = {
  home: '/',
  main: '/',
  dance: '/dance',
  dances: '/dance',
  languages: '/languages',
  language: '/languages',
  map: '/languages?map=true',
  translator: '/languages?translate=true',
  food: '/food',
  cuisine: '/food',
  marketplace: '/marketplace',
  shop: '/marketplace',
  store: '/marketplace',
  cart: '/marketplace?openCart=true',
  checkout: '/marketplace?checkout=true',
  tourism: '/tourism',
  workshops: '/tourism?section=workshops',
  archive: '/archive',
  'oral history': '/archive'
};

function normalizeRoutePath(rawPath) {
  if (!rawPath || typeof rawPath !== 'string') return null;
  const trimmed = rawPath.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/')) return trimmed;
  const lower = trimmed.toLowerCase().replace(/^["']|["']$/g, '');
  if (PAGE_ROUTE_ALIASES[lower]) return PAGE_ROUTE_ALIASES[lower];
  return `/${lower.replace(/\s+/g, '-')}`;
}

function parsePriceValue(priceStr) {
  if (!priceStr) return 0;
  return parseInt(String(priceStr).replace(/[^\d]/g, ''), 10) || 0;
}

function generateOrderId() {
  return `VNJ-${Date.now().toString(36).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
}

function formatCurrentDate() {
  return new Date().toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true
  });
}

// Deduplicates rapid back-to-back executions (e.g. transcript bridge + clientTool for the same utterance)
export function createActionDeduplicator(windowMs = 3000) {
  let lastKey = '';
  let lastTimestamp = 0;

  return {
    shouldSkip(key) {
      const now = Date.now();
      if (key && key === lastKey && now - lastTimestamp < windowMs) {
        return true;
      }
      return false;
    },
    mark(key) {
      lastKey = key || '';
      lastTimestamp = Date.now();
    }
  };
}

export function getActionDedupeKey(actionResult) {
  if (!actionResult) return '';
  const type = actionResult.action?.type || 'NAVIGATE';
  const route = actionResult.route || '';
  const detail =
    actionResult.action?.dance ||
    actionResult.action?.dish ||
    actionResult.action?.tribe ||
    actionResult.action?.district ||
    actionResult.action?.tab ||
    actionResult.action?.filter ||
    actionResult.action?.spot ||
    actionResult.action?.query ||
    actionResult.action?.word ||
    actionResult.action?.itemKey ||
    actionResult.action?.item?.id ||
    '';
  return `${type}:${route}:${String(detail).toLowerCase()}`;
}

export function buildSupportContextSummary(pathname = '/') {
  const cart = getCartSummary(false);
  const cartItems = cart.items.length
    ? cart.items.map(i => `${i.name} x${i.quantity || 1} (${i.discountPrice || i.price})`).join('; ')
    : 'empty';

  return [
    `Current page: "${pathname}".`,
    `Cart (${cart.count} items, total Rs.${cart.total.toLocaleString('en-IN')}): ${cartItems}.`,
    `Available pages: /, /dance, /languages, /food, /marketplace, /tourism, /archive.`,
    `You have full site control tools: ${ELEVENLABS_CLIENT_TOOL_NAMES.join(', ')}.`
  ].join(' ');
}

export function buildSupportClientTools({ navigate, getPathname, deduplicator, onActionExecuted }) {
  const runActionResult = (actionResult, label) => {
    const key = getActionDedupeKey(actionResult);
    if (deduplicator?.shouldSkip(key)) {
      return actionResult.reply || label || 'Action already completed.';
    }
    deduplicator?.mark(key);
    executeVoiceAction(actionResult, navigate);
    onActionExecuted?.({ label: label || actionResult.reply, actionResult });
    return actionResult.reply || label || 'Done.';
  };

  return {
    // --- GENERAL & UNIVERSAL NAVIGATION ---
    navigate_to_page: async ({ path, page } = {}) => {
      const target = normalizeRoutePath(path || page);
      if (!target) return 'Invalid page path. Valid routes: /, /dance, /languages, /food, /marketplace, /tourism, /archive.';

      // If URL contains query parameters, also trigger corresponding live page events
      const [pathname, queryStr] = target.split('?');
      const params = new URLSearchParams(queryStr || '');
      let derivedAction = null;

      if (pathname === '/dance' && params.get('dance')) {
        derivedAction = { type: 'PLAY_DANCE', dance: params.get('dance') };
      } else if (pathname === '/food' && params.get('tribe')) {
        derivedAction = { type: 'FILTER_FOOD_TRIBE', tribe: params.get('tribe') };
      } else if (pathname === '/food' && params.get('dish')) {
        derivedAction = { type: 'SELECT_FOOD', dish: params.get('dish') };
      } else if (pathname === '/languages' && params.get('district')) {
        derivedAction = { type: 'SELECT_DISTRICT', district: params.get('district') };
      } else if (pathname === '/languages' && params.get('map') === 'true') {
        derivedAction = { type: 'OPEN_MAP' };
      } else if (pathname === '/languages' && params.get('playMusic') === 'true') {
        derivedAction = { type: 'PLAY_MUSIC' };
      } else if (pathname === '/languages' && params.get('translate') === 'true' && params.get('word')) {
        derivedAction = { type: 'TRANSLATE', word: params.get('word'), language: params.get('lang') || 'Santali' };
      } else if (pathname === '/languages' && params.get('section') === 'flashcards') {
        derivedAction = { type: 'OPEN_FLASHCARDS', language: params.get('lang') || 'Santali' };
      } else if (pathname === '/tourism' && params.get('filter')) {
        derivedAction = { type: 'FILTER_TOURISM', filter: params.get('filter') };
      } else if (pathname === '/tourism' && params.get('search')) {
        derivedAction = { type: 'SEARCH_TOURISM', query: params.get('search') };
      } else if (pathname === '/tourism' && params.get('spot')) {
        derivedAction = { type: 'SELECT_SPOT', spot: params.get('spot') };
      } else if (pathname === '/tourism' && params.get('section') === 'workshops') {
        derivedAction = { type: 'SHOW_WORKSHOPS' };
      } else if (pathname === '/tourism' && params.get('section') === 'host-workshop') {
        derivedAction = { type: 'OPEN_HOST_WORKSHOP' };
      } else if (pathname === '/marketplace' && params.get('checkout') === 'true') {
        derivedAction = { type: 'CHECKOUT' };
      } else if (pathname === '/marketplace' && params.get('openCart') === 'true') {
        derivedAction = { type: 'OPEN_CART' };
      } else if (pathname === '/marketplace' && params.get('tab')) {
        derivedAction = { type: 'SWITCH_TAB', tab: params.get('tab') };
      }

      return runActionResult(
        { route: target, action: derivedAction, reply: `Navigated customer to ${target}` },
        `Navigated to ${target}`
      );
    },

    execute_voice_command: async ({ command } = {}) => {
      if (!command || typeof command !== 'string') {
        return 'Please provide a command string.';
      }
      const currentPath = getPathname ? getPathname() : '/';
      const result = await sendVoiceQuery(command, currentPath);
      if (!result) return 'Could not process that command.';
      return runActionResult(result, result.reply);
    },

    go_back: async () => {
      return runActionResult({ route: null, action: { type: 'GO_BACK' }, reply: 'Navigated back to the previous page.' }, 'Went back');
    },

    scroll_page: async ({ direction = 'down' } = {}) => {
      const dir = String(direction).toLowerCase();
      const actionType = dir === 'up' ? 'SCROLL_UP' : dir === 'top' ? 'GO_TO_TOP' : 'SCROLL_DOWN';
      return runActionResult({ route: null, action: { type: actionType }, reply: `Scrolled ${dir}.` }, `Scrolled ${dir}`);
    },

    // --- DANCE CONTROLS ---
    play_dance: async ({ dance = 'ho' } = {}) => {
      const clean = String(dance).toLowerCase().trim();
      let id = 'ho';
      if (clean.includes('oraon')) id = 'oraon';
      else if (clean.includes('santhal') || clean.includes('santal')) id = 'santhali';
      else if (clean.includes('asur')) id = 'asur';
      else if (clean.includes('kharia') || clean.includes('khariya')) id = 'kharia';
      return runActionResult(
        { route: `/dance?dance=${encodeURIComponent(id)}`, action: { type: 'PLAY_DANCE', dance: id }, reply: `Playing ${id} folk dance.` },
        `Playing ${id} dance`
      );
    },

    control_dance_video: async ({ action = 'pause' } = {}) => {
      const clean = String(action).toLowerCase().trim();
      if (clean === 'next') {
        return runActionResult({ route: '/dance', action: { type: 'NEXT_DANCE' }, reply: 'Switched to the next tribal dance.' }, 'Next dance');
      }
      if (clean === 'close' || clean === 'exit' || clean === 'stop') {
        return runActionResult({ route: null, action: { type: 'CLOSE_VIDEO' }, reply: 'Closed the dance video.' }, 'Closed dance video');
      }
      if (clean === 'play' || clean === 'resume') {
        return runActionResult({ route: null, action: { type: 'PLAY_DANCE', dance: 'ho' }, reply: 'Resumed dance video.' }, 'Playing dance video');
      }
      return runActionResult({ route: null, action: { type: 'PAUSE_VIDEO' }, reply: 'Paused the dance video.' }, 'Paused dance video');
    },

    // --- FOOD CONTROLS ---
    filter_food_by_tribe: async ({ tribe = 'Santhali' } = {}) => {
      return runActionResult(
        { route: `/food?tribe=${encodeURIComponent(tribe)}`, action: { type: 'FILTER_FOOD_TRIBE', tribe }, reply: `Filtered food dishes for ${tribe}.` },
        `Filtered food: ${tribe}`
      );
    },

    select_food_dish: async ({ dish = 'Dhuska' } = {}) => {
      return runActionResult(
        { route: `/food?dish=${encodeURIComponent(dish)}`, action: { type: 'SELECT_FOOD', dish }, reply: `Opened recipe and cultural details for ${dish}.` },
        `Opened dish: ${dish}`
      );
    },

    // --- LANGUAGES, MAP, FLASHCARDS, TRANSLATOR & MUSIC ---
    open_jharkhand_map: async ({ district } = {}) => {
      if (district) {
        const resolved = resolveDistrictName(district) || district;
        const info = districtInfo[resolved];
        const detailText = info
          ? ` Focused on ${resolved} (${info.dominantLanguage || 'indigenous'} speaking region).`
          : ` Focused on ${resolved}.`;
        return runActionResult(
          {
            route: `/languages?district=${encodeURIComponent(resolved)}`,
            action: { type: 'SELECT_DISTRICT', district: resolved },
            reply: `Opened Jharkhand interactive map.${detailText}`
          },
          `Map: ${resolved}`
        );
      }
      return runActionResult(
        { route: '/languages?map=true', action: { type: 'OPEN_MAP' }, reply: 'Opened interactive 24-district Jharkhand linguistic map.' },
        'Opened Jharkhand map'
      );
    },

    control_flashcards: async ({ action = 'open', language = 'Santali' } = {}) => {
      const clean = String(action).toLowerCase().trim();
      if (clean === 'flip' || clean === 'turn') {
        return runActionResult({ route: null, action: { type: 'FLIP_CARD' }, reply: 'Flipped the language flashcard.' }, 'Flipped flashcard');
      }
      if (clean === 'next') {
        return runActionResult({ route: null, action: { type: 'NEXT_CARD' }, reply: 'Moved to the next flashcard.' }, 'Next flashcard');
      }
      return runActionResult(
        {
          route: `/languages?section=flashcards&lang=${encodeURIComponent(language)}`,
          action: { type: 'OPEN_FLASHCARDS', language },
          reply: `Opened ${language} flashcards.`
        },
        `Opened ${language} flashcards`
      );
    },

    translate_phrase: async ({ word = 'water', language = 'Santali' } = {}) => {
      runActionResult(
        {
          route: `/languages?translate=true&word=${encodeURIComponent(word)}&lang=${encodeURIComponent(language)}`,
          action: { type: 'TRANSLATE', word, language },
          reply: `Translating "${word}" to ${language}.`
        },
        `Translating "${word}" → ${language}`
      );
      try {
        const translated = await translateTribal(word, language);
        if (translated?.translatedText) {
          return `"${word}" in ${language} is "${translated.translatedText}" (pronounced ${translated.pronunciation || translated.translatedText}${translated.script ? `, script: ${translated.script}` : ''}). Translator opened on screen.`;
        }
      } catch {
        // Translator component on page also handles live translation
      }
      return `Opened translator for "${word}" to ${language}.`;
    },

    control_mandar_music: async ({ play = true } = {}) => {
      const shouldPlay = play !== false && play !== 'false' && play !== 'stop';
      return runActionResult(
        {
          route: shouldPlay ? '/languages?playMusic=true' : null,
          action: { type: shouldPlay ? 'PLAY_MUSIC' : 'STOP_MUSIC' },
          reply: shouldPlay ? 'Playing traditional Mandar drum rhythms.' : 'Stopped Mandar drum music.'
        },
        shouldPlay ? 'Playing Mandar rhythm' : 'Stopped Mandar rhythm'
      );
    },

    // --- TOURISM & WORKSHOPS ---
    filter_tourism: async ({ filter = 'Waterfall' } = {}) => {
      return runActionResult(
        { route: `/tourism?filter=${encodeURIComponent(filter)}`, action: { type: 'FILTER_TOURISM', filter }, reply: `Filtered tourism places by ${filter}.` },
        `Tourism filter: ${filter}`
      );
    },

    search_tourism: async ({ query = '' } = {}) => {
      return runActionResult(
        { route: `/tourism?search=${encodeURIComponent(query)}`, action: { type: 'SEARCH_TOURISM', query }, reply: `Searched tourism destinations for "${query}".` },
        `Searched tourism: ${query}`
      );
    },

    select_tourism_spot: async ({ spot = 'Hundru Falls' } = {}) => {
      return runActionResult(
        { route: `/tourism?spot=${encodeURIComponent(spot)}`, action: { type: 'SELECT_SPOT', spot }, reply: `Opened destination details and map for ${spot}.` },
        `Opened spot: ${spot}`
      );
    },

    open_tourism_section: async ({ section = 'workshops' } = {}) => {
      const isHost = String(section).toLowerCase().includes('host');
      return runActionResult(
        {
          route: isHost ? '/tourism?section=host-workshop' : '/tourism?section=workshops',
          action: { type: isHost ? 'OPEN_HOST_WORKSHOP' : 'SHOW_WORKSHOPS' },
          reply: isHost ? 'Opened the host a workshop proposal form.' : 'Opened artisan cultural immersion workshops.'
        },
        isHost ? 'Opened workshop proposal form' : 'Opened workshops'
      );
    },

    // --- MARKETPLACE, CART & ORDERING ---
    switch_marketplace_tab: async ({ tab = 'Clothes' } = {}) => {
      return runActionResult(
        { route: `/marketplace?tab=${encodeURIComponent(tab)}`, action: { type: 'SWITCH_TAB', tab }, reply: `Switched marketplace category to ${tab}.` },
        `Marketplace tab: ${tab}`
      );
    },

    list_marketplace_items: async ({ category = '', query = '' } = {}) => {
      const items = getOrderableCatalog(query || category);
      return JSON.stringify(items);
    },

    get_cart_summary: async () => {
      return getCartSummary(false).text;
    },

    add_to_cart: async ({ itemQuery, item, product, quantity = 1 } = {}) => {
      const query = itemQuery || item || product || 'shirt';
      const qty = Math.max(1, parseInt(quantity, 10) || 1);
      const key = `ADD_TO_CART:${String(query).toLowerCase()}:${qty}`;
      if (deduplicator?.shouldSkip(key)) {
        return getCartSummary(false).text;
      }
      deduplicator?.mark(key);

      const res = addProductToCart(query, qty, false);
      try {
        sessionStorage.setItem('vanaj_pending_action', JSON.stringify({ type: 'SYNC_CART', openCart: true, item: res.item }));
      } catch {}
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('vanaj:cart-action', { detail: { action: 'SYNC', openCart: true, item: res.item } }));
      }
      if (navigate) {
        navigate('/marketplace?openCart=true');
      }
      onActionExecuted?.({ label: `Added ${qty} × ${res.item.name} to cart` });
      return res.message;
    },

    remove_from_cart: async ({ itemQuery, item, product } = {}) => {
      const query = itemQuery || item || product || 'shirt';
      const res = removeProductFromCart(query, false);
      try {
        sessionStorage.setItem('vanaj_pending_action', JSON.stringify({ type: 'SYNC_CART', openCart: true }));
      } catch {}
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('vanaj:cart-action', { detail: { action: 'REMOVE', itemKey: query, item: res.removedItem } }));
      }
      if (navigate) {
        navigate('/marketplace?openCart=true');
      }
      onActionExecuted?.({ label: res.message });
      return res.message;
    },

    update_cart_quantity: async ({ itemQuery, item, product, quantity = 1 } = {}) => {
      const query = itemQuery || item || product || 'shirt';
      const res = updateProductCartQuantity(query, quantity, false);
      try {
        sessionStorage.setItem('vanaj_pending_action', JSON.stringify({ type: 'SYNC_CART', openCart: true }));
      } catch {}
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('vanaj:cart-action', { detail: { action: 'SYNC', openCart: true } }));
      }
      if (navigate) {
        navigate('/marketplace?openCart=true');
      }
      onActionExecuted?.({ label: res.message });
      return res.message;
    },

    open_cart: async () => {
      const summary = getCartSummary(false);
      return runActionResult(
        { route: '/marketplace?openCart=true', action: { type: 'OPEN_CART' }, reply: `Opened shopping cart. ${summary.text}` },
        'Opened cart'
      );
    },

    close_cart: async () => {
      return runActionResult({ route: null, action: { type: 'CLOSE_CART' }, reply: 'Closed shopping cart.' }, 'Closed cart');
    },

    clear_cart: async () => {
      clearShoppingCart();
      return runActionResult(
        { route: '/marketplace?openCart=true', action: { type: 'CLEAR_CART' }, reply: 'Cleared your shopping cart.' },
        'Cleared cart'
      );
    },

    open_checkout: async ({ itemQuery, item } = {}) => {
      const query = itemQuery || item;
      let summary = getCartSummary(false);
      if (summary.count === 0 && query) {
        addProductToCart(query, 1, false);
        summary = getCartSummary(false);
      }
      if (summary.count === 0) {
        if (navigate) navigate('/marketplace?openCart=true');
        return 'Your cart is currently empty. Ask the customer which handcrafted item they would like to order first.';
      }
      return runActionResult(
        { route: '/marketplace?checkout=true', action: { type: 'CHECKOUT' }, reply: `Opened checkout modal. ${summary.text}` },
        'Opened checkout'
      );
    },

    prefill_checkout: async ({ name, email, phone, address, pincode, notes } = {}) => {
      const details = {};
      if (name) details.name = String(name).trim();
      if (email) details.email = String(email).trim();
      if (phone) details.phone = String(phone).trim();
      if (address) details.address = String(address).trim();
      if (pincode) details.pincode = String(pincode).trim();
      if (notes) details.notes = String(notes).trim();

      return runActionResult(
        {
          route: '/marketplace?checkout=true',
          action: { type: 'PREFILL_CHECKOUT', details },
          reply: `Prefilled checkout form with customer details (${Object.keys(details).join(', ') || 'none'}).`
        },
        'Updated checkout form'
      );
    },

    place_order: async ({ name, email, phone, address, pincode, notes, itemQuery } = {}) => {
      let summary = getCartSummary(false);
      if (summary.count === 0 && itemQuery) {
        addProductToCart(itemQuery, 1, false);
        summary = getCartSummary(false);
      }

      if (summary.count === 0) {
        if (navigate) navigate('/marketplace');
        return 'Cannot place order because the shopping cart is empty. Ask the customer which product they want to add first.';
      }

      const cleanName = (name || '').trim();
      const cleanEmail = (email || '').trim();
      const cleanPhone = (phone || '').trim();
      const cleanAddress = (address || '').trim();
      const cleanPincode = (pincode || '').trim();
      const cleanNotes = (notes || '').trim();

      const missing = [];
      if (!cleanName) missing.push('full name');
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) missing.push('valid email address');
      if (!cleanPhone) missing.push('phone number');
      if (!cleanAddress) missing.push('delivery address');

      // Prefill whatever partial info was already gathered and open CheckoutModal
      const partialDetails = {
        ...(cleanName ? { name: cleanName } : {}),
        ...(cleanEmail ? { email: cleanEmail } : {}),
        ...(cleanPhone ? { phone: cleanPhone } : {}),
        ...(cleanAddress ? { address: cleanAddress } : {}),
        ...(cleanPincode ? { pincode: cleanPincode } : {}),
        ...(cleanNotes ? { notes: cleanNotes } : {})
      };

      if (missing.length > 0) {
        runActionResult(
          {
            route: '/marketplace?checkout=true',
            action: { type: 'PREFILL_CHECKOUT', details: partialDetails },
            reply: `Opened checkout form. Missing required details: ${missing.join(', ')}.`
          },
          'Opened checkout for missing details'
        );
        return `Missing required order details: ${missing.join(', ')}. Ask the customer for these details (or remind them they can also type them directly into the checkout form open on screen).`;
      }

      const orderId = generateOrderId();
      const orderDate = formatCurrentDate();
      const items = summary.items;
      const totalAmount = items.reduce(
        (sum, i) => sum + parsePriceValue(i.discountPrice || i.price) * (i.quantity || 1),
        0
      );

      const customerPayload = {
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        address: `${cleanAddress}${cleanPincode ? ` - PIN: ${cleanPincode}` : ''}`,
        rawAddress: cleanAddress,
        pincode: cleanPincode,
        notes: cleanNotes
      };

      try {
        const orderResult = await createOrderInSupabase({
          order: { id: orderId, date: orderDate, items, total: totalAmount },
          customer: customerPayload
        });

        const result = await sendOrderReceipt({
          order: { id: orderId, date: orderDate, items, total: totalAmount },
          customer: customerPayload
        });

        const completedOrder = {
          orderId,
          date: orderDate,
          items,
          total: totalAmount,
          customer: customerPayload,
          isSimulated: result.simulated,
          confirmationCall: orderResult?.confirmationCall || null
        };

        clearShoppingCart();
        try {
          sessionStorage.setItem('vanaj_last_voice_order', JSON.stringify(completedOrder));
          sessionStorage.setItem('vanaj_pending_action', JSON.stringify({ type: 'ORDER_COMPLETED' }));
        } catch {}

        const autoMsg = await sendAutomatedMessage({
          channel: cleanPhone ? 'whatsapp' : 'in_app',
          recipientPhone: cleanPhone,
          customerName: cleanName,
          orderId,
          totalAmount: `₹${totalAmount.toLocaleString('en-IN')}`,
          itemsSummary: items.map(i => `${i.name} x${i.quantity || 1}`).join(', '),
          message: buildOrderConfirmationMessage({
            orderId,
            customerName: cleanName,
            itemsSummary: items.map(i => `${i.name} x${i.quantity || 1}`).join(', '),
            totalAmount
          }),
          triggerType: 'voice_order_confirmation'
        }).catch(() => null);

        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('vanaj:checkout-order-completed', { detail: completedOrder }));
          window.dispatchEvent(new CustomEvent('vanaj:cart-action', { detail: { action: 'ORDER_COMPLETED' } }));
        }
        if (navigate) {
          navigate('/marketplace?checkout=true');
        }

        onActionExecuted?.({ label: `Order confirmed: ${orderId} (₹${totalAmount.toLocaleString('en-IN')})` });
        const autoNotice = autoMsg
          ? ` Automated confirmation message (${autoMsg.channel}${autoMsg.simulated ? ' preview' : ''}) also logged.`
          : '';
        return `Order placed successfully! Order ID: ${orderId}. Total: Rs.${totalAmount.toLocaleString('en-IN')}. Receipt dispatched to ${cleanEmail}${result.simulated ? ' (simulated mode)' : ''}.${autoNotice}`;
      } catch (err) {
        return `Failed to submit order: ${err?.text || err?.message || 'Unknown error'}. Opened checkout form so the customer can review and submit manually.`;
      }
    },

    // --- AUTOMATED MESSAGING & WHATSAPP ---
    send_automated_message: async ({
      channel = 'in_app',
      recipientPhone = '',
      customerName = 'Valued Customer',
      message = '',
      orderId = '',
      triggerType = 'agent_automated'
    } = {}) => {
      const cart = getCartSummary(false);
      const entry = await sendAutomatedMessage({
        channel,
        recipientPhone,
        customerName,
        message,
        orderId,
        totalAmount: cart.total ? `₹${cart.total.toLocaleString('en-IN')}` : '',
        itemsSummary: cart.items.map(i => `${i.name} x${i.quantity || 1}`).join(', '),
        triggerType
      });

      onActionExecuted?.({
        label: `Automated ${entry.channel} message ${entry.simulated ? '(preview)' : 'sent'} to ${entry.recipient}`
      });

      if (entry.requiresPhoneNumber) {
        return `Automated ${entry.channel} message logged in preview mode because no ${entry.channel === 'sms' ? 'Twilio' : 'ElevenLabs WhatsApp Business'} phone number is connected on the server yet. Message: "${entry.message}".`;
      }
      return `Automated ${entry.channel} message dispatched to ${entry.recipient}: "${entry.message}"`;
    },

    open_whatsapp_chat: async ({ message = '', itemQuery = '' } = {}) => {
      const text = (message || '').trim() || (itemQuery ? `Johar! I am interested in ${itemQuery} from Vanaj Marketplace.` : 'Johar! I need help with Vanaj Marketplace.');
      const url = `https://wa.me/919341931941?text=${encodeURIComponent(text)}`;
      if (typeof window !== 'undefined' && typeof window.open === 'function') {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
      onActionExecuted?.({ label: 'Opened WhatsApp chat (+91 9341931941)' });
      return `Opened WhatsApp chat with Vanaj support (+91 9341931941) with message: "${text}".`;
    },

    log_support_issue: async ({
      name = 'Caller',
      customerName = '',
      phone = '',
      customerPhone = '',
      orderId = '',
      category = 'general',
      summary = '',
      billingAddress = '',
      requestedChanges = {}
    } = {}) => {
      const resolvedPhone = String(customerPhone || phone || '').trim();
      const resolvedName = String(customerName || name || 'Caller').trim();
      const resolvedSummary = String(summary || '').trim();
      if (!resolvedPhone || !resolvedSummary) {
        return 'Ask the customer for their phone number and a brief summary of the issue or update needed before logging it.';
      }

      const mergedChanges = {
        ...(requestedChanges && typeof requestedChanges === 'object' ? requestedChanges : {}),
        ...(billingAddress ? { billing_address: String(billingAddress).trim() } : {})
      };

      const res = await fetch('/api/automated-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_support_issue',
          customerName: resolvedName,
          customerPhone: resolvedPhone,
          orderId,
          category,
          summary: resolvedSummary,
          requestedChanges: mergedChanges,
          source: 'in_app_voice_call'
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        return `Could not log support issue right now: ${data.error || res.status}`;
      }

      onActionExecuted?.({ label: `Support issue logged (${data.issueId || 'saved'}) for ${resolvedName}` });
      return `Support issue ${data.issueId || ''} has been logged for ${resolvedName} (${resolvedPhone}). Our admin team can now review and resolve it in the Admin console.`;
    },

    send_order_details_whatsapp: async ({ phone = '', recipientPhone = '', orderId = '', customerName = '' } = {}) => {
      const resolvedPhone = String(recipientPhone || phone || '').trim();
      if (!resolvedPhone && !orderId) {
        return 'Please ask the customer for their registered phone number or Order ID to send their order details on WhatsApp.';
      }

      const res = await fetch('/api/automated-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'order_details_whatsapp',
          recipientPhone: resolvedPhone,
          orderId,
          customerName
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        return `Could not send order details on WhatsApp: ${data.notice || data.error || res.status}`;
      }

      if (data.halted) {
        return 'Automated WhatsApp messages are currently paused for this phone number by the Vanaj support team.';
      }

      onActionExecuted?.({
        label: data.sent
          ? `Order details sent via WhatsApp to ${data.recipient}`
          : `Order details WhatsApp ${data.simulated ? '(preview)' : 'processed'}`
      });
      return data.sent
        ? `Sent ${data.matchedOrders} matching order detail(s) to ${data.recipient} on WhatsApp.`
        : `Order lookup matched ${data.matchedOrders} order(s). ${data.notice || 'WhatsApp preview recorded.'}`;
    }
  };
}
