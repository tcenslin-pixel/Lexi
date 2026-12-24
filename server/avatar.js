const API_BASE = 'https://api.heygen.com';
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_MOTION_PROMPT = 500;
const MAX_SCRIPT = 2000;
const DEFAULT_MOTION_PROMPT = 'Turn your head gently from left to right while speaking, blink naturally, and use small hand gestures.';
const DEFAULT_SCRIPT = "Hi, I'm LEXI. How can I help you?";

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
    headers: { 'x-api-key': apiKey, ...(options.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data?.error?.message
      || data?.message
      || (typeof data?.error === 'string' ? data.error : '')
      || `HeyGen request failed with status ${response.status}`;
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
    throw httpError('Choose a JPEG or PNG portrait photo.', 400);
  }
  const buffer = Buffer.from(image.data, 'base64');
  if (!buffer.length || buffer.length > MAX_IMAGE_BYTES) {
    throw httpError('Avatar photos must be smaller than 8 MB.', 400);
  }
  const { width, height } = imageDimensions(buffer);
  if (!width || !height) throw httpError('The image dimensions could not be read.', 400);
  return { buffer, width, height, mimeType: image.mimeType };
}

function voiceList(result) {
  const data = unwrap(result);
  const voices = Array.isArray(data) ? data : data?.voices || data?.results || data?.items || [];
  return voices
    .map((voice) => ({
      id: voice?.voice_id || voice?.id,
      name: voice?.name || voice?.voice_id || voice?.id,
      gender: voice?.gender,
      status: voice?.status,
    }))
    .filter((voice) => voice.id);
}

export async function listVoices(apiKey) {
  if (!apiKey) {
    throw httpError('HEYGEN_API_KEY is not configured on the server. Add it to .env and restart the server.', 503);
  }
  const result = await request(apiKey, '/v3/models/audio/voices?type=public');
  return voiceList(result);
}

async function selectVoice(apiKey, voiceId) {
  if (voiceId) return { id: voiceId, name: voiceId };
  const voices = await listVoices(apiKey);
  const active = voices.filter((voice) => !voice.status || voice.status === 'ACTIVE');
  const voice = active.find((item) => item.gender === 'female') || active[0] || voices[0];
  if (!voice) throw httpError('No HeyGen voices are available on this account.');
  return voice;
}

async function uploadAsset(apiKey, image) {
  const form = new FormData();
  const extension = image.mimeType === 'image/png' ? 'png' : 'jpg';
  form.append('file', new Blob([image.buffer], { type: image.mimeType }), `lexi-portrait.${extension}`);
  const result = await request(apiKey, '/v3/assets', { method: 'POST', body: form });
  const data = unwrap(result);
  const assetId = data?.asset_id || data?.asset?.asset_id || result?.asset_id;
  if (!assetId) throw httpError('HeyGen did not return an asset ID.');
  return assetId;
}

async function createPhotoAvatar(apiKey, assetId) {
  const result = await request(apiKey, '/v3/avatars', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'photo',
      name: 'LEXI-AI',
      file: { type: 'asset_id', asset_id: assetId },
    }),
  });
  const data = unwrap(result);
  const avatar = data?.avatar_item || data?.avatar || data;
  const avatarId = avatar?.id || avatar?.avatar_id || data?.avatar_id || result?.avatar_item?.id;
  if (!avatarId) throw httpError('HeyGen did not return a photo avatar ID.');
  return avatarId;
}

async function createVideo(apiKey, avatarId, voiceId, script, motionPrompt) {
  const result = await request(apiKey, '/v3/videos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'avatar',
      avatar_id: avatarId,
      engine: { type: 'heygen-avatar-6' },
      script,
      voice_id: voiceId,
      title: 'LEXI-AI Photo Avatar',
      resolution: '1080p',
      aspect_ratio: 'auto',
      motion_prompt: motionPrompt,
    }),
  });
  const data = unwrap(result);
  const videoId = data?.video_id || data?.id || result?.video_id || result?.id;
  if (!videoId) throw httpError('HeyGen did not return a video ID.');
  return videoId;
}

function validVideoUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') throw new Error('insecure');
    return url.toString();
  } catch {
    throw httpError('HeyGen returned an invalid video URL.');
  }
}

async function waitForVideo(apiKey, videoId) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const result = await request(apiKey, `/v3/videos/${encodeURIComponent(videoId)}`);
    const data = unwrap(result);
    const status = data?.status || result?.status;
    if (status === 'completed' || status === 'complete') {
      const videoUrl = data?.video_url || data?.video?.video_url || result?.video_url;
      if (!videoUrl) throw httpError('HeyGen completed the video without returning a video URL.');
      return validVideoUrl(videoUrl);
    }
    if (['failed', 'cancelled', 'canceled'].includes(status)) {
      throw httpError(data?.failure_message || data?.error?.message || data?.message || 'HeyGen video generation failed.');
    }
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
  throw httpError('HeyGen video generation timed out. Please try again.');
}

export function avatarConfigured(apiKey) {
  return Boolean(apiKey);
}

export async function setupAvatar({ image, script = DEFAULT_SCRIPT, motionPrompt = DEFAULT_MOTION_PROMPT, apiKey, voiceId = '' }) {
  if (!apiKey) {
    throw httpError('HEYGEN_API_KEY is not configured on the server. Add it to .env and restart the server.', 503);
  }
  const cleanScript = typeof script === 'string' && script.trim() ? script.trim() : DEFAULT_SCRIPT;
  const cleanMotionPrompt = typeof motionPrompt === 'string' && motionPrompt.trim()
    ? motionPrompt.trim()
    : DEFAULT_MOTION_PROMPT;
  if (cleanScript.length > MAX_SCRIPT) throw httpError(`Script must be ${MAX_SCRIPT} characters or fewer.`, 400);
  if (cleanMotionPrompt.length > MAX_MOTION_PROMPT) {
    throw httpError(`Motion prompt must be ${MAX_MOTION_PROMPT} characters or fewer.`, 400);
  }
  const validatedImage = validateImage(image);
  const voice = await selectVoice(apiKey, voiceId);
  const assetId = await uploadAsset(apiKey, validatedImage);
  const avatarId = await createPhotoAvatar(apiKey, assetId);
  const videoId = await createVideo(apiKey, avatarId, voice.id, cleanScript, cleanMotionPrompt);
  const videoUrl = await waitForVideo(apiKey, videoId);
  return {
    videoUrl,
    videoId,
    avatarId,
    voiceId: voice.id,
    voiceName: voice.name,
    script: cleanScript,
    motionPrompt: cleanMotionPrompt,
  };
}
