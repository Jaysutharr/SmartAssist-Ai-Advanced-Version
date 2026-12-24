/**
 * SmartAssist AI — Voice Assistant Engine
 * Real-time bidirectional voice conversation powered by Gemini Live API.
 * 
 * Capabilities:
 * - Web Audio API capture (16kHz 16-bit Linear PCM)
 * - Gapless Web Audio API playback (24kHz 16-bit Linear PCM)
 * - Automatic Voice Activity Detection (VAD) & Natural Interruption
 * - Visual reactive Voice Orb & 12-band Equalizer
 * - Real-time Live Transcript & Fallback Keyboard Input
 * - Multi-section Isolated History Persistence (section: 'voice_assistant')
 */

(function () {
  'use strict';

  // ---------------------------------------------------------------------------
  // 1. Voice Assistant State
  // ---------------------------------------------------------------------------
  const state = {
    isConnected: false,
    isConnecting: false,
    isMuted: false,
    isHandsFree: true,
    isDenoise: true,
    isSpeaking: false,
    isListening: false,
    isThinking: false,
    selectedVoice: 'Aoede', // Aoede (Warm/Analytical), Puck, Charon, Kore, Fenrir
    volume: 0.85,
    sessionStartTime: null,
    sessionTimerInterval: null,
    ws: null,
    micStream: null,
    captureCtx: null,
    playbackCtx: null,
    gainNode: null,
    analyserNode: null,
    audioQueue: [],
    currentSourceNode: null,
    nextPlayTime: 0,
    transcript: [], // { role: 'user' | 'model', text: '', time: '' }
    autoScroll: true,
    focusMode: false,

    // Dynamic Voice Settings & Context State
    speakingPace: 1.0,               // 0.75x to 1.5x
    interruptionSensitivity: 'high', // 'high' (0.025), 'medium' (0.05), 'low' (0.09)
    vadThreshold: 0.025,
    acousticOutput: 'natural',       // 'natural', 'clarity', 'warm'
    acousticFilterNode: null,
    currentTopic: null,
    currentDomain: null
  };

  // ---------------------------------------------------------------------------
  // 2. DOM Elements Cache
  // ---------------------------------------------------------------------------
  let el = {};

  function cacheDom() {
    el = {
      // Views & Containers
      readyCanvas: document.getElementById('ready-canvas'),
      activeCanvas: document.getElementById('active-canvas'),
      transcriptFeed: document.getElementById('transcript-feed'),
      
      // Ready State Controls
      primaryVoiceButton: document.getElementById('primaryVoiceButton'),
      callIcon: document.getElementById('callIcon'),
      callBtnText: document.getElementById('callBtnText'),
      callStatusText: document.getElementById('callStatusText'),
      orbHalo: document.getElementById('orbHalo'),
      noiseSuppressionToggle: document.getElementById('noiseSuppressionToggle'),
      denoiseStatus: document.getElementById('denoiseStatus'),
      denoiseIcon: document.getElementById('denoiseIcon'),
      handsFreeBtn: document.getElementById('handsFreeBtn'),
      handsFreeKnob: document.getElementById('handsFreeKnob'),
      voiceSelectBtn: document.getElementById('voiceSelectBtn'),
      voiceNameLabel: document.getElementById('voiceNameLabel'),
      audioMeterBars: document.querySelectorAll('#audioMeter span'),
      
      // Active State Controls
      stateListen: document.getElementById('state-listen'),
      stateThink: document.getElementById('state-think'),
      stateSpeak: document.getElementById('state-speak'),
      voiceOrb: document.getElementById('voice-orb'),
      voiceOrbSubtitle: document.getElementById('voice-orb-subtitle'),
      micToggleBtn: document.getElementById('mic-toggle-btn'),
      micLabel: document.getElementById('mic-label'),
      interruptBtn: document.getElementById('interrupt-btn'),
      pauseStreamBtn: document.getElementById('pause-stream-btn'),
      endCallBtn: document.getElementById('end-call-btn'),
      volumeSlider: document.getElementById('volume-slider'),
      toggleStageBtn: document.getElementById('toggle-stage-btn'),
      eqBars: document.querySelectorAll('.eq-bar'),
      liveSessionTimer: document.getElementById('live-session-timer'),

      // Voice Output Profile Section
      voiceSettingsBtn: document.getElementById('voice-settings-btn'),
      speakingPaceSlider: document.getElementById('speaking-pace-slider'),
      speakingPaceLabel: document.getElementById('speaking-pace-label'),
      sensitivitySlider: document.getElementById('sensitivity-slider'),
      sensitivityLabel: document.getElementById('sensitivity-label'),
      acousticOutputBtn: document.getElementById('acoustic-output-btn'),
      acousticOutputLabel: document.getElementById('acoustic-output-label'),

      // Live Session Context Section
      liveSessionContextContainer: document.getElementById('live-session-context-container'),
      modelPipelineBadge: document.getElementById('model-pipeline-badge'),

      // Voice History Section
      voiceHistoryList: document.getElementById('voice-history-list'),
      voiceHistoryCount: document.getElementById('voice-history-count'),
      viewAllVoiceHistoryBtn: document.getElementById('view-all-voice-history-btn'),

      // Voice Settings Modal
      voiceSettingsModal: document.getElementById('voice-settings-modal'),
      closeVoiceSettingsBtn: document.getElementById('close-voice-settings-btn'),
      modalPaceSlider: document.getElementById('modal-pace-slider'),
      modalPaceLabel: document.getElementById('modal-pace-label'),
      modalVoicePersonaOptions: document.querySelectorAll('#modal-voice-persona-options button'),
      modalSensitivityOptions: document.querySelectorAll('#modal-sensitivity-options button'),
      modalAcousticOptions: document.querySelectorAll('#modal-acoustic-options button'),
      resetVoiceSettingsBtn: document.getElementById('reset-voice-settings-btn'),
      saveVoiceSettingsBtn: document.getElementById('save-voice-settings-btn'),

      // Transcript Tools
      autoscrollBtn: document.getElementById('autoscroll-btn'),
      exportTranscriptBtn: document.getElementById('export-transcript-btn'),
      clearTranscriptBtn: document.getElementById('clear-transcript-btn'),
      fallbackForm: document.getElementById('fallback-form'),
      fallbackInput: document.getElementById('fallback-input'),
      suggestionPills: document.querySelectorAll('.topic-pill')
    };
  }

  // ---------------------------------------------------------------------------
  // 3. Audio Processing Helpers (PCM 16-bit conversions)
  // ---------------------------------------------------------------------------
  function floatTo16BitPCM(input) {
    const output = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      output[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return output;
  }

  function base64ToArrayBuffer(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  }

  function arrayBufferToBase64(buffer) {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }

  // Downsample to target rate (16kHz)
  function downsampleBuffer(buffer, sampleRate, outSampleRate) {
    if (outSampleRate === sampleRate) return buffer;
    if (outSampleRate > sampleRate) {
      throw new Error('Downsampling rate must be lower than input rate');
    }
    const sampleRateRatio = sampleRate / outSampleRate;
    const newLength = Math.round(buffer.length / sampleRateRatio);
    const result = new Float32Array(newLength);
    let offsetResult = 0;
    let offsetBuffer = 0;
    while (offsetResult < result.length) {
      const nextOffsetBuffer = Math.round((offsetResult + 1) * sampleRateRatio);
      let accum = 0;
      let count = 0;
      for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i++) {
        accum += buffer[i];
        count++;
      }
      result[offsetResult] = count > 0 ? accum / count : 0;
      offsetResult++;
      offsetBuffer = nextOffsetBuffer;
    }
    return result;
  }

  // ---------------------------------------------------------------------------
  // 4. WebSocket Client Connection to /api/voice/live
  // ---------------------------------------------------------------------------
  function connectLiveWebSocket() {
    return new Promise((resolve, reject) => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/api/voice/live?voice=${encodeURIComponent(state.selectedVoice)}`;

      state.isConnecting = true;
      updateStatusUI('Connecting to Gemini Live…');

      try {
        const ws = new WebSocket(wsUrl);
        state.ws = ws;

        ws.onopen = () => {
          state.isConnecting = false;
          state.isConnected = true;
          updateStatusUI('Connected. Setting up duplex session…');
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data);
            handleServerMessage(msg);
          } catch (e) {
            console.error('[VoiceAssistant] WS parse error:', e);
          }
        };

        ws.onerror = (err) => {
          console.error('[VoiceAssistant] WS error:', err);
          updateStatusUI('Connection error');
          reject(err);
        };

        ws.onclose = (e) => {
          console.log('[VoiceAssistant] WS closed:', e.reason);
          handleSessionEnded();
        };

        // Resolves once connected or on ready message
        const timeout = setTimeout(() => {
          if (state.isConnected) resolve();
          else reject(new Error('Connection timed out'));
        }, 8000);

        const checkReady = (msg) => {
          if (msg.type === 'ready' || msg.type === 'connected') {
            clearTimeout(timeout);
            resolve();
          }
        };
        const origHandler = ws.onmessage;
        ws.onmessage = (e) => {
          try {
            const m = JSON.parse(e.data);
            checkReady(m);
          } catch (_) {}
          if (origHandler) origHandler(e);
        };

      } catch (e) {
        state.isConnecting = false;
        reject(e);
      }
    });
  }

  function handleServerMessage(msg) {
    switch (msg.type) {
      case 'ready':
        setAssistantState('listening');
        updateStatusUI('Ready to listen. Speak now!');
        updateLiveSessionContextUI();
        break;

      case 'audio':
        if (msg.data) {
          queueAudioChunk(msg.data);
          setAssistantState('speaking');
        }
        break;

      case 'transcript':
        if (msg.text) {
          appendTranscriptMessage('model', msg.text);
        }
        break;

      case 'interrupted':
        handleInterruption();
        break;

      case 'turnComplete':
        // Model is done sending chunks for this turn
        if (state.audioQueue.length === 0 && (!state.currentSourceNode)) {
          setAssistantState('listening');
        }
        break;

      case 'error':
        console.error('[VoiceAssistant] Server error:', msg.error);
        showToast(msg.error, 'error');
        updateStatusUI('Error: ' + msg.error);
        break;

      case 'disconnected':
        handleSessionEnded();
        break;
    }
  }

  // ---------------------------------------------------------------------------
  // 5. Microphone Input Capture & Streaming (16kHz PCM)
  // ---------------------------------------------------------------------------
  async function startAudioCapture() {
    try {
      const audioConstraints = {
        channelCount: 1,
        sampleRate: 16000,
        echoCancellation: true,
        noiseSuppression: state.isDenoise,
        autoGainControl: true
      };

      const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
      state.micStream = stream;

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      state.captureCtx = ctx;

      const source = ctx.createMediaStreamSource(stream);
      // ScriptProcessorNode for wide browser compatibility
      const processor = ctx.createScriptProcessor(2048, 1, 1);

      processor.onaudioprocess = (e) => {
        if (!state.isConnected || state.isMuted) return;

        const inputData = e.inputBuffer.getChannelData(0);

        // Calculate input volume level (RMS)
        let sum = 0;
        for (let i = 0; i < inputData.length; i++) {
          sum += inputData[i] * inputData[i];
        }
        const rms = Math.sqrt(sum / inputData.length);
        updateMicVisualizer(rms);

        // VAD Natural Interruption: if user speaks louder than threshold while AI is speaking
        if (rms > state.vadThreshold && state.isSpeaking) {
          console.log(`[VoiceAssistant] User speech detected (rms=${rms.toFixed(3)} > ${state.vadThreshold}) -> Interruption triggered`);
          handleInterruption();
          if (state.ws && state.ws.readyState === WebSocket.OPEN) {
            state.ws.send(JSON.stringify({ type: 'interrupt' }));
          }
        }

        // Downsample to 16kHz if browser audio context is running at 44.1kHz or 48kHz
        const downsampled = downsampleBuffer(inputData, ctx.sampleRate, 16000);
        const pcm16 = floatTo16BitPCM(downsampled);
        const base64Pcm = arrayBufferToBase64(pcm16.buffer);

        if (state.ws && state.ws.readyState === WebSocket.OPEN) {
          state.ws.send(JSON.stringify({
            type: 'audio',
            data: base64Pcm,
            mimeType: 'audio/pcm;rate=16000'
          }));
        }
      };

      source.connect(processor);
      processor.connect(ctx.destination);

    } catch (err) {
      console.error('[VoiceAssistant] Microphone access error:', err);
      showToast('Could not access microphone: ' + (err.message || 'Permission denied'), 'error');
      throw err;
    }
  }

  function stopAudioCapture() {
    if (state.micStream) {
      state.micStream.getTracks().forEach(t => t.stop());
      state.micStream = null;
    }
    if (state.captureCtx && state.captureCtx.state !== 'closed') {
      state.captureCtx.close();
      state.captureCtx = null;
    }
  }

  // ---------------------------------------------------------------------------
  // 6. Seamless Gapless Audio Playback Engine (24kHz PCM)
  // ---------------------------------------------------------------------------
  function applyAcousticFilter(filterNode, mode) {
    if (!filterNode) return;
    if (mode === 'clarity') {
      // Enhanced Clarity: Peaking filter around 3.2kHz with +4.5dB gain to enhance vocal presence
      filterNode.type = 'peaking';
      filterNode.frequency.value = 3200;
      filterNode.Q.value = 1.0;
      filterNode.gain.value = 4.5;
    } else if (mode === 'warm') {
      // Warm Vocal: Low-shelf filter at 240Hz with +3.5dB gain for rich radio broadcast warmth
      filterNode.type = 'lowshelf';
      filterNode.frequency.value = 240;
      filterNode.gain.value = 3.5;
    } else {
      // Binaural Natural: Transparent linear response
      filterNode.type = 'allpass';
      filterNode.gain.value = 0;
    }
  }

  function initPlaybackAudioContext() {
    if (!state.playbackCtx || state.playbackCtx.state === 'closed') {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx({ sampleRate: 24000 });
      state.playbackCtx = ctx;

      const gain = ctx.createGain();
      gain.gain.value = state.volume;
      gain.connect(ctx.destination);
      state.gainNode = gain;

      // Acoustic Profile Filter (BiquadFilterNode)
      const filter = ctx.createBiquadFilter();
      applyAcousticFilter(filter, state.acousticOutput);
      filter.connect(gain);
      state.acousticFilterNode = filter;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      gain.connect(analyser);
      state.analyserNode = analyser;

      state.nextPlayTime = ctx.currentTime;
      startEqLoop();
    }
    if (state.playbackCtx.state === 'suspended') {
      state.playbackCtx.resume();
    }
  }

  function queueAudioChunk(base64Pcm) {
    initPlaybackAudioContext();
    const ctx = state.playbackCtx;

    try {
      const rawBuffer = base64ToArrayBuffer(base64Pcm);
      const int16Array = new Int16Array(rawBuffer);
      const float32Array = new Float32Array(int16Array.length);

      for (let i = 0; i < int16Array.length; i++) {
        float32Array[i] = int16Array[i] / 32768.0;
      }

      const audioBuffer = ctx.createBuffer(1, float32Array.length, 24000);
      audioBuffer.getChannelData(0).set(float32Array);

      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;
      const pace = state.speakingPace || 1.0;
      source.playbackRate.value = pace;

      if (state.acousticFilterNode) {
        source.connect(state.acousticFilterNode);
      } else {
        source.connect(state.gainNode);
      }

      const startTime = Math.max(ctx.currentTime, state.nextPlayTime);
      source.start(startTime);
      state.nextPlayTime = startTime + (audioBuffer.duration / pace);
      state.currentSourceNode = source;

      source.onended = () => {
        if (ctx.currentTime >= state.nextPlayTime - 0.05) {
          setAssistantState('listening');
        }
      };

    } catch (e) {
      console.error('[VoiceAssistant] Audio playback decode error:', e);
    }
  }

  function handleInterruption() {
    // 1. Instantly stop currently playing audio
    if (state.currentSourceNode) {
      try {
        state.currentSourceNode.stop();
      } catch (_) {}
      state.currentSourceNode = null;
    }
    state.audioQueue = [];
    if (state.playbackCtx) {
      state.nextPlayTime = state.playbackCtx.currentTime;
    }

    // 2. Animate orb interrupt ripple
    if (el.voiceOrb) {
      el.voiceOrb.classList.add('scale-90');
      setTimeout(() => el.voiceOrb?.classList.remove('scale-90'), 250);
    }

    // 3. Update state to Listening
    setAssistantState('listening');
    updateStatusUI('Interrupted. Listening to you…');
  }

  // ---------------------------------------------------------------------------
  // 7. Visual Effects, EQ Visualizer & Orb Animations
  // ---------------------------------------------------------------------------
  function updateMicVisualizer(rms) {
    const bars = el.audioMeterBars;
    if (!bars || !bars.length) return;

    const scaled = Math.min(10, Math.floor(rms * 90));
    bars.forEach((bar, idx) => {
      const h = Math.max(4, Math.min(22, (scaled * (idx + 1)) % 22));
      bar.style.height = `${h}px`;
    });
  }

  let eqAnimationId = null;
  function startEqLoop() {
    if (eqAnimationId) return;

    function renderEq() {
      if (state.isSpeaking && state.analyserNode && el.eqBars && el.eqBars.length) {
        const dataArray = new Uint8Array(state.analyserNode.frequencyBinCount);
        state.analyserNode.getByteFrequencyData(dataArray);

        el.eqBars.forEach((bar, i) => {
          const val = dataArray[i % dataArray.length] || 0;
          const h = Math.max(4, Math.floor((val / 255) * 32));
          bar.style.height = `${h}px`;
        });
      } else if (el.eqBars && el.eqBars.length) {
        el.eqBars.forEach(bar => {
          bar.style.height = '4px';
        });
      }
      eqAnimationId = requestAnimationFrame(renderEq);
    }
    eqAnimationId = requestAnimationFrame(renderEq);
  }

  function setAssistantState(newState) {
    state.isListening = newState === 'listening';
    state.isThinking = newState === 'thinking';
    state.isSpeaking = newState === 'speaking';

    const pListen = el.stateListen;
    const pThink = el.stateThink;
    const pSpeak = el.stateSpeak;

    const resetPill = (p) => {
      if (!p) return;
      p.className = 'state-pill px-3 py-1 rounded-full text-on-surface-variant font-label-sm text-label-sm flex items-center gap-1.5 transition-all';
    };
    const activePill = (p, colorClass = 'bg-primary-container text-on-primary-container') => {
      if (!p) return;
      p.className = `state-pill active px-3.5 py-1 rounded-full ${colorClass} font-label-md text-label-md flex items-center gap-1.5 shadow-sm transition-all font-semibold`;
    };

    resetPill(pListen);
    resetPill(pThink);
    resetPill(pSpeak);

    if (state.isListening) {
      activePill(pListen, 'bg-surface-container-lowest text-primary font-semibold');
      if (el.voiceOrbSubtitle) el.voiceOrbSubtitle.textContent = 'Listening to your voice…';
    } else if (state.isThinking) {
      activePill(pThink, 'bg-surface-container-lowest text-tertiary font-semibold');
      if (el.voiceOrbSubtitle) el.voiceOrbSubtitle.textContent = 'Formulating spoken response…';
    } else if (state.isSpeaking) {
      activePill(pSpeak, 'bg-primary-container text-white font-semibold');
      if (el.voiceOrbSubtitle) el.voiceOrbSubtitle.textContent = 'SmartAssist is speaking…';
    }
  }

  function updateStatusUI(text) {
    if (el.callStatusText) el.callStatusText.textContent = text;
  }

  // ---------------------------------------------------------------------------
  // 8. Session Lifecycle (Start, Stop, Fallback Text, Timers)
  // ---------------------------------------------------------------------------
  async function startConversation() {
    if (state.isConnected || state.isConnecting) return;

    try {
      updateStatusUI('Requesting microphone permissions…');
      await startAudioCapture();

      updateStatusUI('Connecting duplex stream…');
      await connectLiveWebSocket();

      // Switch to Active Conversation layout
      if (el.readyCanvas) el.readyCanvas.classList.add('hidden');
      if (el.activeCanvas) el.activeCanvas.classList.remove('hidden');

      // Update CTA buttons
      if (el.primaryVoiceButton) {
        el.primaryVoiceButton.classList.remove('bg-primary-container', 'hover:bg-primary');
        el.primaryVoiceButton.classList.add('bg-error', 'text-on-error', 'hover:bg-error');
      }
      if (el.callBtnText) el.callBtnText.textContent = 'End Conversation';
      if (el.callIcon) el.callIcon.textContent = 'call_end';

      // Start duration counter
      state.sessionStartTime = Date.now();
      clearInterval(state.sessionTimerInterval);
      state.sessionTimerInterval = setInterval(updateSessionTimer, 1000);

      updateLiveSessionContextUI();
      showToast('Live Voice Session connected with Gemini!', 'success');

    } catch (err) {
      console.error('[VoiceAssistant] Start error:', err);
      showToast('Could not start voice session: ' + (err.message || 'Unknown error'), 'error');
      handleSessionEnded();
    }
  }

  function endConversation() {
    if (state.ws) {
      try {
        state.ws.send(JSON.stringify({ type: 'end' }));
        state.ws.close();
      } catch (_) {}
      state.ws = null;
    }
    handleSessionEnded();
  }

  function handleSessionEnded() {
    state.isConnected = false;
    state.isConnecting = false;
    state.isSpeaking = false;
    state.isListening = false;
    state.isThinking = false;

    stopAudioCapture();

    if (state.currentSourceNode) {
      try { state.currentSourceNode.stop(); } catch (_) {}
      state.currentSourceNode = null;
    }

    clearInterval(state.sessionTimerInterval);

    // Save voice session to Recent Chats
    saveVoiceSession();
    renderVoiceHistoryCard();
    updateLiveSessionContextUI();

    // Revert UI to Ready Canvas
    if (el.readyCanvas) el.readyCanvas.classList.remove('hidden');
    if (el.activeCanvas) el.activeCanvas.classList.add('hidden');

    if (el.primaryVoiceButton) {
      el.primaryVoiceButton.classList.remove('bg-error', 'text-on-error', 'hover:bg-error');
      el.primaryVoiceButton.classList.add('bg-primary-container', 'hover:bg-primary');
    }
    if (el.callBtnText) el.callBtnText.textContent = 'Start Conversation';
    if (el.callIcon) el.callIcon.textContent = 'mic';
    updateStatusUI('Ready to listen');

    if (el.liveSessionTimer) el.liveSessionTimer.textContent = '00:00';
  }

  function updateSessionTimer() {
    if (!state.sessionStartTime || !el.liveSessionTimer) return;
    const elapsedSec = Math.floor((Date.now() - state.sessionStartTime) / 1000);
    const m = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
    const s = String(elapsedSec % 60).padStart(2, '0');
    el.liveSessionTimer.textContent = `${m}:${s}`;
  }

  // ---------------------------------------------------------------------------
  // 9. Live Transcript & Text Fallback Engine
  // ---------------------------------------------------------------------------
  function appendTranscriptMessage(role, text) {
    if (!text || !text.trim()) return;

    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const isUser = role === 'user';

    state.transcript.push({ role, text: text.trim(), time: timeStr });

    if (!el.transcriptFeed) return;

    const turnDiv = document.createElement('div');
    turnDiv.className = 'flex flex-col gap-1.5 pl-6 relative animate-fadeIn';

    if (isUser) {
      turnDiv.innerHTML = `
        <div class="absolute left-0 top-1 w-2.5 h-2.5 rounded-full bg-secondary-container ring-4 ring-surface-container-lowest"></div>
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2">
            <span class="font-label-md text-label-md text-on-surface font-semibold">You</span>
            <span class="px-1.5 py-0.5 rounded bg-tertiary-fixed text-on-tertiary-fixed font-label-sm text-label-sm">Spoken</span>
          </div>
          <span class="font-code-sm text-code-sm text-on-surface-variant">${timeStr}</span>
        </div>
        <div class="p-space-sm rounded-xl bg-surface-container-low text-on-surface font-body-md text-body-md shadow-sm">
          ${escapeHtml(text)}
        </div>
      `;
    } else {
      turnDiv.innerHTML = `
        <div class="absolute left-0 top-1 w-2.5 h-2.5 rounded-full bg-primary-container ring-4 ring-surface-container-lowest"></div>
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2">
            <span class="font-label-md text-label-md text-primary font-semibold">SmartAssist AI</span>
            <span class="px-1.5 py-0.5 rounded bg-primary-fixed text-on-primary-fixed font-label-sm text-label-sm">Synthesized</span>
          </div>
          <span class="font-code-sm text-code-sm text-on-surface-variant">${timeStr}</span>
        </div>
        <div class="p-space-md rounded-xl bg-surface-container-lowest text-on-surface font-body-md text-body-md shadow-sm flex flex-col gap-2">
          <p class="leading-relaxed">${escapeHtml(text)}</p>
          <div class="flex items-center justify-between pt-1">
            <button class="text-on-surface-variant hover:text-primary font-code-sm text-code-sm flex items-center gap-1 transition-colors copy-turn-btn" type="button" data-text="${escapeHtml(text)}">
              <span class="material-symbols-outlined text-[14px]">content_copy</span>
              <span>Copy text</span>
            </button>
            <span class="text-on-surface-variant font-code-sm text-code-sm">Gemini Live Duplex</span>
          </div>
        </div>
      `;
    }

    el.transcriptFeed.appendChild(turnDiv);

    // Wire copy button
    turnDiv.querySelectorAll('.copy-turn-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        navigator.clipboard.writeText(btn.dataset.text || '');
        showToast('Transcript copied to clipboard!', 'success');
      });
    });

    if (state.autoScroll) {
      el.transcriptFeed.scrollTop = el.transcriptFeed.scrollHeight;
    }
    updateLiveSessionContextUI();
  }

  function sendFallbackText(text) {
    const trimmed = (text || '').trim();
    if (!trimmed) return;

    if (!state.isConnected) {
      startConversation().then(() => {
        dispatchTextToGemini(trimmed);
      });
    } else {
      dispatchTextToGemini(trimmed);
    }
  }

  function dispatchTextToGemini(text) {
    appendTranscriptMessage('user', text);
    setAssistantState('thinking');

    if (state.ws && state.ws.readyState === WebSocket.OPEN) {
      state.ws.send(JSON.stringify({
        type: 'text',
        text: text
      }));
    }
    if (el.fallbackInput) el.fallbackInput.value = '';
  }

  // ---------------------------------------------------------------------------
  // 10. Persistence & Multi-section Isolated Recent Chats Integration
  // ---------------------------------------------------------------------------
  function saveVoiceSession() {
    if (state.transcript.length === 0) return;

    const allConvs = window.getStoredConversations ? window.getStoredConversations() : [];
    const firstUserMsg = state.transcript.find(t => t.role === 'user');
    const firstAssistantMsg = state.transcript.find(t => t.role === 'model');

    const titleSource = firstUserMsg ? firstUserMsg.text : (firstAssistantMsg ? firstAssistantMsg.text : 'Voice Conversation');
    const cleanTitle = titleSource.length > 32 ? titleSource.substring(0, 32) + '…' : titleSource;

    const durationSec = state.sessionStartTime ? Math.floor((Date.now() - state.sessionStartTime) / 1000) : 0;
    const newSessionId = `voice_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

    const voiceSession = {
      id: newSessionId,
      section: 'voice_assistant',
      title: cleanTitle || 'Voice Conversation',
      timestamp: Date.now(),
      messages: state.transcript.map(t => ({
        role: t.role,
        text: t.text,
        time: t.time
      })),
      voiceParams: {
        voice: state.selectedVoice,
        duration: durationSec
      }
    };

    allConvs.unshift(voiceSession);

    if (window.saveStoredConversations) {
      window.saveStoredConversations(allConvs);
    }
    if (window.setActiveChatId) {
      window.setActiveChatId(newSessionId, 'voice_assistant');
    }
    if (window.renderRecentChats) {
      window.renderRecentChats();
    }
    renderVoiceHistoryCard();
    updateLiveSessionContextUI();
  }

  function loadVoiceSessionIntoView(sessionOrId) {
    let session = sessionOrId;
    if (typeof sessionOrId === 'string') {
      const allConvs = window.getStoredConversations ? window.getStoredConversations() : [];
      session = allConvs.find(c => c.id === sessionOrId);
    }
    if (!session || !Array.isArray(session.messages)) return;

    // Set as active
    if (window.setActiveChatId) {
      window.setActiveChatId(session.id, 'voice_assistant');
    }

    // Switch to active dual view to display previous transcript
    if (el.readyCanvas) el.readyCanvas.classList.add('hidden');
    if (el.activeCanvas) el.activeCanvas.classList.remove('hidden');

    // Populate transcript
    if (el.transcriptFeed) {
      el.transcriptFeed.innerHTML = '';
      state.transcript = [];
      session.messages.forEach(m => {
        appendTranscriptMessage(m.role, m.text);
      });
    }

    if (session.voiceParams?.voice) {
      state.selectedVoice = session.voiceParams.voice;
      if (el.voiceNameLabel) el.voiceNameLabel.textContent = `${state.selectedVoice} • Natural Spoken`;
    }

    if (window.renderRecentChats) {
      window.renderRecentChats();
    }
    renderVoiceHistoryCard();
    updateLiveSessionContextUI();
  }

  function resetVoiceSession() {
    endConversation();
    state.transcript = [];
    if (el.transcriptFeed) el.transcriptFeed.innerHTML = '';
    if (el.readyCanvas) el.readyCanvas.classList.remove('hidden');
    if (el.activeCanvas) el.activeCanvas.classList.add('hidden');
    renderVoiceHistoryCard();
    updateLiveSessionContextUI();
  }

  window.loadVoiceSessionIntoView = loadVoiceSessionIntoView;
  window.resetVoiceSession = resetVoiceSession;

  // ---------------------------------------------------------------------------
  // 10b. Dynamic Voice Profile, Live Context & History Engines
  // ---------------------------------------------------------------------------
  function loadVoicePreferences() {
    try {
      const raw = localStorage.getItem('smartassist_voice_profile');
      if (raw) {
        const pref = JSON.parse(raw);
        if (typeof pref.speakingPace === 'number') state.speakingPace = pref.speakingPace;
        if (pref.interruptionSensitivity) setInterruptionSensitivity(pref.interruptionSensitivity, false);
        if (pref.acousticOutput) setAcousticOutput(pref.acousticOutput, false);
        if (pref.selectedVoice) setVoice(pref.selectedVoice, false);
      }
    } catch (_) {}
  }

  function saveVoicePreferences() {
    try {
      localStorage.setItem('smartassist_voice_profile', JSON.stringify({
        speakingPace: state.speakingPace,
        interruptionSensitivity: state.interruptionSensitivity,
        acousticOutput: state.acousticOutput,
        selectedVoice: state.selectedVoice
      }));
    } catch (_) {}
  }

  function setSpeakingPace(pace, shouldSave = true) {
    const numericPace = parseFloat(pace);
    if (!isNaN(numericPace)) {
      state.speakingPace = Math.max(0.75, Math.min(1.5, Math.round(numericPace * 20) / 20));
      if (state.currentSourceNode && state.currentSourceNode.playbackRate) {
        state.currentSourceNode.playbackRate.value = state.speakingPace;
      }
      if (shouldSave) saveVoicePreferences();
      updateVoiceProfileUI();
    }
  }

  function setInterruptionSensitivity(level, shouldSave = true) {
    // 1: Low / Deliberate (0.09) - higher threshold prevents accidental background interruption
    // 2: Medium / Balanced (0.05) - standard vocal conversational threshold
    // 3: High / Instant VAD (0.025) - sensitive immediate interruption
    if (level === 1 || level === 'low') {
      state.interruptionSensitivity = 'low';
      state.vadThreshold = 0.09;
    } else if (level === 2 || level === 'medium') {
      state.interruptionSensitivity = 'medium';
      state.vadThreshold = 0.05;
    } else {
      state.interruptionSensitivity = 'high';
      state.vadThreshold = 0.025;
    }
    if (shouldSave) saveVoicePreferences();
    updateVoiceProfileUI();
  }

  function setAcousticOutput(mode, shouldSave = true) {
    state.acousticOutput = mode || 'natural';
    if (state.acousticFilterNode) {
      applyAcousticFilter(state.acousticFilterNode, state.acousticOutput);
    }
    if (shouldSave) saveVoicePreferences();
    updateVoiceProfileUI();
  }

  function setVoice(voiceName, shouldSave = true) {
    if (!voiceName) return;
    state.selectedVoice = voiceName;
    if (el.voiceNameLabel) {
      el.voiceNameLabel.textContent = `${voiceName} • Natural Spoken`;
    }
    const voiceTag = document.querySelector('#active-canvas .font-code-sm');
    if (voiceTag) {
      voiceTag.textContent = `Voice: ${voiceName} (Natural/Technical)`;
    }
    if (shouldSave) saveVoicePreferences();
    updateVoiceProfileUI();
  }

  function updateVoiceProfileUI() {
    // 1. Pace
    const paceVal = (state.speakingPace || 1.0).toFixed(2);
    let paceLabel = `${paceVal}x (Natural)`;
    if (state.speakingPace < 0.9) paceLabel = `${paceVal}x (Relaxed)`;
    else if (state.speakingPace > 1.1) paceLabel = `${paceVal}x (Brisk)`;

    if (el.speakingPaceLabel) el.speakingPaceLabel.textContent = paceLabel;
    if (el.speakingPaceSlider) el.speakingPaceSlider.value = state.speakingPace;
    if (el.modalPaceLabel) el.modalPaceLabel.textContent = paceLabel;
    if (el.modalPaceSlider) el.modalPaceSlider.value = state.speakingPace;

    // 2. Sensitivity
    let sensNum = 3;
    let sensLabel = 'High (Instant VAD)';
    if (state.interruptionSensitivity === 'low') {
      sensNum = 1;
      sensLabel = 'Low (Deliberate)';
    } else if (state.interruptionSensitivity === 'medium') {
      sensNum = 2;
      sensLabel = 'Medium (Balanced)';
    }

    if (el.sensitivityLabel) el.sensitivityLabel.textContent = sensLabel;
    if (el.sensitivitySlider) el.sensitivitySlider.value = sensNum;
    if (el.modalSensitivityOptions) {
      el.modalSensitivityOptions.forEach(btn => {
        const active = parseInt(btn.dataset.level) === sensNum;
        btn.classList.toggle('border-primary', active);
        btn.classList.toggle('bg-primary-container/10', active);
        btn.classList.toggle('border-surface-container-high', !active);
      });
    }

    // 3. Acoustic Output
    let acousticLabel = 'Binaural Natural';
    if (state.acousticOutput === 'clarity') acousticLabel = 'Studio Clarity';
    else if (state.acousticOutput === 'warm') acousticLabel = 'Warm Vocal';

    if (el.acousticOutputLabel) el.acousticOutputLabel.textContent = acousticLabel;
    if (el.modalAcousticOptions) {
      el.modalAcousticOptions.forEach(btn => {
        const active = btn.dataset.mode === state.acousticOutput;
        btn.classList.toggle('border-primary', active);
        btn.classList.toggle('bg-primary-container/10', active);
        btn.classList.toggle('border-surface-container-high', !active);
      });
    }

    // 4. Voice Persona in modal
    if (el.modalVoicePersonaOptions) {
      el.modalVoicePersonaOptions.forEach(btn => {
        const active = btn.dataset.voice === state.selectedVoice;
        btn.classList.toggle('border-primary', active);
        btn.classList.toggle('bg-primary-container/10', active);
        btn.classList.toggle('border-surface-container-high', !active);
      });
    }
  }

  // ---------------------------------------------------------------------------
  // 10c. Live Session Context Detection
  // ---------------------------------------------------------------------------
  function analyzeConversationContext(transcript) {
    if (!transcript || transcript.length === 0) {
      return { topic: 'No active conversation', domain: 'Context detection standby', domainIcon: 'psychology_alt', status: 'inactive' };
    }

    const allUserTexts = transcript.filter(t => t.role === 'user').map(t => t.text);
    const lastUserTurn = allUserTexts.length > 0 ? allUserTexts[allUserTexts.length - 1] : '';
    const firstUserTurn = allUserTexts.length > 0 ? allUserTexts[0] : '';
    const fullText = transcript.map(t => t.text).join(' ').toLowerCase();

    let domain = 'General Inquiry & Learning';
    let domainIcon = 'psychology_alt';

    const domainMatchers = [
      {
        name: 'Algorithms & Data Structures',
        icon: 'account_tree',
        keywords: ['binary tree', 'bst', 'graph', 'dfs', 'bfs', 'algorithm', 'sorting', 'quicksort', 'mergesort', 'hash', 'array', 'linked list', 'stack', 'queue', 'heap', 'dynamic programming', 'complexity', 'o(n)', 'big o']
      },
      {
        name: 'Computer Systems & OS',
        icon: 'terminal',
        keywords: ['operating system', 'os', 'kernel', 'thread', 'process', 'concurrency', 'deadlock', 'mutex', 'semaphore', 'virtual memory', 'cpu', 'cache', 'paging', 'scheduling', 'linux', 'posix']
      },
      {
        name: 'Programming & Software Eng',
        icon: 'code',
        keywords: ['code', 'python', 'javascript', 'typescript', 'java', 'c++', 'rust', 'function', 'class', 'object', 'async', 'await', 'promise', 'api', 'git', 'refactor', 'debugging', 'syntax', 'backend']
      },
      {
        name: 'Databases & Storage',
        icon: 'database',
        keywords: ['database', 'sql', 'query', 'normalization', 'schema', 'postgres', 'mysql', 'nosql', 'mongodb', 'acid', 'transaction', 'indexing', 'primary key', 'foreign key']
      },
      {
        name: 'Machine Learning & AI',
        icon: 'smart_toy',
        keywords: ['machine learning', 'deep learning', 'neural', 'weights', 'loss', 'gradient', 'model', 'transformer', 'llm', 'token', 'gemini', 'gpt', 'classifier', 'training']
      },
      {
        name: 'University & Exam Prep',
        icon: 'school',
        keywords: ['exam', 'semester', 'syllabus', 'quiz', 'grade', 'b.tech', 'college', 'professor', 'assignment', 'homework', 'cheatsheet', 'mcq']
      }
    ];

    for (const dm of domainMatchers) {
      if (dm.keywords.some(k => fullText.includes(k))) {
        domain = dm.name;
        domainIcon = dm.icon;
        break;
      }
    }

    let topic = 'Interactive Voice Session';
    const activeText = lastUserTurn || firstUserTurn;
    if (activeText) {
      let cleaned = activeText
        .replace(/^(can you explain|please explain|tell me about|what is|how does|what are|explain|help me with|describe)\s+/i, '')
        .replace(/[?!.]+$/, '')
        .trim();
      if (cleaned.length > 0) {
        topic = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
        if (topic.length > 34) {
          topic = topic.substring(0, 34) + '…';
        }
      }
    }

    return {
      topic,
      domain,
      domainIcon,
      status: state.isConnected ? 'active' : 'linked'
    };
  }

  function updateLiveSessionContextUI() {
    if (!el.liveSessionContextContainer) return;

    if (!state.isConnected && state.transcript.length === 0) {
      el.liveSessionContextContainer.innerHTML = `
        <div class="flex items-center gap-2 p-2.5 rounded-lg bg-surface-container-low font-body-sm text-body-sm text-on-surface-variant">
          <span class="material-symbols-outlined text-[18px] opacity-60">radio_button_unchecked</span>
          <span class="truncate">No active conversation</span>
          <span class="ml-auto px-2 py-0.5 rounded text-xs bg-surface-container text-on-surface-variant font-medium">Inactive</span>
        </div>
      `;
      if (el.modelPipelineBadge) {
        el.modelPipelineBadge.className = 'font-code-sm text-code-sm text-on-surface-variant font-medium';
        el.modelPipelineBadge.textContent = 'gemini-2.5-flash • Standby';
      }
      return;
    }

    const ctx = analyzeConversationContext(state.transcript);
    state.currentTopic = ctx.topic;
    state.currentDomain = ctx.domain;

    const isActive = state.isConnected;
    const statusPill = isActive
      ? `<span class="ml-auto text-primary font-label-sm text-label-sm font-semibold flex items-center gap-1.5"><span class="w-2 h-2 rounded-full bg-primary animate-pulse"></span>Active</span>`
      : `<span class="ml-auto text-on-surface-variant font-label-sm text-label-sm">Saved</span>`;

    el.liveSessionContextContainer.innerHTML = `
      <div class="flex items-center gap-2 p-2 rounded-lg bg-surface-container-low font-body-sm text-body-sm">
        <span class="material-symbols-outlined text-[18px] text-primary">terminal</span>
        <span class="truncate font-code-sm text-code-sm text-on-surface font-medium">${escapeHtml(ctx.topic)}</span>
        ${statusPill}
      </div>
      <div class="flex items-center gap-2 p-2 rounded-lg bg-surface-container-low font-body-sm text-body-sm">
        <span class="material-symbols-outlined text-[18px] text-secondary">${escapeHtml(ctx.domainIcon)}</span>
        <span class="truncate text-on-surface">${escapeHtml(ctx.domain)}</span>
        <span class="ml-auto text-on-surface-variant font-label-sm text-label-sm">Linked</span>
      </div>
    `;

    if (el.modelPipelineBadge) {
      if (isActive) {
        el.modelPipelineBadge.className = 'font-code-sm text-code-sm text-primary font-medium flex items-center gap-1';
        el.modelPipelineBadge.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-primary animate-pulse"></span>gemini-2.5-flash (24kHz Live)`;
      } else {
        el.modelPipelineBadge.className = 'font-code-sm text-code-sm text-on-surface-variant font-medium';
        el.modelPipelineBadge.textContent = 'gemini-2.5-flash • Standby';
      }
    }
  }

  // ---------------------------------------------------------------------------
  // 10d. Voice History Card Renderer
  // ---------------------------------------------------------------------------
  function formatRelativeDate(timestamp) {
    if (!timestamp) return 'Recent';
    const d = new Date(timestamp);
    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);
    const isYesterday = d.toDateString() === yesterday.toDateString();

    const timeStr = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (isToday) return `Today, ${timeStr}`;
    if (isYesterday) return `Yesterday, ${timeStr}`;
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }

  function formatDuration(sec) {
    if (!sec || sec <= 0) return 'Turn';
    if (sec < 60) return `${sec}s turn`;
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}m ${s}s`;
  }

  function renderVoiceHistoryCard() {
    if (!el.voiceHistoryList) return;

    const allConvs = window.getStoredConversations ? window.getStoredConversations() : [];
    // Strict multi-section separation: only voice_assistant
    const voiceConvs = allConvs.filter(c => c.section === 'voice_assistant');

    if (el.voiceHistoryCount) {
      el.voiceHistoryCount.textContent = voiceConvs.length;
    }

    if (voiceConvs.length === 0) {
      el.voiceHistoryList.innerHTML = `
        <div class="py-5 px-3 rounded-lg bg-surface-container-low/50 flex flex-col items-center justify-center text-center text-on-surface-variant">
          <span class="material-symbols-outlined text-[26px] opacity-40 mb-1 text-primary">record_voice_over</span>
          <span class="font-body-sm text-body-sm font-medium text-on-surface">No voice conversations yet</span>
          <span class="text-xs text-on-surface-variant mt-0.5">Spoken dialogues will be saved here automatically.</span>
        </div>
      `;
      return;
    }

    const recentItems = voiceConvs.slice(0, 4);
    el.voiceHistoryList.innerHTML = recentItems.map(c => `
      <div class="voice-history-item group flex items-start gap-2.5 p-1.5 -mx-1.5 rounded-lg hover:bg-surface-container-low cursor-pointer transition-colors" data-id="${escapeHtml(c.id)}">
        <div class="w-7 h-7 rounded-full bg-secondary-container flex items-center justify-center shrink-0 mt-0.5 group-hover:bg-primary-container transition-colors">
          <span class="material-symbols-outlined text-[16px] text-primary group-hover:text-on-primary-container transition-colors">mic</span>
        </div>
        <div class="min-w-0 flex-1">
          <div class="font-label-md text-label-md text-on-surface truncate group-hover:text-primary transition-colors">${escapeHtml(c.title || 'Voice Conversation')}</div>
          <div class="font-body-sm text-body-sm text-on-surface-variant flex items-center gap-1.5 text-xs">
            <span>${formatRelativeDate(c.timestamp)}</span>
            ${c.voiceParams?.duration ? `<span class="opacity-50">•</span><span>${formatDuration(c.voiceParams.duration)}</span>` : ''}
          </div>
        </div>
        <span class="material-symbols-outlined text-[16px] text-on-surface-variant opacity-0 group-hover:opacity-100 transition-opacity self-center">chevron_right</span>
      </div>
    `).join('');

    // Attach click handlers to open each saved voice conversation
    el.voiceHistoryList.querySelectorAll('.voice-history-item').forEach(item => {
      item.addEventListener('click', () => {
        const id = item.dataset.id;
        if (id) {
          loadVoiceSessionIntoView(id);
        }
      });
    });
  }

  // ---------------------------------------------------------------------------
  // 11. Event Handlers & User Controls
  // ---------------------------------------------------------------------------
  function attachEventHandlers() {
    // Primary Start/End Call Buttons
    el.primaryVoiceButton?.addEventListener('click', () => {
      if (state.isConnected) endConversation();
      else startConversation();
    });

    el.endCallBtn?.addEventListener('click', endConversation);

    // Mute Microphone Button
    el.micToggleBtn?.addEventListener('click', () => {
      state.isMuted = !state.isMuted;
      if (state.isMuted) {
        el.micToggleBtn.classList.add('bg-error-container', 'text-on-error-container');
        el.micToggleBtn.classList.remove('bg-surface-container-lowest', 'text-on-surface');
        if (el.micLabel) el.micLabel.textContent = 'Unmute Mic';
        const icon = el.micToggleBtn.querySelector('.material-symbols-outlined');
        if (icon) icon.textContent = 'mic_off';
        showToast('Microphone muted', 'info');
      } else {
        el.micToggleBtn.classList.remove('bg-error-container', 'text-on-error-container');
        el.micToggleBtn.classList.add('bg-surface-container-lowest', 'text-on-surface');
        if (el.micLabel) el.micLabel.textContent = 'Mute Mic';
        const icon = el.micToggleBtn.querySelector('.material-symbols-outlined');
        if (icon) icon.textContent = 'mic';
        showToast('Microphone active', 'info');
      }
    });

    // Tap to Interrupt
    el.interruptBtn?.addEventListener('click', () => {
      handleInterruption();
      if (state.ws && state.ws.readyState === WebSocket.OPEN) {
        state.ws.send(JSON.stringify({ type: 'interrupt' }));
      }
    });

    // Volume Slider
    el.volumeSlider?.addEventListener('input', (e) => {
      const val = parseFloat(e.target.value) / 100;
      state.volume = val;
      if (state.gainNode) {
        state.gainNode.gain.value = val;
      }
    });

    // Toggle Focus Mode
    el.toggleStageBtn?.addEventListener('click', () => {
      state.focusMode = !state.focusMode;
      const stageSection = document.querySelector('section.xl\\:col-span-7');
      const transcriptSection = document.querySelector('section.xl\\:col-span-5');
      if (stageSection && transcriptSection) {
        if (state.focusMode) {
          stageSection.classList.remove('xl:col-span-7');
          stageSection.classList.add('xl:col-span-12');
          transcriptSection.classList.add('hidden');
        } else {
          stageSection.classList.remove('xl:col-span-12');
          stageSection.classList.add('xl:col-span-7');
          transcriptSection.classList.remove('hidden');
        }
      }
    });

    // Hands-Free Toggle
    el.handsFreeBtn?.addEventListener('click', () => {
      state.isHandsFree = !state.isHandsFree;
      if (state.isHandsFree) {
        el.handsFreeKnob?.classList.remove('translate-x-0');
        el.handsFreeKnob?.classList.add('translate-x-4');
        el.handsFreeBtn?.classList.add('bg-primary-container');
        el.handsFreeBtn?.classList.remove('bg-outline-variant');
      } else {
        el.handsFreeKnob?.classList.remove('translate-x-4');
        el.handsFreeKnob?.classList.add('translate-x-0');
        el.handsFreeBtn?.classList.remove('bg-primary-container');
        el.handsFreeBtn?.classList.add('bg-outline-variant');
      }
    });

    // Neural De-noise Toggle
    el.noiseSuppressionToggle?.addEventListener('click', () => {
      state.isDenoise = !state.isDenoise;
      if (state.isDenoise) {
        el.denoiseStatus?.classList.remove('bg-outline-variant');
        el.denoiseStatus?.classList.add('bg-primary-container');
        if (el.denoiseIcon) el.denoiseIcon.textContent = 'noise_control_off';
      } else {
        el.denoiseStatus?.classList.remove('bg-primary-container');
        el.denoiseStatus?.classList.add('bg-outline-variant');
        if (el.denoiseIcon) el.denoiseIcon.textContent = 'noise_aware';
      }
    });

    // Voice Personality Cycle
    const voices = ['Aoede', 'Puck', 'Charon', 'Kore', 'Fenrir'];
    el.voiceSelectBtn?.addEventListener('click', () => {
      const curIdx = voices.indexOf(state.selectedVoice);
      const nextVoice = voices[(curIdx + 1) % voices.length];
      state.selectedVoice = nextVoice;
      if (el.voiceNameLabel) {
        el.voiceNameLabel.textContent = `${nextVoice} • Natural Spoken`;
      }
      showToast(`Selected voice personality: ${nextVoice}`, 'info');
    });

    // Topic Suggestion Pills
    el.suggestionPills?.forEach(pill => {
      pill.addEventListener('click', () => {
        const text = pill.querySelector('span:last-child')?.textContent || pill.textContent;
        sendFallbackText(text);
      });
    });

    // Fallback Keyboard Input
    el.fallbackForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (el.fallbackInput) sendFallbackText(el.fallbackInput.value);
    });

    // Transcript Controls
    el.autoscrollBtn?.addEventListener('click', () => {
      state.autoScroll = !state.autoScroll;
      el.autoscrollBtn.classList.toggle('text-primary');
      el.autoscrollBtn.classList.toggle('text-on-surface-variant');
    });

    el.clearTranscriptBtn?.addEventListener('click', () => {
      state.transcript = [];
      if (el.transcriptFeed) el.transcriptFeed.innerHTML = '';
      showToast('Transcript cleared.', 'info');
    });

    el.exportTranscriptBtn?.addEventListener('click', () => {
      if (state.transcript.length === 0) {
        showToast('No transcript messages to export.', 'info');
        return;
      }
      let md = `# SmartAssist AI — Voice Assistant Transcript\n`;
      md += `*Session Recorded on ${new Date().toLocaleString()}*\n\n---\n\n`;
      state.transcript.forEach(t => {
        md += `### ${t.role === 'user' ? 'User (Spoken)' : 'SmartAssist AI (Synthesized)'} • ${t.time}\n`;
        md += `${t.text}\n\n`;
      });
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Voice_Transcript_${Date.now()}.md`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('Transcript exported as Markdown.', 'success');
    });

    // -------------------------------------------------------------------------
    // Voice Output Profile Events
    // -------------------------------------------------------------------------
    el.speakingPaceSlider?.addEventListener('input', (e) => {
      setSpeakingPace(e.target.value);
    });

    el.sensitivitySlider?.addEventListener('input', (e) => {
      setInterruptionSensitivity(parseInt(e.target.value));
    });

    el.acousticOutputBtn?.addEventListener('click', () => {
      const modes = ['natural', 'clarity', 'warm'];
      const nextMode = modes[(modes.indexOf(state.acousticOutput) + 1) % modes.length];
      setAcousticOutput(nextMode);
    });

    // Voice Configuration Options Modal Events
    el.voiceSettingsBtn?.addEventListener('click', () => {
      el.voiceSettingsModal?.classList.remove('hidden');
    });

    el.closeVoiceSettingsBtn?.addEventListener('click', () => {
      el.voiceSettingsModal?.classList.add('hidden');
    });

    el.saveVoiceSettingsBtn?.addEventListener('click', () => {
      el.voiceSettingsModal?.classList.add('hidden');
      showToast('Voice configuration saved!', 'success');
    });

    el.voiceSettingsModal?.addEventListener('click', (e) => {
      if (e.target === el.voiceSettingsModal) {
        el.voiceSettingsModal.classList.add('hidden');
      }
    });

    el.modalPaceSlider?.addEventListener('input', (e) => {
      setSpeakingPace(e.target.value);
    });

    el.modalVoicePersonaOptions?.forEach(btn => {
      btn.addEventListener('click', () => {
        const v = btn.dataset.voice;
        if (v) setVoice(v);
      });
    });

    el.modalSensitivityOptions?.forEach(btn => {
      btn.addEventListener('click', () => {
        const lvl = parseInt(btn.dataset.level);
        if (!isNaN(lvl)) setInterruptionSensitivity(lvl);
      });
    });

    el.modalAcousticOptions?.forEach(btn => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.mode;
        if (mode) setAcousticOutput(mode);
      });
    });

    el.resetVoiceSettingsBtn?.addEventListener('click', () => {
      setVoice('Aoede');
      setSpeakingPace(1.0);
      setInterruptionSensitivity(3);
      setAcousticOutput('natural');
      showToast('Reset to default voice settings.', 'info');
    });

    el.viewAllVoiceHistoryBtn?.addEventListener('click', () => {
      const mainSidebar = document.querySelector('aside');
      if (mainSidebar) {
        mainSidebar.classList.remove('-translate-x-full');
      }
      showToast('Showing all voice sessions in sidebar history.', 'info');
    });
  }

  // ---------------------------------------------------------------------------
  // 12. Helpers
  // ---------------------------------------------------------------------------
  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function showToast(message, type = 'info') {
    let container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      container.className = 'fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm pointer-events-none';
      document.body.appendChild(container);
    }
    const toast = document.createElement('div');
    const isError = type === 'error';
    const isSuccess = type === 'success';

    toast.className = `pointer-events-auto px-4 py-3 rounded-xl shadow-lg border text-sm flex items-center gap-2 transform transition-all duration-300 translate-y-4 opacity-0 ${
      isError
        ? 'bg-red-950/90 text-red-200 border-red-800'
        : isSuccess
        ? 'bg-emerald-950/90 text-emerald-200 border-emerald-800'
        : 'bg-surface-container-highest text-on-surface border-surface-container'
    }`;
    const icon = isError ? 'error' : isSuccess ? 'check_circle' : 'info';
    toast.innerHTML = `
      <span class="material-symbols-outlined text-[18px] shrink-0">${icon}</span>
      <span class="flex-1">${escapeHtml(message)}</span>
    `;
    container.appendChild(toast);
    requestAnimationFrame(() => toast.classList.remove('translate-y-4', 'opacity-0'));
    setTimeout(() => {
      toast.classList.add('opacity-0', 'translate-y-2');
      setTimeout(() => toast.remove(), 300);
    }, 4000);
  }

  // ---------------------------------------------------------------------------
  // 13. Initialization
  // ---------------------------------------------------------------------------
  document.addEventListener('DOMContentLoaded', () => {
    cacheDom();
    loadVoicePreferences();
    updateVoiceProfileUI();
    updateLiveSessionContextUI();
    renderVoiceHistoryCard();
    attachEventHandlers();

    // Check if URL has session query parameter
    const urlParams = new URLSearchParams(window.location.search);
    const sessionParam = urlParams.get('session');
    if (sessionParam) {
      loadVoiceSessionIntoView(sessionParam);
    }

    // Expose engine to window for debugging, navigation, and testing
    window.SmartAssistVoiceEngine = {
      connectLiveSession: startConversation,
      disconnectLiveSession: endConversation,
      sendTextMessage: sendFallbackText,
      setVoice,
      setSpeakingPace,
      setInterruptionSensitivity,
      setAcousticOutput,
      renderVoiceHistoryCard,
      updateLiveSessionContextUI,
      loadVoiceSessionIntoView,
      resetVoiceSession,
      toggleMute: () => el.micToggleBtn?.click(),
      toggleHandsFree: () => el.handsFreeBtn?.click(),
      state
    };
  });

})();
