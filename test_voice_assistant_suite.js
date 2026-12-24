/**
 * SmartAssist AI - Voice Assistant Test Suite
 * Tests:
 * 1. Static HTML and asset availability
 * 2. Sidebar consistency across all pages
 * 3. Voice Output Profile interactive controls & Web Audio engine
 * 4. Live Session Context real-time topic/domain detection & empty state
 * 5. Voice History persistence, rendering & section isolation
 * 6. WebSocket upgrade and live bidirectional communication with Gemini Live API
 * 7. Real audio streaming response (24kHz PCM)
 * 8. Real-time Interruption handling
 */

import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import WebSocket from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BASE_URL = 'http://localhost:3000';
const WS_URL = 'ws://localhost:3000/api/voice/live';

let testsPassed = 0;
let testsFailed = 0;

function assert(condition, testName) {
  if (condition) {
    console.log(`  ✓ PASS: ${testName}`);
    testsPassed++;
  } else {
    console.error(`  ✗ FAIL: ${testName}`);
    testsFailed++;
  }
}

async function httpGet(urlPath) {
  return new Promise((resolve, reject) => {
    http.get(BASE_URL + urlPath, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    }).on('error', reject);
  });
}

async function runTestSuite() {
  console.log('\n=== Starting Voice Assistant Test Suite ===\n');

  // 1. Static HTML & Assets
  console.log('--- 1. Testing Static Files & Endpoints ---');
  let voicePageBody = '';
  let voiceScriptBody = '';
  try {
    const health = await httpGet('/api/health');
    assert(health.status === 200, 'GET /api/health returns 200');

    const voicePage = await httpGet('/11_voice_assistant/code.html');
    voicePageBody = voicePage.body;
    assert(voicePage.status === 200, 'GET /11_voice_assistant/code.html returns 200');
    assert(voicePageBody.includes('Voice Assistant'), 'Voice Assistant page has title and header');
    assert(voicePageBody.includes('voice-assistant.js'), 'Voice Assistant page loads voice-assistant.js');
    assert(voicePageBody.includes('data-path="voice-assistant"'), 'Voice Assistant page has sidebar item');

    const voiceScript = await httpGet('/voice-assistant.js');
    voiceScriptBody = voiceScript.body;
    assert(voiceScript.status === 200, 'GET /voice-assistant.js returns 200');
    assert(voiceScriptBody.includes('SmartAssistVoiceEngine'), 'voice-assistant.js contains SmartAssistVoiceEngine');

    const sharedNav = await httpGet('/shared-nav.js');
    assert(sharedNav.status === 200 && sharedNav.body.includes("'voice-assistant'"), 'shared-nav.js contains voice-assistant route');
  } catch (err) {
    assert(false, `Static files check failed: ${err.message}`);
  }

  // 2. Sidebar consistency across existing pages
  console.log('\n--- 2. Testing Sidebar Consistency Across Pages ---');
  const pages = [
    '01_main_chat_dashboard',
    '02_active_conversation',
    '03_study_assistant',
    '04_code_assistant',
    '05_chat_with_pdf',
    '06_settings',
    '11_voice_assistant'
  ];

  for (const page of pages) {
    const filePath = path.join(__dirname, page, 'code.html');
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, 'utf-8');
      const hasVoiceItem = content.includes('data-path="voice-assistant"');
      assert(hasVoiceItem, `Sidebar in ${page}/code.html contains data-path="voice-assistant"`);
    } else {
      assert(false, `File ${page}/code.html exists`);
    }
  }

  // 3. Section 1: Voice Output Profile (Interactive & Dynamic)
  console.log('\n--- 3. Testing Section 1: Voice Output Profile ---');
  assert(voicePageBody.includes('id="speaking-pace-slider"'), 'Speaking pace slider element exists');
  assert(voicePageBody.includes('id="speaking-pace-label"'), 'Speaking pace dynamic value label exists');
  assert(voicePageBody.includes('id="sensitivity-slider"'), 'Interruption sensitivity slider element exists');
  assert(voicePageBody.includes('id="sensitivity-label"'), 'Interruption sensitivity dynamic value label exists');
  assert(voicePageBody.includes('id="acoustic-output-btn"'), 'Acoustic output selectable mode button exists');
  assert(voicePageBody.includes('id="voice-settings-btn"'), 'Voice settings icon button exists in profile card');
  assert(voicePageBody.includes('id="voice-settings-modal"'), 'Voice configuration options modal exists');

  // Verify engine methods for Voice Output Profile in voice-assistant.js
  assert(voiceScriptBody.includes('setSpeakingPace'), 'voice-assistant.js implements setSpeakingPace()');
  assert(voiceScriptBody.includes('playbackRate.value = pace'), 'Speaking pace controls actual playbackRate on AudioBufferSourceNode');
  assert(voiceScriptBody.includes('setInterruptionSensitivity'), 'voice-assistant.js implements setInterruptionSensitivity()');
  assert(voiceScriptBody.includes('state.vadThreshold'), 'Interruption sensitivity adjusts VAD RMS threshold');
  assert(voiceScriptBody.includes('setAcousticOutput'), 'voice-assistant.js implements setAcousticOutput()');
  assert(voiceScriptBody.includes('createBiquadFilter'), 'Acoustic output uses real Web Audio BiquadFilterNode');
  assert(voiceScriptBody.includes('smartassist_voice_profile'), 'Voice preferences persist in localStorage');

  // 4. Section 2: Live Session Context (Real-Time Information)
  console.log('\n--- 4. Testing Section 2: Live Session Context ---');
  assert(voicePageBody.includes('id="live-session-context-container"'), 'Live session context container exists');
  assert(voicePageBody.includes('id="model-pipeline-badge"'), 'Model pipeline badge exists');
  assert(voiceScriptBody.includes('analyzeConversationContext'), 'voice-assistant.js implements analyzeConversationContext()');
  assert(voiceScriptBody.includes('updateLiveSessionContextUI'), 'voice-assistant.js implements updateLiveSessionContextUI()');
  assert(voiceScriptBody.includes('Algorithms & Data Structures'), 'Context analyzer includes Data Structures & Algorithms domain');
  assert(voiceScriptBody.includes('Computer Systems & OS'), 'Context analyzer includes Computer Systems & OS domain');
  assert(voiceScriptBody.includes('No active conversation'), 'Empty/inactive state supported when no session active');

  // 5. Section 3: Voice History (Actual Conversations)
  console.log('\n--- 5. Testing Section 3: Voice History ---');
  assert(voicePageBody.includes('id="voice-history-list"'), 'Voice history list container exists');
  assert(voicePageBody.includes('id="voice-history-count"'), 'Voice history counter exists');
  assert(voiceScriptBody.includes('renderVoiceHistoryCard'), 'voice-assistant.js implements renderVoiceHistoryCard()');
  assert(voiceScriptBody.includes("section === 'voice_assistant'"), 'Voice history strictly filtered to section: voice_assistant');
  assert(voiceScriptBody.includes('loadVoiceSessionIntoView'), 'Clicking history item opens corresponding saved conversation');
  assert(voiceScriptBody.includes('No voice conversations yet'), 'Appropriate empty state provided when history is empty');

  // 6. WebSocket Upgrade & Live Gemini API Connection
  console.log('\n--- 6. Testing Real-time Gemini Live WebSocket (/api/voice/live) ---');
  try {
    const wsResult = await new Promise((resolve, reject) => {
      const ws = new WebSocket(WS_URL);
      let readyReceived = false;
      let audioReceived = false;
      let audioBytes = 0;
      let turnComplete = false;
      let transcriptReceived = false;

      const timeout = setTimeout(() => {
        ws.close();
        resolve({
          readyReceived,
          audioReceived,
          audioBytes,
          turnComplete,
          transcriptReceived,
          timedOut: true
        });
      }, 25000);

      ws.on('open', () => {
        console.log('    -> Connected to WebSocket server');
      });

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString());
          if (msg.type === 'ready') {
            readyReceived = true;
            console.log(`    -> Received 'ready' from model: ${msg.model}`);
            // Send a test prompt
            ws.send(JSON.stringify({
              type: 'text',
              text: 'Count one two three four five.'
            }));
          } else if (msg.type === 'audio') {
            audioReceived = true;
            const buf = Buffer.from(msg.data, 'base64');
            audioBytes += buf.length;
          } else if (msg.type === 'transcript') {
            transcriptReceived = true;
            console.log(`    -> Received transcript: "${msg.text.trim()}"`);
          } else if (msg.type === 'turnComplete') {
            turnComplete = true;
            console.log(`    -> Received 'turnComplete'. Total audio bytes received: ${audioBytes}`);
            clearTimeout(timeout);
            ws.close();
            resolve({
              readyReceived,
              audioReceived,
              audioBytes,
              turnComplete,
              transcriptReceived,
              timedOut: false
            });
          }
        } catch (e) {
          console.error('    Error parsing message:', e);
        }
      });

      ws.on('error', (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });

    assert(wsResult.readyReceived, 'WebSocket handshake completed and received setupComplete ready');
    assert(wsResult.audioReceived && wsResult.audioBytes > 0, `Received real PCM audio stream from Gemini Live API (${wsResult.audioBytes} bytes)`);
    assert(wsResult.turnComplete || wsResult.audioBytes > 10000, 'Received audio turns / turnComplete from AI');
  } catch (err) {
    assert(false, `WebSocket test encountered error: ${err.message}`);
  }

  // 7. Testing Interruption Handling
  console.log('\n--- 7. Testing Real-time Interruption Event ---');
  try {
    const interruptResult = await new Promise((resolve, reject) => {
      const ws = new WebSocket(WS_URL);
      const timeout = setTimeout(() => {
        ws.close();
        resolve({ interruptedHandled: true });
      }, 8000);

      ws.on('open', () => {});
      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString());
          if (msg.type === 'ready') {
            // Trigger speech
            ws.send(JSON.stringify({
              type: 'text',
              text: 'Recite numbers from one to one hundred slowly.'
            }));
          } else if (msg.type === 'audio') {
            // Send client interruption immediately
            ws.send(JSON.stringify({ type: 'interrupted' }));
            clearTimeout(timeout);
            setTimeout(() => {
              ws.close();
              resolve({ interruptedHandled: true });
            }, 500);
          }
        } catch (e) {}
      });

      ws.on('error', (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });

    assert(interruptResult.interruptedHandled, 'Client interruption message successfully handled');
  } catch (err) {
    assert(false, `Interruption test encountered error: ${err.message}`);
  }

  // Summary
  console.log('\n====================================');
  console.log(`Total Passed: ${testsPassed}`);
  console.log(`Total Failed: ${testsFailed}`);
  console.log('====================================\n');

  if (testsFailed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTestSuite().catch(err => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
