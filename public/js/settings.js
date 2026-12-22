const VOICES = [
  'Kore', 'Puck', 'Charon', 'Fenrir', 'Leda', 'Orus',
  'Aoede', 'Callirrhoe', 'Autonoe', 'Enceladus', 'Algieba', 'Achird',
];

export function initSettings({ preferences, callbacks }) {
  const voiceSelect = document.getElementById('voice-select');
  const fishVoiceSelect = document.getElementById('fish-voice-select');
  const settingsScreen = document.getElementById('settings');

  for (const voice of VOICES) {
    const option = document.createElement('option');
    option.value = voice;
    option.textContent = voice;
    voiceSelect.appendChild(option);
  }

  const fishVoiceIds = new Set(Array.from(fishVoiceSelect.options, (option) => option.value));
  if (preferences.fishVoiceId && !fishVoiceIds.has(preferences.fishVoiceId)) {
    const option = document.createElement('option');
    option.value = preferences.fishVoiceId;
    option.textContent = `Custom - ${preferences.fishVoiceId}`;
    fishVoiceSelect.appendChild(option);
  }

  voiceSelect.value = preferences.voice;
  fishVoiceSelect.value = preferences.fishVoiceId || '';

  voiceSelect.addEventListener('change', () => {
    callbacks.onVoiceChange(voiceSelect.value);
  });
  fishVoiceSelect.addEventListener('change', () => {
    callbacks.onFishVoiceChange(fishVoiceSelect.value);
  });

  document.getElementById('settings-close').addEventListener('click', () => closeSettings());
  document.getElementById('settings-btn').addEventListener('click', () => openSettings());

  function openSettings() {
    settingsScreen.classList.remove('hidden');
  }

  function closeSettings() {
    settingsScreen.classList.add('hidden');
  }

  return { close: closeSettings };
}
