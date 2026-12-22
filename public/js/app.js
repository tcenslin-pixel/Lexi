import { Orb, initParticles } from './orb.js';
import { MicCapture, AudioPlayer } from './audio.js';
import { LiveClient } from './live.js';
import { StandardVoiceClient } from './standard.js';
import * as store from './storage.js';
import { initSettings } from './settings.js';

const SPEECH_THRESHOLD = 0.015;
const SPEECH_END_DELAY = 1400;

const splash = document.getElementById('splash');
const mainScreen = document.getElementById('main');
const conversation = document.getElementById('conversation');
const orbStatus = document.getElementById('orb-status');
const micIndicator = document.getElementById('mic-indicator');
const connectionIndicator = document.getElementById('connection-indicator');
const micPermissionBtn = document.getElementById('mic-permission-btn');
const textForm = document.getElementById('text-form');
const textInput = document.getElementById('text-input');

const splashOrb = new Orb(document.getElementById('splash-orb'));
initParticles(document.getElementById('particles'));
let mainOrb = null;

const player = new AudioPlayer();
const mic = new MicCapture({
  onAudio: (base64) => {
    if (live.connected) {
      live.sendAudio(base64);
      sentAudioThisTurn = true;
    }
  },
  onActivity: handleMicActivity,
});

const preferences = {
  voice: 'Kore',
  volume: 0.9,
  autoListen: true,
  directKey: '',
  directModel: '',
  directProvider: 'live',
};

let live = null;
let standardClient = null;
let settings = null;
let manualStop = false;
let reconnectTimer = null;
let reconnectAttempts = 0;
let userSpeaking = false;
let lastSpeechAt = 0;
let wasSpeaking = false;
let sentAudioThisTurn = false;
let receivedTextPartThisTurn = false;
let currentLexiBubble = null;
let currentLexiText = '';

function setOrbStatus(text) {
  orbStatus.textContent = text;
}

function setConnectionIndicator(status) {
  connectionIndicator.className = 'indicator';
  if (status === 'connected') connectionIndicator.classList.add('connected');
  else if (status === 'connecting') connectionIndicator.classList.add('connecting');
  else if (status === 'error' || status === 'disconnected') connectionIndicator.classList.add('error');
  if (settings) {
    const labels = {
      connected: 'Connected',
      connecting: 'Connecting…',
      disconnected: 'Disconnected',
      error: 'Connection error',
    };
    settings.setConnectionStatus(labels[status] || status);
  }
}

function scrollConversation() {
  conversation.scrollTop = conversation.scrollHeight;
}

async function addBubble(role, text, save = true) {
  const bubble = document.createElement('div');
  bubble.className = `bubble bubble-${role}`;
  bubble.textContent = text;
  conversation.appendChild(bubble);
  scrollConversation();
  if (save) {
    const saved = await store.addMessage(role === 'user' ? 'user' : 'lexi', text);
    return saved;
  }
  return null;
}

async function addSystemBubble(text) {
  const bubble = document.createElement('div');
  bubble.className = 'bubble bubble-system';
  bubble.textContent = text;
  conversation.appendChild(bubble);
  scrollConversation();
}

function startLexiBubble() {
  currentLexiBubble = document.createElement('div');
  currentLexiBubble.className = 'bubble bubble-lexi';
  currentLexiText = '';
  conversation.appendChild(currentLexiBubble);
  scrollConversation();
}

function handleLexiText(text, isTranscription) {
  if (isTranscription && receivedTextPartThisTurn) return;
  if (!isTranscription) receivedTextPartThisTurn = true;
  if (!currentLexiBubble) startLexiBubble();
  currentLexiText += text;
  currentLexiBubble.textContent = currentLexiText;
  scrollConversation();
  mainOrb && mainOrb.setState('speaking');
  setOrbStatus('Speaking');
}

function handleUserTranscript(text) {
  addBubble('user', text);
}

function handleTurnComplete() {
  if (currentLexiBubble && currentLexiText.trim()) {
    store.addMessage('lexi', currentLexiText.trim());
  }
  currentLexiBubble = null;
  currentLexiText = '';
  receivedTextPartThisTurn = false;
  sentAudioThisTurn = false;
  if (live && live.connected) {
    if (player.playing) {
      mainOrb && mainOrb.setState('speaking');
      setOrbStatus('Speaking');
    } else if (!userSpeaking) {
      mainOrb && mainOrb.setState('listening');
      setOrbStatus('Listening');
    }
  }
}

function handleMicActivity(rms) {
  const now = performance.now();
  if (rms > SPEECH_THRESHOLD) {
    lastSpeechAt = now;
    if (!userSpeaking) {
      userSpeaking = true;
      receivedTextPartThisTurn = false;
      if (currentLexiBubble && currentLexiText.trim()) {
        store.addMessage('lexi', currentLexiText.trim());
        currentLexiBubble = null;
        currentLexiText = '';
      }
    }
    wasSpeaking = true;
    if (player.playing) {
      player.stop();
      mainOrb && mainOrb.setState('interrupted');
      setOrbStatus('Listening');
      setTimeout(() => {
        if (userSpeaking && mainOrb) mainOrb.setState('listening');
      }, 450);
    } else if (mainOrb && live.connected) {
      mainOrb.setState('listening');
      setOrbStatus('Listening');
    }
  } else if (userSpeaking && wasSpeaking && now - lastSpeechAt > SPEECH_END_DELAY) {
    userSpeaking = false;
    wasSpeaking = false;
    if (live.connected && sentAudioThisTurn && mainOrb) {
      mainOrb.setState('thinking');
      setOrbStatus('Thinking');
    }
  }
}

function effectiveModel() {
  if (preferences.directModel) return preferences.directModel;
  if (preferences.directProvider === 'gemini-standard') return 'gemini-2.0-flash';
  if (preferences.directProvider === 'grok') return 'grok-3-mini';
  if (preferences.directProvider === 'groq') return 'llama-3.3-70b-versatile';
  if (preferences.directProvider === 'openrouter') return 'meta-llama/llama-3.3-70b-instruct:free';
  return 'gemini-2.5-flash-native-audio-preview';
}

function usesStandardVoice() {
  return Boolean(preferences.directKey) && preferences.directProvider !== 'live';
}

async function startVoiceSession() {
  micPermissionBtn.classList.add('hidden');
  if (usesStandardVoice()) {
    return startStandardSession();
  }
  manualStop = false;
  player.stop();
  setConnectionIndicator('connecting');
  setOrbStatus('Connecting…');
  try {
    await mic.start();
    micIndicator.classList.add('active');
    if (settings) settings.setMicStatus('Active');
  } catch (error) {
    micIndicator.classList.remove('active');
    if (settings) settings.setMicStatus('Blocked — check browser permission');
    if (error && (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError')) {
      setOrbStatus('Microphone access needed');
      micPermissionBtn.classList.remove('hidden');
      micPermissionBtn.textContent = 'Enable microphone';
      setConnectionIndicator('disconnected');
      return;
    }
    setOrbStatus('Microphone unavailable');
    setConnectionIndicator('error');
    await addSystemBubble('Microphone could not be started. Check your browser permissions and try again.');
    return;
  }
  try {
    live.setVoice(preferences.voice);
    await live.connect();
  } catch (error) {
    setConnectionIndicator('error');
    setOrbStatus('Connection failed');
    await addSystemBubble(error.message || 'Could not connect to the Gemini Live API. Check your API key in .env and reconnect.');
  }
}

function scheduleReconnect() {
  if (manualStop || !mic.active || reconnectTimer || reconnectAttempts >= 5) return;
  reconnectAttempts += 1;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (!manualStop) startVoiceSession();
  }, 2000 * reconnectAttempts);
}

function stopVoiceSession() {
  manualStop = true;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  reconnectAttempts = 0;
  live.disconnect();
  if (standardClient) standardClient.stop();
  mic.stop();
  player.stop();
  micIndicator.classList.remove('active');
  if (settings) settings.setMicStatus('Off');
  setConnectionIndicator('disconnected');
  if (mainOrb) mainOrb.setState('idle');
  setOrbStatus('Disconnected');
}

function createStandardClient() {
  standardClient = new StandardVoiceClient({
    onStatus: (status) => {
      if (status === 'listening') {
        setConnectionIndicator('connected');
        mainOrb && mainOrb.setState('listening');
        setOrbStatus('Listening');
      } else if (status === 'thinking') {
        mainOrb && mainOrb.setState('thinking');
        setOrbStatus('Thinking');
      } else if (status === 'speaking') {
        mainOrb && mainOrb.setState('speaking');
        mainOrb.pulse(0.4);
        setOrbStatus('Speaking');
      } else if (status === 'connected') {
        setConnectionIndicator('connected');
      } else if (status === 'error') {
        setConnectionIndicator('error');
        mainOrb && mainOrb.setState('idle');
        setOrbStatus('Connection error');
      }
    },
    onReady: () => {},
    onUserTranscript: (text) => addBubble('user', text),
    onLexiText: (text) => {
      if (!currentLexiBubble) startLexiBubble();
      currentLexiText += text;
      currentLexiBubble.textContent = currentLexiText;
      scrollConversation();
    },
    onTurnComplete: () => {
      if (currentLexiBubble && currentLexiText.trim()) {
        store.addMessage('lexi', currentLexiText.trim());
      }
      currentLexiBubble = null;
      currentLexiText = '';
    },
    onError: async (message) => {
      await addSystemBubble(message);
    },
  });
  return standardClient;
}

async function startStandardSession() {
  setConnectionIndicator('connecting');
  setOrbStatus('Connecting…');
  if (!standardClient) createStandardClient();
  try {
    await standardClient.connect({
      apiKey: preferences.directKey,
      model: effectiveModel(),
      provider: preferences.directProvider,
      volume: preferences.volume,
    });
  } catch (error) {
    setConnectionIndicator('error');
    setOrbStatus('Connection failed');
    await addSystemBubble(error.message || 'Could not start voice.');
  }
}

function createLiveClient() {
  live = new LiveClient({
    onStatus: (status) => {
      setConnectionIndicator(status);
      if (status === 'disconnected' || status === 'error') {
        if (mainOrb) mainOrb.setState('idle');
        setOrbStatus(status === 'error' ? 'Connection error' : 'Disconnected');
        scheduleReconnect();
      }
    },
    onReady: () => {
      reconnectAttempts = 0;
      setConnectionIndicator('connected');
      mainOrb && mainOrb.setState('listening');
      setOrbStatus('Listening');
    },
    onLexiText: handleLexiText,
    onUserTranscript: handleUserTranscript,
    onAudio: (data, mimeType) => {
      player.play(data, mimeType);
      mainOrb && mainOrb.setState('speaking');
      mainOrb.pulse(0.5);
      setOrbStatus('Speaking');
    },
    onTurnComplete: handleTurnComplete,
  });
}

player.onStateChange = (playing) => {
  if (!playing && live && live.connected && !userSpeaking && mainOrb) {
    mainOrb.setState('listening');
    setOrbStatus('Listening');
  }
};

async function loadPreferences() {
  preferences.voice = (await store.getPreference('voice', 'Kore')) || 'Kore';
  preferences.volume = (await store.getPreference('volume', 0.9)) ?? 0.9;
  preferences.autoListen = (await store.getPreference('autoListen', true)) !== false;
  preferences.directKey = (await store.getPreference('directKey', '')) || '';
  preferences.directModel = (await store.getPreference('directModel', '')) || '';
  preferences.directProvider = (await store.getPreference('directProvider', 'live')) || 'live';
  player.setVolume(preferences.volume);
  if (standardClient) standardClient.setVolume(preferences.volume);
}

async function restoreHistory() {
  const messages = await store.getMessages();
  for (const message of messages) {
    const bubble = document.createElement('div');
    bubble.className = `bubble bubble-${message.role === 'user' ? 'user' : 'lexi'}`;
    bubble.textContent = message.text;
    conversation.appendChild(bubble);
  }
  scrollConversation();
}

async function checkAutoConnect() {
  let permission = 'unknown';
  try {
    const result = await navigator.permissions.query({ name: 'microphone' });
    permission = result.state;
    result.onchange = () => {
      if (settings) settings.setMicStatus(result.state);
    };
    if (settings) settings.setMicStatus(result.state);
  } catch {
    permission = 'unknown';
  }
  if (preferences.autoListen && (permission === 'granted' || permission === 'unknown')) {
    startVoiceSession();
  } else if (permission === 'denied') {
    setOrbStatus('Microphone blocked');
    micPermissionBtn.classList.remove('hidden');
    micPermissionBtn.textContent = 'Microphone blocked — check browser settings';
    if (settings) settings.setMicStatus('Blocked');
  } else {
    setOrbStatus('Tap to begin');
    micPermissionBtn.classList.remove('hidden');
    micPermissionBtn.textContent = 'Enable microphone & start';
    if (settings) settings.setMicStatus('Not enabled');
  }
}

async function enterMainScreen() {
  splash.classList.add('hidden');
  mainScreen.classList.remove('hidden');
  mainOrb = new Orb(document.getElementById('orb'));
  mainOrb.setState('idle');
  setOrbStatus('Waking up…');
  await checkAutoConnect();
}

textForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const text = textInput.value.trim();
  if (!text) return;
  textInput.value = '';
  await addBubble('user', text);
  if (standardClient && standardClient.active) {
    mainOrb && mainOrb.setState('thinking');
    setOrbStatus('Thinking');
    standardClient.ask(text);
  } else if (live && live.connected) {
    live.sendText(text);
    receivedTextPartThisTurn = false;
    mainOrb && mainOrb.setState('thinking');
    setOrbStatus('Thinking');
  } else {
    await addSystemBubble('Voice session is not connected. Open settings to reconnect.');
  }
});

micPermissionBtn.addEventListener('click', () => startVoiceSession());

window.addEventListener('pointerdown', () => {
  mic.resume();
  player.resume();
  if (standardClient && standardClient.speaking) standardClient.interrupt();
}, { once: false });

async function init() {
  createLiveClient();
  await loadPreferences();
  await restoreHistory();

  settings = initSettings({
    preferences,
    callbacks: {
      onVoiceChange: async (voice) => {
        preferences.voice = voice;
        await store.setPreference('voice', voice);
        live.setVoice(voice);
        if (live.connected) startVoiceSession();
      },
      onVolumeChange: async (volume) => {
        preferences.volume = volume;
        player.setVolume(volume);
        if (standardClient) standardClient.setVolume(volume);
        await store.setPreference('volume', volume);
      },
      onAutoListenChange: async (enabled) => {
        preferences.autoListen = enabled;
        await store.setPreference('autoListen', enabled);
      },
      onReconnect: () => {
        reconnectAttempts = 0;
        startVoiceSession();
      },
      onClearHistory: async () => {
        await store.clearMessages();
        conversation.innerHTML = '';
        await addSystemBubble('Conversation history cleared.');
      },
      onResetMemory: async () => {
        await store.clearMemory();
        await addSystemBubble('Assistant memory reset.');
      },
      onSaveDirect: async ({ apiKey, model }) => {
        preferences.directKey = apiKey;
        preferences.directModel = model;
        await store.setPreference('directKey', apiKey);
        await store.setPreference('directModel', model);
        settings.setModel(effectiveModel());
        settings.close();
        startVoiceSession();
      },
      onProviderChange: async (provider) => {
        preferences.directProvider = provider;
        await store.setPreference('directProvider', provider);
        settings.setModel(effectiveModel());
      },
      onRemoveDirect: async () => {
        preferences.directKey = '';
        await store.setPreference('directKey', '');
      },
    },
  });

  if (preferences.directKey) {
    settings.setModel(effectiveModel());
  } else {
    try {
      const configResponse = await fetch('api/config');
      const config = await configResponse.json();
      settings.setModel(config.model);
      if (!config.configured) {
        settings.setConnectionStatus('API key missing');
      }
    } catch {
      settings.setModel('Unavailable');
    }
  }

  setTimeout(() => {
    splash.classList.add('leaving');
    setTimeout(enterMainScreen, 720);
  }, 3600);
}

init();
