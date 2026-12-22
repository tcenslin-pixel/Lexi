const VOICES = [
  'Kore', 'Puck', 'Charon', 'Fenrir', 'Leda', 'Orus',
  'Aoede', 'Callirrhoe', 'Autonoe', 'Enceladus', 'Algieba', 'Achird',
];

function providerDefaultModel(provider) {
  if (provider === 'gemini-standard') return 'gemini-2.0-flash';
  if (provider === 'grok') return 'grok-3-mini';
  if (provider === 'groq') return 'llama-3.3-70b-versatile';
  if (provider === 'openrouter') return 'meta-llama/llama-3.3-70b-instruct:free';
  return 'gemini-2.5-flash-native-audio-preview';
}

export function initSettings({ preferences, callbacks }) {
  const voiceSelect = document.getElementById('voice-select');
  const volumeSlider = document.getElementById('volume-slider');
  const autolistenToggle = document.getElementById('autolisten-toggle');
  const micStatus = document.getElementById('settings-mic-status');
  const connectionStatus = document.getElementById('settings-connection-status');
  const modelLabel = document.getElementById('settings-model');
  const settingsScreen = document.getElementById('settings');
  const directKeyInput = document.getElementById('direct-key-input');
  const directModelInput = document.getElementById('direct-model-input');
  const directProviderSelect = document.getElementById('direct-provider');

  for (const voice of VOICES) {
    const option = document.createElement('option');
    option.value = voice;
    option.textContent = voice;
    voiceSelect.appendChild(option);
  }

  voiceSelect.value = preferences.voice;
  volumeSlider.value = Math.round(preferences.volume * 100);
  autolistenToggle.checked = preferences.autoListen;
  directKeyInput.value = preferences.directKey || '';
  directModelInput.value = preferences.directModel || '';
  directProviderSelect.value = preferences.directProvider || 'live';
  directModelInput.placeholder = `Model: ${providerDefaultModel(preferences.directProvider || 'live')}`;

  directProviderSelect.addEventListener('change', () => {
    directModelInput.placeholder = `Model: ${providerDefaultModel(directProviderSelect.value)}`;
    callbacks.onProviderChange(directProviderSelect.value);
  });

  voiceSelect.addEventListener('change', () => {
    callbacks.onVoiceChange(voiceSelect.value);
  });
  volumeSlider.addEventListener('input', () => {
    callbacks.onVolumeChange(Number(volumeSlider.value) / 100);
  });
  autolistenToggle.addEventListener('change', () => {
    callbacks.onAutoListenChange(autolistenToggle.checked);
  });
  document.getElementById('save-direct-btn').addEventListener('click', () => {
    const apiKey = directKeyInput.value.trim();
    if (!apiKey) return;
    callbacks.onSaveDirect({ apiKey, model: directModelInput.value.trim() });
  });
  document.getElementById('remove-direct-btn').addEventListener('click', () => {
    directKeyInput.value = '';
    callbacks.onRemoveDirect();
  });
  document.getElementById('reconnect-btn').addEventListener('click', () => callbacks.onReconnect());
  document.getElementById('clear-history-btn').addEventListener('click', () => callbacks.onClearHistory());
  document.getElementById('reset-memory-btn').addEventListener('click', () => callbacks.onResetMemory());
  document.getElementById('settings-close').addEventListener('click', () => closeSettings());
  document.getElementById('settings-btn').addEventListener('click', () => openSettings());

  function openSettings() {
    settingsScreen.classList.remove('hidden');
  }

  function closeSettings() {
    settingsScreen.classList.add('hidden');
  }

  return {
    setMicStatus(status) {
      micStatus.textContent = status;
    },
    setConnectionStatus(status) {
      connectionStatus.textContent = status;
    },
    setModel(model) {
      modelLabel.textContent = model || '—';
    },
    close: closeSettings,
  };
}
