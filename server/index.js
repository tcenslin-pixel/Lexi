import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const publicDir = path.join(rootDir, 'public');

const envPath = path.join(rootDir, '.env');
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (match && process.env[match[1]] === undefined) {
      process.env[match[1]] = match[2].trim().replace(/^(["'])(.*)\1$/, '$2');
    }
  }
}

const PORT = Number(process.env.PORT || 3000);
const API_KEY = process.env.GEMINI_API_KEY || '';
const MODEL = process.env.GEMINI_LIVE_MODEL || 'gemini-4-live';
const RESPONSE_MODALITIES = (process.env.GEMINI_RESPONSE_MODALITIES || 'AUDIO,TEXT')
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);
const DEFAULT_VOICE = process.env.GEMINI_VOICE || 'Kore';
const WEBSOCKET_URL =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

async function createEphemeralToken() {
  const expireTime = new Date(Date.now() + 30 * 60 * 1000).toISOString();
  const newSessionExpireTime = new Date(Date.now() + 60 * 1000).toISOString();
  const response = await fetch('https://generativelanguage.googleapis.com/v1beta/auth_tokens', {
    method: 'POST',
    headers: {
      'x-goog-api-key': API_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ uses: 1, expireTime, newSessionExpireTime }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error?.message || `Gemini API request failed with status ${response.status}`);
  }
  const tokenName = data?.token?.name || data?.name;
  if (!tokenName) {
    throw new Error('Gemini did not return an ephemeral token.');
  }
  return { name: tokenName, expireTime: data?.token?.expireTime || data?.expireTime || expireTime };
}

async function serveStatic(res, pathname) {
  const requested = pathname === '/' ? '/index.html' : pathname;
  const filePath = path.join(publicDir, path.normalize(requested));
  if (!filePath.startsWith(publicDir)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Forbidden');
    return;
  }
  try {
    const data = await readFile(filePath);
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[path.extname(filePath)] || 'application/octet-stream',
      'Cache-Control': 'no-cache',
    });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not found');
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname === '/api/health') {
      return sendJson(res, 200, { ok: true });
    }
    if (url.pathname === '/api/config') {
      return sendJson(res, 200, { configured: Boolean(API_KEY), model: MODEL });
    }
    if (url.pathname === '/api/personality') {
      const raw = await readFile(path.join(publicDir, 'config', 'lexi-personality.json'), 'utf8');
      return sendJson(res, 200, JSON.parse(raw));
    }
    if (url.pathname === '/api/session' && req.method === 'POST') {
      if (!API_KEY) {
        return sendJson(res, 503, {
          error: 'GEMINI_API_KEY is not configured on the server. Add it to .env and restart the server.',
        });
      }
      const token = await createEphemeralToken();
      return sendJson(res, 200, {
        token: token.name,
        expireTime: token.expireTime,
        model: MODEL,
        responseModalities: RESPONSE_MODALITIES,
        defaultVoice: DEFAULT_VOICE,
        websocketUrl: WEBSOCKET_URL,
      });
    }
    if (url.pathname.startsWith('/api/')) {
      return sendJson(res, 404, { error: 'Not found' });
    }
    return await serveStatic(res, url.pathname);
  } catch (error) {
    return sendJson(res, 500, { error: error.message });
  }
});

server.listen(PORT, () => {
  console.log(`LEXI-AI server running at http://localhost:${PORT}`);
  console.log(API_KEY ? 'Gemini API key detected.' : 'Warning: GEMINI_API_KEY is not set. Add it to .env.');
});
