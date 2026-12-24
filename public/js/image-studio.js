const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const AI_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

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

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Could not create the image.'));
    }, 'image/png');
  });
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function base64ToBlob(data, mimeType) {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: mimeType });
}

function validateImage(file, ai = false) {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file.');
  if (file.size > MAX_IMAGE_BYTES) throw new Error('Choose an image smaller than 8 MB.');
  if (ai && !AI_IMAGE_TYPES.has(file.type)) throw new Error('Use a PNG, JPEG, or WebP reference image.');
}

export function initImageStudio({ onUseImage, onAttachExisting }) {
  const studio = element('image-studio');
  const closeButton = element('image-studio-close');
  const aiTab = element('ai-image-tab');
  const localTab = element('local-image-tab');
  const avatarTab = element('avatar-tab');
  const aiPanel = element('ai-image-panel');
  const localPanel = element('local-image-panel');
  const avatarPanel = element('avatar-panel');
  const promptInput = element('image-prompt');
  const imageStatus = element('image-studio-status');
  const referenceButton = element('reference-image-btn');
  const referenceInput = element('reference-image-input');
  const referencePreview = element('reference-image-preview');
  const referencePreviewImg = element('reference-image-preview-img');
  const removeReferenceButton = element('remove-reference-image');
  const generateButton = element('generate-image-btn');
  const generatedImage = element('generated-image');
  const generatedActions = element('generated-image-actions');
  const generatedDownload = element('generated-image-download');
  const useGeneratedButton = element('use-generated-image');
  const localUploadButton = element('local-image-upload');
  const localInput = element('local-image-input');
  const attachExistingButton = element('attach-existing-file');
  const localStatus = element('local-image-status');
  const localCanvas = element('local-image-canvas');
  const localControls = element('local-image-controls');
  const rotateLeftButton = element('rotate-image-left');
  const rotateRightButton = element('rotate-image-right');
  const resetButton = element('reset-image-edits');
  const downloadEditedButton = element('download-edited-image');
  const useEditedButton = element('use-edited-image');
  const sliders = {
    brightness: element('image-brightness'),
    contrast: element('image-contrast'),
    saturation: element('image-saturation'),
  };

  let reference = null;
  let generated = null;
  let localImage = null;
  let rotation = 0;

  function setStatus(node, message, error = false) {
    node.textContent = message;
    node.classList.toggle('error', error);
  }

  function clearGenerated() {
    generated = null;
    generatedImage.classList.add('hidden');
    generatedImage.removeAttribute('src');
    generatedActions.classList.add('hidden');
    generatedDownload.removeAttribute('href');
  }

  function open() {
    studio.classList.remove('hidden');
  }

  function close() {
    studio.classList.add('hidden');
  }

  function selectTab(name) {
    const tabs = [
      ['ai', aiTab, aiPanel],
      ['local', localTab, localPanel],
      ['avatar', avatarTab, avatarPanel],
    ];
    for (const [key, tab, panel] of tabs) {
      const active = key === name;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
      panel.classList.toggle('hidden', !active);
    }
  }

  function renderLocal() {
    if (!localImage) return;
    const maxDimension = 1600;
    const scale = Math.min(1, maxDimension / Math.max(localImage.naturalWidth, localImage.naturalHeight));
    const width = Math.max(1, Math.round(localImage.naturalWidth * scale));
    const height = Math.max(1, Math.round(localImage.naturalHeight * scale));
    const swapped = rotation % 180 !== 0;
    localCanvas.width = swapped ? height : width;
    localCanvas.height = swapped ? width : height;
    const context = localCanvas.getContext('2d');
    context.clearRect(0, 0, localCanvas.width, localCanvas.height);
    context.save();
    context.translate(localCanvas.width / 2, localCanvas.height / 2);
    context.rotate((rotation * Math.PI) / 180);
    context.filter = `brightness(${sliders.brightness.value}) contrast(${sliders.contrast.value}) saturate(${sliders.saturation.value})`;
    context.drawImage(localImage, -width / 2, -height / 2, width, height);
    context.restore();
  }

  aiTab.addEventListener('click', () => selectTab('ai'));
  localTab.addEventListener('click', () => selectTab('local'));
  avatarTab.addEventListener('click', () => selectTab('avatar'));
  closeButton.addEventListener('click', close);

  referenceButton.addEventListener('click', () => referenceInput.click());
  referenceInput.addEventListener('change', async () => {
    const file = referenceInput.files[0];
    referenceInput.value = '';
    if (!file) return;
    try {
      validateImage(file, true);
      const dataUrl = await readAsDataUrl(file);
      reference = { data: dataUrl.split(',')[1], mimeType: file.type };
      referencePreviewImg.src = dataUrl;
      referencePreview.classList.remove('hidden');
      setStatus(imageStatus, 'Reference image ready. Add a prompt and create or edit.');
    } catch (error) {
      setStatus(imageStatus, error.message, true);
    }
  });

  removeReferenceButton.addEventListener('click', () => {
    reference = null;
    referencePreview.classList.add('hidden');
    referencePreviewImg.removeAttribute('src');
  });

  generateButton.addEventListener('click', async () => {
    const prompt = promptInput.value.trim();
    if (!prompt) {
      setStatus(imageStatus, 'Describe the image you want to create or change.', true);
      return;
    }
    clearGenerated();
    generateButton.disabled = true;
    setStatus(imageStatus, 'Creating image…');
    try {
      const response = await fetch('api/images', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, ...(reference ? { image: reference } : {}) }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data) {
        throw new Error(data?.error || 'AI image creation is unavailable on this static link. Use the Node server with IMAGE_API_KEY configured.');
      }
      if (!data.image?.data) throw new Error(data.error || 'Google did not return an image. Check IMAGE_MODEL access.');
      generated = data.image;
      const dataUrl = `data:${generated.mimeType};base64,${generated.data}`;
      generatedImage.src = dataUrl;
      generatedImage.classList.remove('hidden');
      generatedDownload.href = dataUrl;
      generatedDownload.download = 'lexi-ai-image.png';
      generatedActions.classList.remove('hidden');
      setStatus(imageStatus, data.text || 'Image ready.');
    } catch (error) {
      setStatus(imageStatus, error.message || 'Image creation failed.', true);
    } finally {
      generateButton.disabled = false;
    }
  });

  useGeneratedButton.addEventListener('click', () => {
    if (!generated) return;
    const blob = base64ToBlob(generated.data, generated.mimeType);
    const extension = generated.mimeType === 'image/jpeg' ? 'jpg' : 'png';
    onUseImage(new File([blob], `lexi-ai-image.${extension}`, { type: generated.mimeType }));
    close();
  });

  localUploadButton.addEventListener('click', () => localInput.click());
  attachExistingButton.addEventListener('click', () => {
    close();
    onAttachExisting();
  });
  localInput.addEventListener('change', async () => {
    const file = localInput.files[0];
    localInput.value = '';
    if (!file) return;
    try {
      validateImage(file);
      const dataUrl = await readAsDataUrl(file);
      localImage = await loadImage(dataUrl);
      rotation = 0;
      for (const slider of Object.values(sliders)) slider.value = '1';
      localCanvas.classList.remove('hidden');
      localControls.classList.remove('hidden');
      renderLocal();
      setStatus(localStatus, file.name);
    } catch (error) {
      setStatus(localStatus, error.message, true);
    }
  });

  rotateLeftButton.addEventListener('click', () => {
    rotation = (rotation - 90 + 360) % 360;
    renderLocal();
  });
  rotateRightButton.addEventListener('click', () => {
    rotation = (rotation + 90) % 360;
    renderLocal();
  });
  for (const slider of Object.values(sliders)) slider.addEventListener('input', renderLocal);

  resetButton.addEventListener('click', () => {
    rotation = 0;
    for (const slider of Object.values(sliders)) slider.value = '1';
    renderLocal();
  });

  downloadEditedButton.addEventListener('click', async () => {
    if (!localImage) return;
    try {
      const blob = await canvasToBlob(localCanvas);
      downloadBlob(blob, 'lexi-edited.png');
    } catch (error) {
      setStatus(localStatus, error.message, true);
    }
  });

  useEditedButton.addEventListener('click', async () => {
    if (!localImage) return;
    try {
      const blob = await canvasToBlob(localCanvas);
      onUseImage(new File([blob], 'lexi-edited.png', { type: 'image/png' }));
      close();
    } catch (error) {
      setStatus(localStatus, error.message, true);
    }
  });

  return { open, close };
}
