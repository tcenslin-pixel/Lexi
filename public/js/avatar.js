const MAX_AVATAR_BYTES = 8 * 1024 * 1024;
const AVATAR_TYPES = new Set(['image/jpeg', 'image/png']);

function element(id) {
  return document.getElementById(id);
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Could not read that image.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not read that image.'));
    image.src = src;
  });
}

function validVideoUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function initAvatarStudio({ onActiveChange = () => {} } = {}) {
  const uploadButton = element('avatar-upload-btn');
  const input = element('avatar-image-input');
  const preview = element('avatar-preview');
  const motionPrompt = element('avatar-motion-prompt');
  const script = element('avatar-script');
  const voice = element('avatar-voice');
  const createButton = element('create-avatar-btn');
  const openButton = element('open-avatar-btn');
  const status = element('avatar-status');
  const video = element('avatar-video');
  const exitButton = element('avatar-exit-btn');
  const studio = element('image-studio');
  let selectedImage = null;
  let setup = null;

  function setStatus(message, isError = false) {
    status.textContent = message;
    status.classList.toggle('error', isError);
  }

  function activate(videoUrl) {
    if (!validVideoUrl(videoUrl)) {
      setStatus('The video link is invalid. Create the video again.', true);
      return;
    }
    video.src = videoUrl;
    video.classList.remove('hidden');
    exitButton.classList.remove('hidden');
    studio.classList.add('hidden');
    document.body.classList.add('avatar-active');
    onActiveChange(true);
    try {
      const playing = video.play();
      if (playing) playing.catch(() => {});
    } catch {
      return;
    }
  }

  function deactivate() {
    video.pause();
    video.classList.add('hidden');
    video.removeAttribute('src');
    video.load();
    exitButton.classList.add('hidden');
    document.body.classList.remove('avatar-active');
    onActiveChange(false);
  }

  async function selectFile(file) {
    if (!file) return;
    selectedImage = null;
    preview.classList.add('hidden');
    if (!AVATAR_TYPES.has(file.type)) {
      input.value = '';
      setStatus('Choose a JPEG or PNG photo.', true);
      return;
    }
    if (!file.size || file.size > MAX_AVATAR_BYTES) {
      input.value = '';
      setStatus('Avatar photos must be smaller than 8 MB.', true);
      return;
    }
    setStatus('Checking photo…');
    try {
      const dataUrl = await readAsDataUrl(file);
      const image = await loadImage(dataUrl);
      selectedImage = {
        data: dataUrl.slice(dataUrl.indexOf(',') + 1),
        mimeType: file.type,
        width: image.naturalWidth,
        height: image.naturalHeight,
      };
      preview.src = dataUrl;
      preview.classList.remove('hidden');
      setStatus(`Photo ready: ${image.naturalWidth}×${image.naturalHeight}. Choose movement, script, and voice.`);
    } catch (error) {
      selectedImage = null;
      preview.classList.add('hidden');
      input.value = '';
      setStatus(error.message, true);
    }
  }

  function loadVoices() {
    fetch('api/avatar/voices')
      .then((response) => response.json())
      .then((result) => {
        if (!Array.isArray(result.voices) || !result.voices.length) return;
        const current = voice.value;
        voice.replaceChildren();
        const defaultOption = document.createElement('option');
        defaultOption.value = '';
        defaultOption.textContent = 'Default female voice';
        voice.appendChild(defaultOption);
        for (const item of result.voices) {
          if (!item.id) continue;
          const option = document.createElement('option');
          option.value = item.id;
          option.textContent = `${item.name}${item.gender ? ` (${item.gender})` : ''}`;
          voice.appendChild(option);
        }
        voice.value = current;
      })
      .catch(() => {});
  }

  uploadButton.addEventListener('click', () => input.click());
  input.addEventListener('change', () => selectFile(input.files?.[0]));
  exitButton.addEventListener('click', deactivate);
  openButton.addEventListener('click', () => {
    if (setup?.videoUrl) activate(setup.videoUrl);
  });

  createButton.addEventListener('click', async () => {
    if (!selectedImage) {
      setStatus('Choose a portrait photo first.', true);
      return;
    }
    createButton.disabled = true;
    setStatus('Creating video with motion… This can take several minutes. Your photo and script will be sent to HeyGen, and generation may cost money.');
    try {
      const response = await fetch('api/avatar/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image: { data: selectedImage.data, mimeType: selectedImage.mimeType },
          script: script.value,
          motionPrompt: motionPrompt.value,
          voiceId: voice.value,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Avatar setup failed (${response.status}).`);
      if (!validVideoUrl(result.videoUrl)) throw new Error('The server returned an invalid video link.');
      setup = result;
      openButton.classList.remove('hidden');
      setStatus('Video ready. Opening it…');
      activate(result.videoUrl);
    } catch (error) {
      setStatus(error.message, true);
    } finally {
      createButton.disabled = false;
    }
  });

  fetch('api/config')
    .then((response) => response.json())
    .then((config) => {
      if (!config.avatarConfigured) {
        setStatus('HEYGEN_API_KEY is not configured on the server. Add it to .env and restart the server.', true);
      }
    })
    .catch(() => {});
  loadVoices();

  return {
    hasSavedAvatar: () => Boolean(setup?.videoUrl),
    activateSaved: () => {
      if (setup?.videoUrl) activate(setup.videoUrl);
    },
  };
}
