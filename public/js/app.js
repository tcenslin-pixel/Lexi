import { OrbImage, initParticles } from './orb.js';
import { MicCapture, AudioPlayer } from './audio.js';
import { LiveClient } from './live.js';
import { FishClient } from './fish.js';
import { playStartupChime, stopStartupChime } from './sound.js';
import * as store from './storage.js';
import { initSettings } from './settings.js';
import { initImageStudio } from './image-studio.js';
import { initAvatarStudio } from './avatar.js';

const SPEECH_THRESHOLD = 0.015;
const SPEECH_END_DELAY = 1400;
const DEFAULT_FISH_VOICE_ID = '9a9cf47702da476aa4629e2506d4a857';

const splash = document.getElementById('splash');
const mainScreen = document.getElementById('main');
const conversation = document.getElementById('conversation');
const orbStatus = document.getElementById('orb-status');
const caption = document.getElementById('caption');
const micIndicator = document.getElementById('mic-indicator');
const connectionIndicator = document.getElementById('connection-indicator');
const micPermissionBtn = document.getElementById('mic-permission-btn');
const callBtn = document.getElementById('call-btn');
const sendBtn = document.getElementById('send-btn');
const textForm = document.getElementById('text-form');
const textInput = document.getElementById('text-input');
const attachBtn = document.getElementById('attach-btn');
const fileInput = document.getElementById('file-input');
const attachmentsContainer = document.getElementById('attachments');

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
  directKey: '',
  directModel: '',
  connectionType: 'fish',
  fishVoiceId: DEFAULT_FISH_VOICE_ID,
};

let live = null;
let fishClient = null;
let settings = null;
let callActive = false;
let manualStop = false;
let reconnectTimer = null;
let reconnectAttempts = 0;
let autoStartTimer = null;
let userSpeaking = false;
let lastSpeechAt = 0;
let wasSpeaking = false;
let sentAudioThisTurn = false;
let receivedTextPartThisTurn = false;
let currentLexiBubble = null;
let currentLexiText = '';
const attachments = [];

function setOrbStatus(text) {
  orbStatus.textContent = text;
}

function setConnectionIndicator(status) {
  connectionIndicator.className = 'indicator';
  if (status === 'connected') connectionIndicator.classList.add('connected');
  else if (status === 'connecting') connectionIndicator.classList.add('connecting');
  else if (status === 'error' || status === 'disconnected') connectionIndicator.classList.add('error');
}

async function showMicrophonePermission(message) {
  micPermissionBtn.classList.remove('hidden');
  setOrbStatus('Microphone access needed');
  setConnectionIndicator('disconnected');
  await addSystemBubble(message);
}

function setCallActive(active) {
  callActive = active;
  callBtn.classList.toggle('active', active);
  callBtn.setAttribute('aria-label', active ? 'End call' : 'Start call');
}

function updateSendButton() {
  sendBtn.hidden = textInput.value.trim().length === 0;
}

textInput.addEventListener('input', updateSendButton);

function scrollConversation() {
  conversation.scrollTop = conversation.scrollHeight;
}

async function addBubble(role, text, save = true) {
  caption.textContent = text;
  const bubble = document.createElement('div');
  bubble.className = `bubble bubble-${role}`;
  bubble.textContent = text;
  conversation.appendChild(bubble);
  scrollConversation();
  if (save) {
    return store.addMessage(role === 'user' ? 'user' : 'lexi', text);
  }
  return null;
}

async function addSystemBubble(text) {
  caption.textContent = text;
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
  caption.textContent = currentLexiText;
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

async function startVoiceSession(automatic = false) {
  manualStop = false;
  micPermissionBtn.classList.add('hidden');
  if (preferences.connectionType === 'fish') {
    return startFishSession(automatic);
  }
  player.stop();
  setConnectionIndicator('connecting');
  setOrbStatus('Connecting…');
  setCallActive(true);
  try {
    await mic.start();
    micIndicator.classList.add('active');
  } catch (error) {
    micIndicator.classList.remove('active');
    setCallActive(false);
    if (error && (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError')) {
      await showMicrophonePermission(
        automatic
          ? 'Automatic start needs microphone access. Tap “Allow microphone and start LEXI” to try again.'
          : 'Microphone access is needed. Allow it in your browser settings, then tap the call button again.'
      );
      return;
    }
    setOrbStatus('Microphone unavailable');
    setConnectionIndicator('error');
    await addSystemBubble('Microphone could not be started. Check your browser permissions and try again.');
    return;
  }
  try {
    live.setVoice(preferences.voice);
    await live.connect(
      preferences.directKey
        ? { apiKey: preferences.directKey, model: preferences.directModel }
        : null
    );
  } catch (error) {
    setCallActive(false);
    setConnectionIndicator('error');
    setOrbStatus('Connection failed');
    await addSystemBubble(error.message || 'Could not connect to the Gemini Live API. Check your API key in .env and try again.');
  }
}

function createFishClient() {
  fishClient = new FishClient({
    onStatus: (status) => {
      setConnectionIndicator(status);
      if (status === 'disconnected') {
        setCallActive(false);
        if (mainOrb) mainOrb.setState('idle');
        setOrbStatus('Tap to call');
        micIndicator.classList.remove('active');
      }
    },
    onReady: () => {
      setCallActive(true);
      micPermissionBtn.classList.add('hidden');
      setConnectionIndicator('connected');
      mainOrb && mainOrb.setState('listening');
      setOrbStatus('Listening');
      micIndicator.classList.add('active');
    },
    onMode: (mode) => {
      if (!mainOrb) return;
      mainOrb.setState(mode);
      setOrbStatus(mode === 'thinking' ? 'Thinking' : mode === 'speaking' ? 'Speaking' : 'Listening');
      if (mode === 'speaking') mainOrb.pulse(0.4);
    },
    onMessage: (role, text) => {
      addBubble(role === 'user' ? 'user' : 'lexi', text);
    },
    onError: (message) => {
      addSystemBubble(message);
    },
  });
  return fishClient;
}

async function startFishSession(automatic = false) {
  manualStop = false;
  micPermissionBtn.classList.add('hidden');
  setConnectionIndicator('connecting');
  setOrbStatus('Connecting…');
  setCallActive(true);
  if (!fishClient) createFishClient();
  try {
    await fishClient.connect(preferences.fishVoiceId);
  } catch (error) {
    setCallActive(false);
    micIndicator.classList.remove('active');
    setConnectionIndicator('error');
    setOrbStatus('Connection failed');
    const code = error?.code || error?.cause?.code;
    if (code === 'mic_permission_denied') {
      await showMicrophonePermission(
        automatic
          ? 'Automatic start needs microphone access. Tap “Allow microphone and start LEXI” to try again.'
          : 'Microphone access is needed. Allow it in your browser settings, then tap the call button again.'
      );
      return;
    }
    const message = fishClient.describeError(error);
    await addSystemBubble(automatic ? `${message} Tap the call button to try again.` : message);
  }
}

function scheduleReconnect() {
  if (manualStop || !mic.active || reconnectTimer) return;
  if (reconnectAttempts >= 5) {
    setCallActive(false);
    setOrbStatus('Tap to call');
    return;
  }
  reconnectAttempts += 1;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (!manualStop) startVoiceSession();
  }, 2000 * reconnectAttempts);
}

function stopVoiceSession() {
  manualStop = true;
  if (autoStartTimer) {
    clearTimeout(autoStartTimer);
    autoStartTimer = null;
  }
  micPermissionBtn.classList.add('hidden');
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  reconnectAttempts = 0;
  live.disconnect();
  if (fishClient) fishClient.disconnect();
  mic.stop();
  player.stop();
  micIndicator.classList.remove('active');
  setConnectionIndicator('disconnected');
  setCallActive(false);
  if (mainOrb) mainOrb.setState('idle');
  setOrbStatus('Tap to call');
}

function createLiveClient() {
  live = new LiveClient({
    onStatus: (status) => {
      setConnectionIndicator(status);
      if (status === 'disconnected' || status === 'error') {
        if (mainOrb) mainOrb.setState('idle');
        setOrbStatus(status === 'error' ? 'Connection error' : 'Reconnecting…');
        scheduleReconnect();
      }
    },
    onReady: () => {
      reconnectAttempts = 0;
      setCallActive(true);
      micPermissionBtn.classList.add('hidden');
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
    onError: (message) => {
      manualStop = true;
      setCallActive(false);
      addSystemBubble(message);
    },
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
  preferences.directKey = (await store.getPreference('directKey', '')) || '';
  preferences.directModel = (await store.getPreference('directModel', '')) || '';
  preferences.connectionType = (await store.getPreference('connectionType', 'fish')) || 'fish';
  preferences.fishVoiceId = (await store.getPreference('fishVoiceId', DEFAULT_FISH_VOICE_ID)) ?? DEFAULT_FISH_VOICE_ID;
  player.setVolume(preferences.volume);
}

async function autoStartVoiceSession() {
  if (document.body.classList.contains('avatar-active') || callActive || manualStop) return;
  if (navigator.permissions && navigator.permissions.query) {
    try {
      const permission = await navigator.permissions.query({ name: 'microphone' });
      if (permission.state === 'denied') {
        await showMicrophonePermission('Microphone access is blocked. Allow it in your browser settings, then tap “Allow microphone and start LEXI”.');
        return;
      }
    } catch {}
  }
  await startVoiceSession(true);
}

async function enterMainScreen() {
  stopStartupChime();
  splash.classList.add('hidden');
  document.body.classList.add('main-active');
  mainScreen.classList.remove('hidden');
  mainOrb = new OrbImage(document.getElementById('orb-img'));
  mainOrb.setState('idle');
  if (avatarStudio.hasSavedAvatar()) avatarStudio.activateSaved();
  setOrbStatus('Starting LEXI…');
  autoStartTimer = setTimeout(() => {
    autoStartTimer = null;
    autoStartVoiceSession().catch((error) => {
      setOrbStatus('Tap to call');
      addSystemBubble(error.message || 'Could not start LEXI automatically. Tap the call button to try again.');
    });
  }, 300);
}

callBtn.addEventListener('click', () => {
  if (autoStartTimer) {
    clearTimeout(autoStartTimer);
    autoStartTimer = null;
  }
  micPermissionBtn.classList.add('hidden');
  if (callActive) {
    stopVoiceSession();
  } else {
    startVoiceSession();
  }
});

micPermissionBtn.addEventListener('click', () => {
  micPermissionBtn.classList.add('hidden');
  startVoiceSession();
});

textForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const text = textInput.value.trim();
  if (!text) return;
  textInput.value = '';
  updateSendButton();
  if (preferences.connectionType === 'fish' && fishClient && fishClient.connected) {
    fishClient.sendText(text);
  } else if (live && live.connected) {
    await addBubble('user', text);
    live.sendText(text);
    receivedTextPartThisTurn = false;
    mainOrb && mainOrb.setState('thinking');
    setOrbStatus('Thinking');
  } else {
    await addBubble('user', text);
    await addSystemBubble('Start a call first using the call button.');
  }
});

const imageStudio = initImageStudio({
  onUseImage: (file) => {
    attachments.push({ id: `${Date.now()}-${file.name}`, file, url: URL.createObjectURL(file) });
    renderAttachments();
  },
  onAttachExisting: () => fileInput.click(),
});

const avatarStudio = initAvatarStudio({
  onActiveChange: (active) => {
    if (active && callActive) stopVoiceSession();
  },
});

attachBtn.addEventListener('click', () => imageStudio.open());

fileInput.addEventListener('change', () => {
  for (const file of fileInput.files) {
    attachments.push({ id: `${Date.now()}-${file.name}`, file, url: URL.createObjectURL(file) });
  }
  fileInput.value = '';
  renderAttachments();
});

function renderAttachments() {
  attachmentsContainer.innerHTML = '';
  for (const attachment of attachments) {
    const chip = document.createElement('div');
    chip.className = 'attachment-chip';
    if (attachment.file.type.startsWith('image/')) {
      const img = document.createElement('img');
      img.src = attachment.url;
      img.alt = attachment.file.name;
      chip.appendChild(img);
    }
    const name = document.createElement('span');
    name.textContent = attachment.file.name;
    chip.appendChild(name);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'attachment-remove';
    remove.textContent = '×';
    remove.setAttribute('aria-label', `Remove ${attachment.file.name}`);
    remove.addEventListener('click', () => {
      URL.revokeObjectURL(attachment.url);
      attachments.splice(attachments.indexOf(attachment), 1);
      renderAttachments();
    });
    chip.appendChild(remove);
    attachmentsContainer.appendChild(chip);
  }
}

window.addEventListener('pointerdown', () => {
  mic.resume();
  player.resume();
  if (fishClient && fishClient.connected) fishClient.startAudio().catch(() => {});
  if (fishClient && fishClient.speaking) fishClient.interrupt();
}, { once: false });

async function init() {
  createLiveClient();
  await loadPreferences();
  await store.clearMessages();

  settings = initSettings({
    preferences,
    callbacks: {
      onVoiceChange: async (voice) => {
        preferences.voice = voice;
        await store.setPreference('voice', voice);
        live.setVoice(voice);
        if (live.connected) startVoiceSession();
      },
      onFishVoiceChange: async (voiceId) => {
        preferences.fishVoiceId = voiceId;
        await store.setPreference('fishVoiceId', voiceId);
        if (fishClient && fishClient.connected) {
          await fishClient.disconnect();
          startFishSession();
        }
      },
    },
  });

  playStartupChime();
  setTimeout(() => {
    splash.classList.add('leaving');
    setTimeout(enterMainScreen, 720);
  }, 3600);
}

init();
