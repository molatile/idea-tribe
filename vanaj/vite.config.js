import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import translateHandler from './api/translate.js';
import voiceNavigateHandler from './api/voice-navigate.js';
import ttsHandler from './api/tts.js';
import elevenlabsSessionHandler from './api/elevenlabs-session.js';
import automatedMessageHandler from './api/automated-message.js';
import adminUsersHandler from './api/admin-users.js';
import orderStatusEmailHandler from './api/order-status-email.js';
import createOrderHandler from './api/create-order.js';
import catalogHandler from './api/catalog.js';
import adminCatalogHandler from './api/admin-catalog.js';
import tourismBookingsHandler from './api/tourism-bookings.js';
import adminTourismBookingsHandler from './api/admin-tourism-bookings.js';

function createApiMiddleware(apiHandler, envVars) {
  return (req, res) => {
    if (envVars) {
      for (const [k, v] of Object.entries(envVars)) {
        if (v && !process.env[k]) {
          process.env[k] = v;
        }
      }
    }

    if (req.method === 'OPTIONS') {
      res.statusCode = 200;
      res.end();
      return;
    }

    let raw = '';
    req.on('data', chunk => {
      raw += chunk;
    });
    req.on('end', async () => {
      try {
        let parsedBody = {};
        if (raw) {
          try {
            parsedBody = JSON.parse(raw);
          } catch {}
        }
        const adaptedReq = {
          method: req.method,
          headers: req.headers,
          url: req.url,
          query: Object.fromEntries(new URL(req.url || '/', 'http://localhost').searchParams),
          body: parsedBody
        };
        const adaptedRes = {
          statusCode: 200,
          setHeader(key, value) {
            res.setHeader(key, value);
          },
          status(code) {
            this.statusCode = code;
            return this;
          },
          json(data) {
            res.statusCode = this.statusCode;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify(data));
          },
          send(data) {
            res.statusCode = this.statusCode;
            res.end(data);
          },
          end() {
            res.end();
          }
        };
        await apiHandler(adaptedReq, adaptedRes);
      } catch (err) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: err.message || 'Server error' }));
      }
    });
  };
}

function localDevApiPlugin(envVars) {
  return {
    name: 'local-dev-api',
    configureServer(server) {
      server.middlewares.use('/api/translate', createApiMiddleware(translateHandler, envVars));
      server.middlewares.use('/api/voice-navigate', createApiMiddleware(voiceNavigateHandler, envVars));
      server.middlewares.use('/api/tts', createApiMiddleware(ttsHandler, envVars));
      server.middlewares.use('/api/elevenlabs-session', createApiMiddleware(elevenlabsSessionHandler, envVars));
      server.middlewares.use('/api/automated-message', createApiMiddleware(automatedMessageHandler, envVars));
      server.middlewares.use('/api/admin-users', createApiMiddleware(adminUsersHandler, envVars));
      server.middlewares.use('/api/order-status-email', createApiMiddleware(orderStatusEmailHandler, envVars));
      server.middlewares.use('/api/create-order', createApiMiddleware(createOrderHandler, envVars));
      server.middlewares.use('/api/catalog', createApiMiddleware(catalogHandler, envVars));
      server.middlewares.use('/api/admin-catalog', createApiMiddleware(adminCatalogHandler, envVars));
      server.middlewares.use('/api/tourism-bookings', createApiMiddleware(tourismBookingsHandler, envVars));
      server.middlewares.use('/api/admin-tourism-bookings', createApiMiddleware(adminTourismBookingsHandler, envVars));
    },
    configurePreviewServer(server) {
      server.middlewares.use('/api/translate', createApiMiddleware(translateHandler, envVars));
      server.middlewares.use('/api/voice-navigate', createApiMiddleware(voiceNavigateHandler, envVars));
      server.middlewares.use('/api/tts', createApiMiddleware(ttsHandler, envVars));
      server.middlewares.use('/api/elevenlabs-session', createApiMiddleware(elevenlabsSessionHandler, envVars));
      server.middlewares.use('/api/automated-message', createApiMiddleware(automatedMessageHandler, envVars));
      server.middlewares.use('/api/admin-users', createApiMiddleware(adminUsersHandler, envVars));
      server.middlewares.use('/api/order-status-email', createApiMiddleware(orderStatusEmailHandler, envVars));
      server.middlewares.use('/api/create-order', createApiMiddleware(createOrderHandler, envVars));
      server.middlewares.use('/api/catalog', createApiMiddleware(catalogHandler, envVars));
      server.middlewares.use('/api/admin-catalog', createApiMiddleware(adminCatalogHandler, envVars));
      server.middlewares.use('/api/tourism-bookings', createApiMiddleware(tourismBookingsHandler, envVars));
      server.middlewares.use('/api/admin-tourism-bookings', createApiMiddleware(adminTourismBookingsHandler, envVars));
    }
  };
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const geminiKey = env.GEMINI_API_KEY || env.VITE_GEMINI_API_KEY || process.env.GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY;
  const elevenlabsKey = env.ELEVENLABS_API_KEY || process.env.ELEVENLABS_API_KEY;
  const elevenlabsAgentId = env.ELEVENLABS_AGENT_ID || env.VITE_ELEVENLABS_AGENT_ID || process.env.ELEVENLABS_AGENT_ID || process.env.VITE_ELEVENLABS_AGENT_ID;

  if (geminiKey) {
    process.env.GEMINI_API_KEY = geminiKey;
  }
  if (elevenlabsKey) {
    process.env.ELEVENLABS_API_KEY = elevenlabsKey;
  }
  if (elevenlabsAgentId) {
    process.env.ELEVENLABS_AGENT_ID = elevenlabsAgentId;
  }

  const envVars = {
    GEMINI_API_KEY: geminiKey,
    ELEVENLABS_API_KEY: elevenlabsKey,
    ELEVENLABS_AGENT_ID: elevenlabsAgentId,
    ELEVENLABS_ORDER_VOICE_ID: env.ELEVENLABS_ORDER_VOICE_ID || process.env.ELEVENLABS_ORDER_VOICE_ID,
    ELEVENLABS_WHATSAPP_PHONE_NUMBER_ID: env.ELEVENLABS_WHATSAPP_PHONE_NUMBER_ID || process.env.ELEVENLABS_WHATSAPP_PHONE_NUMBER_ID,
    ELEVENLABS_WHATSAPP_TEMPLATE_NAME: env.ELEVENLABS_WHATSAPP_TEMPLATE_NAME || process.env.ELEVENLABS_WHATSAPP_TEMPLATE_NAME,
    EDESY_API_KEY: env.EDESY_API_KEY || process.env.EDESY_API_KEY,
    EDESY_FROM_NUMBER: env.EDESY_FROM_NUMBER || process.env.EDESY_FROM_NUMBER,
    EDESY_ORDER_CALL_MODE: env.EDESY_ORDER_CALL_MODE || process.env.EDESY_ORDER_CALL_MODE,
    EDESY_VOICE_AGENT_ID: env.EDESY_VOICE_AGENT_ID || process.env.EDESY_VOICE_AGENT_ID,
    EDESY_VOICE_AGENT_API_KEY: env.EDESY_VOICE_AGENT_API_KEY || process.env.EDESY_VOICE_AGENT_API_KEY,
    EDESY_WEBHOOK_SECRET: env.EDESY_WEBHOOK_SECRET || process.env.EDESY_WEBHOOK_SECRET,
    EDESY_WHATSAPP_PHONE_NUMBER_ID: env.EDESY_WHATSAPP_PHONE_NUMBER_ID || process.env.EDESY_WHATSAPP_PHONE_NUMBER_ID,
    EDESY_WHATSAPP_TEMPLATE_NAME: env.EDESY_WHATSAPP_TEMPLATE_NAME || process.env.EDESY_WHATSAPP_TEMPLATE_NAME,
    EDESY_ORDER_DETAILS_TEMPLATE_NAME: env.EDESY_ORDER_DETAILS_TEMPLATE_NAME || process.env.EDESY_ORDER_DETAILS_TEMPLATE_NAME,
    EDESY_WHATSAPP_TEMPLATE_LANG: env.EDESY_WHATSAPP_TEMPLATE_LANG || process.env.EDESY_WHATSAPP_TEMPLATE_LANG,
    PUBLIC_SITE_URL: env.PUBLIC_SITE_URL || process.env.PUBLIC_SITE_URL,
    TWILIO_ACCOUNT_SID: env.TWILIO_ACCOUNT_SID || process.env.TWILIO_ACCOUNT_SID,
    TWILIO_AUTH_TOKEN: env.TWILIO_AUTH_TOKEN || process.env.TWILIO_AUTH_TOKEN,
    TWILIO_PHONE_NUMBER: env.TWILIO_PHONE_NUMBER || process.env.TWILIO_PHONE_NUMBER,
    BREVO_API_KEY: env.BREVO_API_KEY || process.env.BREVO_API_KEY,
    BREVO_SENDER_EMAIL: env.BREVO_SENDER_EMAIL || process.env.BREVO_SENDER_EMAIL,
    BREVO_SENDER_NAME: env.BREVO_SENDER_NAME || process.env.BREVO_SENDER_NAME,
    BREVO_RECEIPT_EMAIL: env.BREVO_RECEIPT_EMAIL || process.env.BREVO_RECEIPT_EMAIL,
    SUPABASE_URL: process.env.SUPABASE_URL || env.SUPABASE_URL || env.VITE_SUPABASE_URL || process.env.VITE_SUPABASE_URL,
    VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL || env.VITE_SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_ROLE_KEY
  };

  return {
    plugins: [react(), localDevApiPlugin(envVars)],
  };
});
