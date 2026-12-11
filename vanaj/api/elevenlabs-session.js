// Serverless ElevenLabs Conversational AI session proxy
// Generates a short-lived WebRTC conversation token (or signed WebSocket URL)
// while keeping ELEVENLABS_API_KEY and ELEVENLABS_AGENT_ID secure on the server.

const ELEVENLABS_API_BASE = 'https://api.elevenlabs.io/v1/convai/conversation';

async function fetchElevenLabsAuth(endpoint, agentId, apiKey) {
  const url = `${ELEVENLABS_API_BASE}/${endpoint}?agent_id=${encodeURIComponent(agentId)}`;
  const headers = apiKey ? { 'xi-api-key': apiKey } : {};
  const response = await fetch(url, {
    method: 'GET',
    headers,
    signal: AbortSignal.timeout(8000)
  });

  if (!response.ok) {
    const details = await response.text().catch(() => '');
    const err = new Error(`ElevenLabs API error (${response.status})`);
    err.status = response.status;
    err.details = details;
    throw err;
  }

  return response.json();
}

async function fetchAuthWithPublicFallback(endpoint, agentId, apiKey) {
  if (!apiKey) {
    return fetchElevenLabsAuth(endpoint, agentId, null);
  }

  try {
    return await fetchElevenLabsAuth(endpoint, agentId, apiKey);
  } catch (err) {
    // If the server API key lacks convai_read permission (e.g. TTS-only key),
    // retry without the key so public agents still connect seamlessly.
    if (err.status === 401 || err.status === 403) {
      return fetchElevenLabsAuth(endpoint, agentId, null);
    }
    throw err;
  }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed. Only POST is accepted.' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: 'Invalid JSON body.' });
    }
  }

  const requestedType = body?.connectionType === 'websocket' ? 'websocket' : 'webrtc';
  const customAgentId = typeof body?.agentId === 'string' ? body.agentId.trim() : '';
  const agentId = customAgentId || process.env.ELEVENLABS_AGENT_ID || process.env.VITE_ELEVENLABS_AGENT_ID || '';
  const apiKey = process.env.ELEVENLABS_API_KEY;

  if (!agentId) {
    return res.status(503).json({
      error: 'ELEVENLABS_AGENT_ID is not configured on the server.',
      missingAgentId: true
    });
  }

  try {
    if (requestedType === 'webrtc') {
      try {
        const data = await fetchAuthWithPublicFallback('token', agentId, apiKey);
        if (data?.token) {
          res.setHeader('Cache-Control', 'no-store');
          return res.status(200).json({
            conversationToken: data.token,
            connectionType: 'webrtc',
            agentId
          });
        }
      } catch (webrtcErr) {
        // Fall back to signed WebSocket URL only when WebRTC isn't rejected for auth/404
        if (webrtcErr.status === 401 || webrtcErr.status === 403 || webrtcErr.status === 404) {
          throw webrtcErr;
        }
      }
    }

    if (!apiKey) {
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({
        agentId,
        connectionType: 'websocket',
        publicAgent: true
      });
    }

    try {
      const signedData = await fetchElevenLabsAuth('get-signed-url', agentId, apiKey);
      if (!signedData?.signed_url) {
        return res.status(502).json({ error: 'No signed URL returned by ElevenLabs.' });
      }

      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json({
        signedUrl: signedData.signed_url,
        connectionType: 'websocket',
        agentId
      });
    } catch (wsErr) {
      // Allow public ElevenLabs agents to connect over WebSocket even if API key lacks convai_read
      if (wsErr.status === 401 || wsErr.status === 403) {
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).json({
          agentId,
          connectionType: 'websocket',
          publicAgent: true
        });
      }
      throw wsErr;
    }
  } catch (err) {
    const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
    return res.status(status).json({
      error: err.message || 'Failed to start ElevenLabs support session.',
      details: err.details || undefined
    });
  }
}
