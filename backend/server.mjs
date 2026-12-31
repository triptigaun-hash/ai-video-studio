import { timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";

const port = Number(process.env.PORT || 8787);
const allowedOrigins = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const maxBodyBytes = 32 * 1024;
const generationCounts = new Map();
const rateWindowMs = 60 * 60 * 1000;
const maxGenerationsPerHour = 8;

function json(response, status, value, headers = {}) {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    ...headers
  });
  response.end(JSON.stringify(value));
}

function applyCors(request, response) {
  const origin = request.headers.origin;
  if (!origin) return true;
  if (!allowedOrigins.includes(origin)) {
    json(response, 403, { error: "This website origin is not allowed." });
    return false;
  }
  response.setHeader("access-control-allow-origin", origin);
  response.setHeader("vary", "Origin");
  response.setHeader("access-control-allow-methods", "GET, POST, OPTIONS");
  response.setHeader("access-control-allow-headers", "authorization, content-type");
  return true;
}

function hasValidAccessToken(request) {
  const expected = process.env.APP_ACCESS_TOKEN || "";
  const supplied = (request.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!expected || !supplied) return false;
  const expectedBytes = Buffer.from(expected);
  const suppliedBytes = Buffer.from(supplied);
  return expectedBytes.length === suppliedBytes.length
    && timingSafeEqual(expectedBytes, suppliedBytes);
}

async function readJson(request) {
  const chunks = [];
  let total = 0;
  for await (const chunk of request) {
    total += chunk.length;
    if (total > maxBodyBytes) {
      throw Object.assign(new Error("Request body is too large."), { status: 413 });
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw Object.assign(new Error("Request body must be valid JSON."), { status: 400 });
  }
}

function consumeGenerationQuota(request) {
  const address = request.socket.remoteAddress || "unknown";
  const now = Date.now();
  const entry = generationCounts.get(address);
  if (!entry || now - entry.startedAt >= rateWindowMs) {
    generationCounts.set(address, { startedAt: now, count: 1 });
    return true;
  }
  if (entry.count >= maxGenerationsPerHour) return false;
  entry.count += 1;
  return true;
}

function normalizePrediction(prediction) {
  const rawOutput = prediction.output;
  const outputs = Array.isArray(rawOutput)
    ? rawOutput.filter((item) => typeof item === "string")
    : typeof rawOutput === "string" ? [rawOutput] : [];
  return {
    id: prediction.id,
    status: prediction.status,
    error: prediction.error || null,
    videoUrls: outputs
  };
}

async function replicateRequest(path, options = {}) {
  const token = process.env.REPLICATE_API_TOKEN;
  if (!token) throw Object.assign(new Error("The video provider is not configured."), { status: 503 });
  const response = await fetch(`https://api.replicate.com/v1${path}`, {
    ...options,
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      ...(options.headers || {})
    },
    signal: AbortSignal.timeout(60000)
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const message = payload?.detail || payload?.title || `Video provider returned HTTP ${response.status}.`;
    throw Object.assign(new Error(String(message).slice(0, 500)), { status: response.status >= 500 ? 502 : 400 });
  }
  return payload;
}

function cinematicPrompt(prompt, direction, aspectRatio) {
  const visualDirection = direction || "Cinematic 3D animation";
  return [
    visualDirection,
    "High-end cinematic composition, detailed production design, expressive lighting, deliberate camera movement, coherent motion, rich depth and atmosphere.",
    `Compose for a ${aspectRatio} aspect ratio.`,
    "Create a visually compelling short video from this story or scene:",
    prompt.trim()
  ].join("\n\n");
}

async function route(request, response) {
  if (!applyCors(request, response)) return;
  if (request.method === "OPTIONS") {
    response.writeHead(204);
    response.end();
    return;
  }

  const url = new URL(request.url || "/", "http://localhost");
  if (url.pathname === "/api/health" && request.method === "GET") {
    json(response, 200, {
      ready: Boolean(process.env.REPLICATE_API_TOKEN && process.env.REPLICATE_MODEL && process.env.APP_ACCESS_TOKEN)
    });
    return;
  }

  if (!url.pathname.startsWith("/api/")) {
    json(response, 404, { error: "Not found." });
    return;
  }

  if (!hasValidAccessToken(request)) {
    json(response, 401, { error: "Enter the app access code to use video generation." });
    return;
  }

  if (url.pathname === "/api/generations" && request.method === "POST") {
    const body = await readJson(request);
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    const direction = typeof body.direction === "string" ? body.direction.trim() : "";
    const aspectRatio = typeof body.aspectRatio === "string" ? body.aspectRatio : "16:9";
    if (prompt.length < 8 || prompt.length > 6000) {
      json(response, 400, { error: "Prompt must be between 8 and 6000 characters." });
      return;
    }
    if (direction.length > 160) {
      json(response, 400, { error: "Visual direction must be 160 characters or fewer." });
      return;
    }
    if (!["16:9", "9:16", "1:1"].includes(aspectRatio)) {
      json(response, 400, { error: "Choose a supported aspect ratio." });
      return;
    }

    const model = process.env.REPLICATE_MODEL || "";
    if (!/^[\w.-]+\/[\w.-]+$/.test(model)) {
      json(response, 503, { error: "Set REPLICATE_MODEL to a Replicate model slug (owner/name)." });
      return;
    }
    if (!consumeGenerationQuota(request)) {
      json(response, 429, { error: "Generation limit reached for this hour. Try again later." });
      return;
    }
    const prediction = await replicateRequest(`/models/${model}/predictions`, {
      method: "POST",
      headers: { prefer: "wait=1" },
      body: JSON.stringify({ input: { prompt: cinematicPrompt(prompt, direction, aspectRatio) } })
    });
    json(response, 202, normalizePrediction(prediction));
    return;
  }

  const match = url.pathname.match(/^\/api\/generations\/([a-zA-Z0-9-]+)$/);
  if (match && request.method === "GET") {
    const prediction = await replicateRequest(`/predictions/${match[1]}`);
    json(response, 200, normalizePrediction(prediction));
    return;
  }
  json(response, 404, { error: "Not found." });
}

createServer((request, response) => {
  route(request, response).catch((error) => {
    const status = Number.isInteger(error.status) ? error.status : 500;
    if (status >= 500) console.error(error);
    json(response, status, { error: error.message || "Unexpected server error." });
  });
}).listen(port, "0.0.0.0", () => {
  console.log(`AI Video Studio API listening on ${port}`);
});
