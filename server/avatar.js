import { readFile } from 'node:fs/promises';

const API_BASE = 'https://api.liveavatar.com';
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const EMOTIONS = new Set(['friendly', 'curious', 'excited', 'serious', 'disinterested', 'sad']);

function httpError(message, status = 502) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function unwrap(data) {
  return data?.data ?? data;
}

async function request(apiKey, path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: { 'X-API-KEY': apiKey, ...(options.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = Array.isArray(data?.detail)
      ? data.detail.map((item) => item?.msg).filter(Boolean).join(' ')
      : '';
    const message = detail || data?.message || data?.error || `LiveAvatar request failed with status ${response.status}`;
    throw httpError(message, response.status >= 400 && response.status < 500 ? response.status : 502);
  }
  return data;
}

export function imageDimensions(buffer) {
  if (buffer.length < 24) throw httpError('The image file is too small.', 400);
  if (buffer.readUInt32BE(0) === 0x89504e47) {
    return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = buffer[offset + 1];
      if (marker === 0xff) {
        offset += 1;
        continue;
      }
      if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        offset += 2;
        continue;
      }
      const length = buffer.readUInt16BE(offset + 2);
      if (length < 2) break;
      const isStartOfFrame = (marker >= 0xc0 && marker <= 0xc3)
        || (marker >= 0xc5 && marker <= 0xc7)
        || (marker >= 0xc9 && marker <= 0xcb)
        || (marker >= 0xcd && marker <= 0xcf);
      if (isStartOfFrame) {
        return { height: buffer.readUInt16BE(offset + 5), width: buffer.readUInt16BE(offset + 7) };
      }
      offset += 2 + length;
    }
  }
  throw httpError('Use a valid JPEG or PNG image.', 400);
}

function validateImage(image) {
  if (!image || !['image/jpeg', 'image/png'].includes(image.mimeType) || typeof image.data !== 'string') {
    throw httpError('Choose a JPEG or PNG full-body photo.', 400);
  }
  const buffer = Buffer.from(image.data, 'base64');
  if (!buffer.length || buffer.length > MAX_IMAGE_BYTES) {
    throw httpError('Avatar photos must be smaller than 8 MB.', 400);
  }
  const { width, height } = imageDimensions(buffer);
  const ratio = width / height;
  const validRatio = Math.abs(ratio - 9 / 16) < 0.01 || Math.abs(ratio - 16 / 9) < 0.01;
  if (!validRatio) {
    throw httpError('Avatar photos must have an exact 9:16 or 16:9 aspect ratio.', 400);
  }
  if (Math.min(width, height) < 1080) {
    throw httpError('Avatar photos must be at least 1080px on the short side.', 400);
  }
  return { buffer, width, height };
}

async function createContext(apiKey) {
  const personality = JSON.parse(await readFile(new URL('../public/config/lexi-personality.json', import.meta.url), 'utf8'));
  const result = await request(apiKey, '/v1/contexts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'LEXI-AI',
      prompt: personality.systemInstruction,
      opening_text: "Hi, I'm LEXI. How can I help you?",
      links: [],
    }),
  });
  const context = unwrap(result);
  if (!context?.id) throw httpError('LiveAvatar did not return a context ID.');
  return context;
}

async function selectVoice(apiKey, voiceId) {
  if (voiceId) return { id: voiceId, name: voiceId };
  const result = await request(apiKey, '/v1/voices?page=1&page_size=100&voice_type=public');
  const voices = unwrap(result)?.results || [];
  const voice = voices.find((item) => item.gender === 'female') || voices[0];
  if (!voice?.id) throw httpError('No LiveAvatar voices are available on this plan.');
  return voice;
}

async function createImageAvatar(apiKey, image, emotion) {
  const { buffer } = validateImage(image);
  const form = new FormData();
  const extension = image.mimeType === 'image/png' ? 'png' : 'jpg';
  form.append('file', new Blob([buffer], { type: image.mimeType }), `lexi-avatar.${extension}`);
  form.append('resolution', '720');
  form.append('emotion', emotion);
  const result = await request(apiKey, '/v1-alpha/avatars/image', { method: 'POST', body: form });
  const avatar = unwrap(result);
  if (!avatar?.id) throw httpError('LiveAvatar did not return an avatar ID.');
  return avatar;
}

async function waitForAvatar(apiKey, avatarId) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const result = await request(apiKey, `/v1/avatars/${encodeURIComponent(avatarId)}`);
    const avatar = unwrap(result);
    if (avatar?.status === 'ACTIVE') return avatar;
    if (['FAILED', 'ERROR', 'DELETED'].includes(avatar?.status)) {
      throw httpError(avatar.error_message || 'LiveAvatar could not create the avatar.');
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw httpError('Avatar creation timed out. Check your LiveAvatar plan and try again.');
}

async function setDefaultVoice(apiKey, avatarId, voiceId) {
  await request(apiKey, `/v1/avatars/${encodeURIComponent(avatarId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ default_voice_id: voiceId }),
  });
}

async function createEmbed(apiKey, avatarId, contextId) {
  const result = await request(apiKey, '/v2/embeddings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ avatar_id: avatarId, context_id: contextId, is_sandbox: false }),
  });
  const embed = unwrap(result);
  const embedUrl = embed?.url;
  if (!embedUrl) throw httpError('LiveAvatar did not return an embed URL.');
  const parsed = new URL(embedUrl);
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'embed.liveavatar.com') {
    throw httpError('LiveAvatar returned an invalid embed URL.');
  }
  return embedUrl;
}

export function avatarConfigured(apiKey) {
  return Boolean(apiKey);
}

export async function setupAvatar({ image, emotion = 'friendly', apiKey, voiceId = '', contextId = '' }) {
  if (!apiKey) {
    throw httpError('LIVEAVATAR_API_KEY is not configured on the server. Add it to .env and restart the server.', 503);
  }
  if (!EMOTIONS.has(emotion)) throw httpError('Choose a valid avatar emotion.', 400);
  validateImage(image);
  const [context, voice] = await Promise.all([
    contextId ? Promise.resolve({ id: contextId }) : createContext(apiKey),
    selectVoice(apiKey, voiceId),
  ]);
  const created = await createImageAvatar(apiKey, image, emotion);
  const avatar = await waitForAvatar(apiKey, created.id);
  await setDefaultVoice(apiKey, avatar.id, voice.id);
  const embedUrl = await createEmbed(apiKey, avatar.id, context.id);
  return {
    embedUrl,
    avatarId: avatar.id,
    contextId: context.id,
    voiceId: voice.id,
    voiceName: voice.name,
    emotion,
  };
}
