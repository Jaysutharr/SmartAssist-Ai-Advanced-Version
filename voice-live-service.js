/**
 * SmartAssist AI — Voice Assistant Gemini Live Service
 * Manages bi-directional WebSocket duplex communication between browser and
 * Google Gemini Live API (bidiGenerateContent).
 * 
 * Supports:
 * - Real-time 16kHz PCM audio streaming from browser to Gemini
 * - Real-time 24kHz PCM audio playback streaming from Gemini to browser
 * - Instant voice interruption (bidiGenerateContent VAD & client interrupt)
 * - Text prompt injection and live transcript synthesis
 */

import { WebSocketServer } from 'ws';
import { GoogleGenAI } from '@google/genai';

const LIVE_MODEL = 'gemini-2.5-flash-native-audio-latest';

export function setupVoiceLiveWebSocket(server, getApiKey) {
  const wss = new WebSocketServer({ noServer: true });

  // Handle HTTP upgrade only on /api/voice/live
  server.on('upgrade', (request, socket, head) => {
    try {
      const url = new URL(request.url, `http://${request.headers.host || 'localhost:3000'}`);
      if (url.pathname === '/api/voice/live') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
      }
    } catch (err) {
      console.error('[VoiceLive Upgrade Error]:', err);
      socket.destroy();
    }
  });

  wss.on('connection', async (clientWs, req) => {
    let session = null;
    let isClosing = false;

    const safeSend = (payload) => {
      if (clientWs.readyState === clientWs.OPEN) {
        try {
          clientWs.send(JSON.stringify(payload));
        } catch (_) {}
      }
    };

    try {
      const apiKey = typeof getApiKey === 'function' ? getApiKey() : process.env.GEMINI_API_KEY;
      if (!apiKey) {
        safeSend({ type: 'error', error: 'Gemini API key is not configured in .env' });
        clientWs.close(1008, 'Missing API Key');
        return;
      }

      const url = new URL(req.url, `http://${req.headers.host || 'localhost:3000'}`);
      const voiceParam = url.searchParams.get('voice') || 'Aoede';

      const ai = new GoogleGenAI({ apiKey });

      safeSend({ type: 'status', status: 'connecting', message: 'Connecting to Gemini Live API…' });

      session = await ai.live.connect({
        model: LIVE_MODEL,
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: voiceParam
              }
            }
          },
          systemInstruction: {
            parts: [{
              text: `You are SmartAssist AI Voice Assistant, a friendly, intelligent university study and engineering mentor.
Speak naturally and concisely in English.
Your responses are spoken aloud to the student, so NEVER output markdown formatting, bullet points, asterisks, or code snippets unless specifically asked to spell them out.
Provide conversational, helpful, and natural direct answers as if speaking in person.`
            }]
          }
        },
        callbacks: {
          onopen: () => {
            safeSend({ type: 'connected' });
          },
          onmessage: (msg) => {
            if (msg.setupComplete) {
              safeSend({ type: 'ready', model: LIVE_MODEL });
            }
            if (msg.serverContent) {
              const parts = msg.serverContent.modelTurn?.parts || [];
              for (const part of parts) {
                if (part.inlineData && part.inlineData.data) {
                  safeSend({
                    type: 'audio',
                    data: part.inlineData.data,
                    mimeType: part.inlineData.mimeType || 'audio/pcm;rate=24000'
                  });
                }
                if (part.text) {
                  // Some models return spoken transcript or thought
                  const cleanText = part.text.replace(/\*\*[^*]+\*\*/g, '').trim();
                  if (cleanText) {
                    safeSend({
                      type: 'transcript',
                      role: 'model',
                      text: cleanText
                    });
                  }
                }
              }
              if (msg.serverContent.interrupted) {
                safeSend({ type: 'interrupted' });
              }
              if (msg.serverContent.turnComplete) {
                safeSend({ type: 'turnComplete' });
              }
            }
            if (msg.turnComplete) {
              safeSend({ type: 'turnComplete' });
            }
          },
          onerror: (err) => {
            console.error('[VoiceLive] Gemini Live error:', err?.message || err);
            safeSend({ type: 'error', error: err?.message || 'Gemini Live encountered an error.' });
          },
          onclose: (e) => {
            if (!isClosing) {
              safeSend({ type: 'disconnected', reason: e?.reason || 'Gemini Live session ended.' });
            }
          }
        }
      });

      clientWs.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString());

          if (msg.type === 'audio' && msg.data) {
            // Forward user microphone PCM chunk
            if (session) {
              session.sendRealtimeInput({
                media: {
                  mimeType: msg.mimeType || 'audio/pcm;rate=16000',
                  data: msg.data
                }
              });
            }
          } else if (msg.type === 'text' && msg.text) {
            // Forward user typed fallback or suggestion prompt
            if (session) {
              session.sendClientContent({
                turns: [{
                  role: 'user',
                  parts: [{ text: msg.text }]
                }],
                turnComplete: true
              });
            }
          } else if (msg.type === 'interrupt' || msg.type === 'interrupted') {
            // Client interrupted playback
            safeSend({ type: 'interrupted' });
          } else if (msg.type === 'end') {
            isClosing = true;
            if (session) session.close();
            clientWs.close();
          }
        } catch (e) {
          console.error('[VoiceLive] Client message parsing error:', e);
        }
      });

      clientWs.on('close', () => {
        isClosing = true;
        if (session) {
          try {
            session.close();
          } catch (_) {}
          session = null;
        }
      });

      clientWs.on('error', (err) => {
        console.error('[VoiceLive] Client WS error:', err);
        isClosing = true;
        if (session) {
          try {
            session.close();
          } catch (_) {}
          session = null;
        }
      });

    } catch (err) {
      console.error('[VoiceLive] Initialization error:', err);
      safeSend({ type: 'error', error: err.message || 'Could not connect to Gemini Live.' });
      clientWs.close(1011, 'Init error');
    }
  });

  return wss;
}
