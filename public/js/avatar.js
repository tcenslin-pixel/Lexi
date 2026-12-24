const MAX_AVATAR_BYTES = 8 * 1024 * 1024;
const STORAGE_KEY = 'lexi-avatar-setup-v1';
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

function validEmbedUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname === 'embed.liveavatar.com';
  } catch {
    return false;
  }
}

export function initAvatarStudio({ onActiveChange = () => {} } = {}) {
  const uploadButton = element('avatar-upload-btn');
  const input = element('avatar-image-input');
  const preview = element('avatar-preview');
  const emotion = element('avatar-emotion');
  const createButton = element('create-avatar-btn');
  const openButton = element('open-avatar-btn');
  const status = element('avatar-status');
  const frame = element('avatar-frame');
  const exitButton = element('avatar-exit-btn');
  const studio = element('image-studio');
  let selectedImage = null;
  let setup = null;

  function setStatus(message, isError = false) {
    status.textContent = message;
    status.classList.toggle('error', isError);
  }

  function saveSetup() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(setup));
    } catch {
      return;
    }
  }

  function loadSetup() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved?.embedUrl && validEmbedUrl(saved.embedUrl)) setup = saved;
    } catch {
      setup = null;
    }
  }

  function activate(embedUrl) {
    if (!validEmbedUrl(embedUrl)) {
      setStatus('The avatar link is invalid. Create the avatar again.', true);
      return;
    }
    frame.src = embedUrl;
    frame.classList.remove('hidden');
    exitButton.classList.remove('hidden');
    studio.classList.add('hidden');
    document.body.classList.add('avatar-active');
    onActiveChange(true);
  }

  function deactivate() {
    frame.classList.add('hidden');
    frame.src = 'about:blank';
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
      const width = image.naturalWidth;
      const height = image.naturalHeight;
      const ratio = width / height;
      const validRatio = Math.abs(ratio - 9 / 16) < 0.01 || Math.abs(ratio - 16 / 9) < 0.01;
      if (!validRatio) throw new Error('Avatar photos must have an exact 9:16 or 16:9 aspect ratio.');
      if (Math.min(width, height) < 1080) throw new Error('Avatar photos must be at least 1080px on the short side.');
      selectedImage = {
        data: dataUrl.slice(dataUrl.indexOf(',') + 1),
        mimeType: file.type,
        width,
        height,
      };
      preview.src = dataUrl;
      preview.classList.remove('hidden');
      setStatus(`Photo ready: ${width}×${height}. Choose an emotion and create the avatar.`);
    } catch (error) {
      selectedImage = null;
      preview.classList.add('hidden');
      input.value = '';
      setStatus(error.message, true);
    }
  }

  uploadButton.addEventListener('click', () => input.click());
  input.addEventListener('change', () => selectFile(input.files?.[0]));
  exitButton.addEventListener('click', deactivate);
  openButton.addEventListener('click', () => {
    if (setup?.embedUrl) activate(setup.embedUrl);
  });

  createButton.addEventListener('click', async () => {
    if (!selectedImage) {
      setStatus('Choose a full-body photo first.', true);
      return;
    }
    createButton.disabled = true;
    setStatus('Creating avatar… This can take a minute. Your photo will be sent to HeyGen.');
    try {
      const response = await fetch('api/avatar/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image: { data: selectedImage.data, mimeType: selectedImage.mimeType },
          emotion: emotion.value,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Avatar setup failed (${response.status}).`);
      if (!validEmbedUrl(result.embedUrl)) throw new Error('The server returned an invalid avatar link.');
      setup = result;
      saveSetup();
      openButton.classList.remove('hidden');
      setStatus('Avatar ready. Opening it in chat…');
      activate(result.embedUrl);
    } catch (error) {
      setStatus(error.message, true);
    } finally {
      createButton.disabled = false;
    }
  });

  loadSetup();
  if (setup) {
    openButton.classList.remove('hidden');
    setStatus('Saved avatar ready. Open it in chat when you want to use it.');
  } else {
    fetch('api/config')
      .then((response) => response.json())
      .then((config) => {
        if (!config.avatarConfigured) {
          setStatus('LIVEAVATAR_API_KEY is not configured on the server. Add it to .env and restart the server.', true);
        }
      })
      .catch(() => {});
  }

  return {
    hasSavedAvatar: () => Boolean(setup?.embedUrl),
    activateSaved: () => {
      if (setup?.embedUrl) activate(setup.embedUrl);
    },
  };
}
