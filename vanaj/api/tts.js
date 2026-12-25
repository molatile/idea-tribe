// Serverless ElevenLabs TTS proxy
// Browser default voice: Sarah (EXAVITQu4vr4xnSDxMaL)
// Order confirmation call voice: Rahul S (Dy1awEdnuMQtEftpr6Pa) via GET /api/tts?orderId=...&sig=...
import { createServiceClient } from './_adminAuth.js';
import {
  DEFAULT_ORDER_VOICE_ID,
  buildOrderConfirmationAudioUrl,
  buildOrderConfirmationSpeech,
  verifyOrderAudioToken,
} from './_edesy.js';

const DEFAULT_VOICE_ID = 'EXAVITQu4vr4xnSDxMaL';

async function synthesizeWithElevenLabs(
  apiKey,
  voiceId,
  text,
  { timeoutMs = 8000, modelId = 'eleven_multilingual_v2', outputFormat = '' } = {}
) {
  const qs = outputFormat ? `?output_format=${encodeURIComponent(outputFormat)}` : '';
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}${qs}`;
  return fetch(url, {
    method: 'POST',
    headers: {
      'xi-api-key': apiKey,
      'Content-Type': 'application/json',
      'Accept': 'audio/mpeg'
    },
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({
      text,
      model_id: modelId,
      voice_settings: {
        stability: 0.6,
        similarity_boost: 0.8,
        style: 0.0,
        use_speaker_boost: true
      }
    })
  });
}

export default async function handler(req, res) {
  // CORS configuration
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,HEAD,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  // Signed GET/HEAD (or POST from Edesy answer URL) for VoiceML JSON or ElevenLabs MP3 audio
  const mode = String(req.query?.mode || '').trim().toLowerCase();
  if (req.method === 'GET' || req.method === 'HEAD' || (req.method === 'POST' && mode === 'voiceml')) {
    const orderId = String(req.query?.orderId || '').trim();
    const sig = String(req.query?.sig || '').trim();
    if (!orderId || !verifyOrderAudioToken(orderId, sig)) {
      return res.status(403).json({ error: 'Invalid or missing audio signature.' });
    }

    if (mode === 'voiceml') {
      const forwardedProto = String(req.headers?.['x-forwarded-proto'] || 'https').split(',')[0].trim();
      const hostHeader = String(req.headers?.['x-forwarded-host'] || req.headers?.host || '').split(',')[0].trim();
      const origin = hostHeader && !hostHeader.includes('localhost') ? `${forwardedProto}://${hostHeader}` : 'https://www.vanaj-jhar.com';
      const audioUrl = buildOrderConfirmationAudioUrl(orderId, origin);
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({
        instructions: [
          { verb: 'play', url: audioUrl },
          { verb: 'hangup' },
        ],
      });
    }

    if (req.method === 'HEAD') {
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Accept-Ranges', 'none');
      res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600');
      return res.status(200).end();
    }

    const apiKey = (process.env.ELEVENLABS_API_KEY || '').trim();
    if (!apiKey) {
      return res.status(503).json({ error: 'ELEVENLABS_API_KEY is not configured.' });
    }

    const serviceClient = createServiceClient();
    if (!serviceClient) {
      return res.status(503).json({ error: 'Order database is not configured.' });
    }

    const { data: order, error } = await serviceClient
      .from('orders')
      .select('id, customer_name, items, total')
      .eq('id', orderId)
      .maybeSingle();

    if (error || !order) {
      return res.status(404).json({ error: 'Order not found.' });
    }

    const speechText = buildOrderConfirmationSpeech({
      orderId: order.id,
      customerName: order.customer_name,
      items: order.items,
      totalAmount: order.total,
    });
    const orderVoiceId = (process.env.ELEVENLABS_ORDER_VOICE_ID || DEFAULT_ORDER_VOICE_ID).trim();

    try {
      const ttsOpts = {
        timeoutMs: 9000,
        modelId: 'eleven_multilingual_v2',
        outputFormat: 'mp3_44100_64',
      };
      let response = await synthesizeWithElevenLabs(apiKey, orderVoiceId, speechText, ttsOpts);
      if (!response.ok && orderVoiceId !== DEFAULT_VOICE_ID) {
        response = await synthesizeWithElevenLabs(apiKey, DEFAULT_VOICE_ID, speechText, ttsOpts);
      }
      if (!response.ok) {
        return res.status(response.status).json({ error: `ElevenLabs API error (${response.status})` });
      }

      const audioBuffer = await response.arrayBuffer();
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Content-Length', audioBuffer.byteLength);
      res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=3600');
      return res.status(200).send(Buffer.from(audioBuffer));
    } catch (err) {
      return res.status(500).json({ error: err.message || 'Failed to generate order audio.' });
    }
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Only GET/POST are accepted.' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: 'Invalid JSON body.' });
    }
  }

  const { text, voiceId = DEFAULT_VOICE_ID } = body || {};
  const trimmed = (text || '').trim();

  if (!trimmed) {
    return res.status(400).json({ error: 'No text provided for speech synthesis.' });
  }

  const apiKey = process.env.ELEVENLABS_API_KEY;

  if (!apiKey) {
    return res.status(503).json({
      error: 'ELEVENLABS_API_KEY is not configured on the server.',
      fallbackToBrowser: true
    });
  }

  try {
    const response = await synthesizeWithElevenLabs(apiKey, voiceId, trimmed, { timeoutMs: 6000 });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      return res.status(response.status).json({
        error: `ElevenLabs API error (${response.status})`,
        details: errText,
        fallbackToBrowser: true
      });
    }

    const audioBuffer = await response.arrayBuffer();
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Content-Length', audioBuffer.byteLength);
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=86400');
    return res.status(200).send(Buffer.from(audioBuffer));
  } catch (err) {
    return res.status(500).json({
      error: err.message || 'Error generating speech from ElevenLabs',
      fallbackToBrowser: true
    });
  }
}
