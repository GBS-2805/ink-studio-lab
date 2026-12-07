var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// server.ts
var import_express = __toESM(require("express"), 1);
var import_http = __toESM(require("http"), 1);
var import_path = __toESM(require("path"), 1);
var import_fs = __toESM(require("fs"), 1);
var import_vite = require("vite");
var import_genai = require("@google/genai");
var import_ws = require("ws");
function isAllowedWsOrigin(req) {
  const origin = req?.headers?.origin;
  if (!origin || typeof origin !== "string") return false;
  try {
    const parsed = new URL(origin);
    const h = parsed.hostname.toLowerCase();
    const appUrl = (process.env.APP_URL || "").trim();
    if (appUrl) {
      try {
        if (parsed.origin === new URL(appUrl).origin) return true;
      } catch {
      }
    }
    const xfh = String(req?.headers?.["x-forwarded-host"] || "").split(",")[0].trim().toLowerCase();
    if (xfh && parsed.host.toLowerCase() === xfh) return true;
    const isCloudRun = Boolean(process.env.K_SERVICE || appUrl);
    if (!isCloudRun && (h === "localhost" || h === "127.0.0.1")) return true;
    if (!isCloudRun) {
      const hostHeader = String(req?.headers?.host || "").split(",")[0].trim().toLowerCase();
      if (hostHeader && parsed.host.toLowerCase() === hostHeader) return true;
    }
    return h === "ai.studio" || h.endsWith(".ai.studio") || h === "aistudio.google.com";
  } catch {
    return false;
  }
}
var BoundedMap = class extends Map {
  constructor(maxEntries) {
    super();
    this.maxEntries = maxEntries;
  }
  set(key, value) {
    if (this.has(key)) {
      this.delete(key);
    } else if (this.size >= this.maxEntries) {
      const oldest = this.keys().next().value;
      if (oldest !== void 0) this.delete(oldest);
    }
    return super.set(key, value);
  }
};
function stripHttpOptions(val) {
  if (!val || typeof val !== "object") return val;
  if (Array.isArray(val)) return val.map(stripHttpOptions);
  const out = {};
  for (const [k, v] of Object.entries(val)) {
    if (k === "httpOptions" || k === "http_options" || k === "__proto__" || k === "constructor" || k === "prototype" || k === "cachedContent" || k === "cached_content" || k === "fileSearch" || k === "file_search" || k === "corpora" || k === "semanticRetriever" || k === "semantic_retriever") continue;
    if ((k === "fileData" || k === "file_data") && v && typeof v === "object") {
      const rawU = v.fileUri ?? v.file_uri;
      const u = typeof rawU === "string" ? rawU.trim() : "";
      if (!/^https:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\//i.test(u)) continue;
    }
    out[k] = stripHttpOptions(v);
  }
  return out;
}
var LIVE_MODEL_RE = /^(?!.*\.\.)(?:models\/)?(?:gemini-|lyria-)[a-zA-Z0-9._-]{1,64}$/;
function safeLiveModel(model, fallback) {
  if (typeof model !== "string" || !model) return fallback;
  if (!LIVE_MODEL_RE.test(model)) throw new Error("Invalid model name.");
  return model;
}
var MODEL_UPGRADES = {
  "gemini-2.5-flash": "gemini-3-flash-preview",
  "gemini-2.5-pro": "gemini-3.1-pro-preview",
  "gemini-3-pro-preview": "gemini-3.1-pro-preview",
  "gemini-2.0-flash": "gemini-3-flash-preview",
  "gemini-2.0-flash-exp": "gemini-3-flash-preview",
  "gemini-3.5-flash": "gemini-2.5-flash-lite",
  "gemini-2.5-flash-preview-native-audio-dialog": "gemini-2.5-flash-native-audio-preview-12-2025",
  "gemini-2.5-flash-exp-native-audio-thinking-dialog": "gemini-2.5-flash-native-audio-preview-12-2025"
};
var ALLOWED_MODEL_RE = /^(?!.*\.\.)(?:models\/)?(?:gemini-|imagen-|veo-|lyria-|learnlm-|text-embedding-|gemini-embedding-)[a-zA-Z0-9._-]+$/;
function resolveModel(model) {
  const candidate = !model ? "gemini-3-flash-preview" : MODEL_UPGRADES[model] || model;
  if (!ALLOWED_MODEL_RE.test(candidate)) {
    throw new Error(`Disallowed model: ${candidate}`);
  }
  return candidate;
}
function serializeGenerateContentResponse(r) {
  return {
    candidates: r?.candidates,
    promptFeedback: r?.promptFeedback,
    usageMetadata: r?.usageMetadata,
    modelVersion: r?.modelVersion,
    responseId: r?.responseId,
    text: r?.text,
    functionCalls: r?.functionCalls,
    data: r?.data,
    executableCode: r?.executableCode,
    codeExecutionResult: r?.codeExecutionResult
  };
}
var chats = new BoundedMap(200);
var videoOps = new BoundedMap(100);
function getClientKey(req) {
  const raw = req?.headers?.["x-client-id"];
  if (typeof raw === "string" && /^[a-zA-Z0-9_-]{8,128}$/.test(raw.trim())) {
    return `cid:${raw.trim()}`;
  }
  const xffParts = String(req?.headers?.["x-forwarded-for"] || "").split(",").map((s) => s.trim()).filter(Boolean);
  const xff = xffParts.length >= 2 ? xffParts[xffParts.length - 2] : xffParts[0] || "";
  return `ip:${xff || req?.ip || req?.socket?.remoteAddress || "unknown"}`;
}
async function startServer() {
  const app = (0, import_express.default)();
  app.set("trust proxy", 2);
  const server = import_http.default.createServer(app);
  const PORT = Number(process.env.PORT) || 3e3;
  app.use(import_express.default.json({ limit: "50mb" }));
  app.use(import_express.default.urlencoded({ limit: "50mb", extended: true }));
  app.use((req, _res, next) => {
    if (req.body && typeof req.body === "object") {
      req.body = stripHttpOptions(req.body);
    }
    next();
  });
  for (const dir of ["examples", "assets", "public"]) {
    const dirPath = import_path.default.join(process.cwd(), dir);
    if (import_fs.default.existsSync(dirPath)) {
      app.use(`/${dir}`, import_express.default.static(dirPath));
    }
  }
  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok", hasKey: Boolean(process.env.GEMINI_API_KEY || process.env.API_KEY) });
  });
  app.post("/api/generate-content", async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
      if (!apiKey) {
        return res.status(503).json({
          error: "API key is not configured. Please add your GEMINI_API_KEY in Settings > Secrets."
        });
      }
      const ai = new import_genai.GoogleGenAI({ apiKey });
      const params = { ...req.body, model: resolveModel(req.body?.model) };
      const response = await ai.models.generateContent(params);
      return res.json(serializeGenerateContentResponse(response));
    } catch (error) {
      console.error("[Backend] /api/generate-content error:", error);
      return res.status(500).json({ error: error.message || "Failed to generate content." });
    }
  });
  app.post("/api/generate-content-stream", async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
      if (!apiKey) {
        return res.status(503).json({
          error: "API key is not configured. Please add your GEMINI_API_KEY in Settings > Secrets."
        });
      }
      const ai = new import_genai.GoogleGenAI({ apiKey });
      const params = { ...req.body, model: resolveModel(req.body?.model) };
      const stream = await ai.models.generateContentStream(params);
      res.setHeader("Content-Type", "application/x-ndjson");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");
      for await (const chunk of stream) {
        res.write(JSON.stringify(serializeGenerateContentResponse(chunk)) + "\n");
      }
      res.end();
    } catch (error) {
      console.error("[Backend] /api/generate-content-stream error:", error);
      if (!res.headersSent) {
        return res.status(500).json({ error: error.message || "Failed to stream content." });
      }
      res.end();
    }
  });
  app.post("/api/chat-message", async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
      if (!apiKey) {
        return res.status(503).json({
          error: "API key is not configured. Please add your GEMINI_API_KEY in Settings > Secrets."
        });
      }
      const { sessionId, model, config, history, message, msgConfig } = req.body || {};
      const ai = new import_genai.GoogleGenAI({ apiKey });
      const chatKey = sessionId ? `${getClientKey(req)}:${String(sessionId).slice(0, 128)}` : "";
      let chat = chatKey ? chats.get(chatKey) : void 0;
      if (!chat) {
        chat = ai.chats.create({
          model: resolveModel(model),
          config,
          history
        });
        if (chatKey) chats.set(chatKey, chat);
      }
      const response = await chat.sendMessage({ message, config: msgConfig });
      return res.json(serializeGenerateContentResponse(response));
    } catch (error) {
      console.error("[Backend] /api/chat-message error:", error);
      return res.status(500).json({ error: error.message || "Failed to send chat message." });
    }
  });
  app.post("/api/chat-stream", async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
      if (!apiKey) {
        return res.status(503).json({
          error: "API key is not configured. Please add your GEMINI_API_KEY in Settings > Secrets."
        });
      }
      const { sessionId, model, config, history, message, msgConfig } = req.body || {};
      const ai = new import_genai.GoogleGenAI({ apiKey });
      const chatKey = sessionId ? `${getClientKey(req)}:${String(sessionId).slice(0, 128)}` : "";
      let chat = chatKey ? chats.get(chatKey) : void 0;
      if (!chat) {
        chat = ai.chats.create({
          model: resolveModel(model),
          config,
          history
        });
        if (chatKey) chats.set(chatKey, chat);
      }
      const stream = await chat.sendMessageStream({ message, config: msgConfig });
      res.setHeader("Content-Type", "application/x-ndjson");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");
      for await (const chunk of stream) {
        res.write(JSON.stringify(serializeGenerateContentResponse(chunk)) + "\n");
      }
      res.end();
    } catch (error) {
      console.error("[Backend] /api/chat-stream error:", error);
      if (!res.headersSent) {
        return res.status(500).json({ error: error.message || "Failed to stream chat message." });
      }
      res.end();
    }
  });
  app.post("/api/embed-content", async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
      if (!apiKey) {
        return res.status(503).json({
          error: "API key is not configured. Please add your GEMINI_API_KEY in Settings > Secrets."
        });
      }
      const ai = new import_genai.GoogleGenAI({ apiKey });
      const response = await ai.models.embedContent({ ...req.body, model: resolveModel(req.body?.model || "gemini-embedding-2-preview") });
      return res.json(response);
    } catch (error) {
      console.error("[Backend] /api/embed-content error:", error);
      return res.status(500).json({ error: error.message || "Failed to embed content." });
    }
  });
  app.post("/api/generate-images", async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
      if (!apiKey) {
        return res.status(503).json({
          error: "API key is not configured. Please add your GEMINI_API_KEY in Settings > Secrets."
        });
      }
      const ai = new import_genai.GoogleGenAI({ apiKey });
      const resolvedImgModel = resolveModel(req.body?.model || "imagen-3.0-generate-002");
      try {
        const response = await ai.models.generateImages({ ...req.body, model: resolvedImgModel });
        return res.json(response);
      } catch (imgErr) {
        console.warn("[Backend] generateImages failed, falling back to gemini-2.5-flash-image:", imgErr?.message);
        const fallbackResp = await ai.models.generateContent({
          model: "gemini-2.5-flash-image",
          contents: req.body?.prompt || "Generate image",
          config: {
            responseModalities: ["IMAGE", "TEXT"]
          }
        });
        const parts = fallbackResp?.candidates?.[0]?.content?.parts || [];
        const imgPart = parts.find((p) => p?.inlineData?.data);
        if (imgPart?.inlineData?.data) {
          return res.json({
            generatedImages: [
              {
                image: {
                  imageBytes: imgPart.inlineData.data,
                  mimeType: imgPart.inlineData.mimeType || "image/png"
                }
              }
            ]
          });
        }
        throw imgErr;
      }
    } catch (error) {
      console.error("[Backend] /api/generate-images error:", error);
      return res.status(500).json({ error: error.message || "Failed to generate images." });
    }
  });
  app.post("/api/generate-videos", async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
      if (!apiKey) {
        return res.status(503).json({
          error: "API key is not configured. Please add your GEMINI_API_KEY in Settings > Secrets."
        });
      }
      const ai = new import_genai.GoogleGenAI({ apiKey });
      const body = { ...req.body };
      delete body.video;
      if (body.video && typeof body.video === "object") {
        const c = { ...body.video };
        delete c.uri;
        delete c.videoUri;
        body.video = Object.keys(c).length ? c : void 0;
      }
      delete body.source;
      body.model = resolveModel(body.model || "veo-3.1-fast-generate-preview");
      const op = await ai.models.generateVideos(body);
      if (op.name) {
        videoOps.set(op.name, { op, ownerKey: getClientKey(req) });
      }
      return res.json({
        name: op.name,
        done: op.done,
        metadata: op.metadata,
        error: op.error,
        response: op.response
      });
    } catch (error) {
      console.error("[Backend] /api/generate-videos error:", error);
      return res.status(500).json({ error: error.message || "Failed to start video generation." });
    }
  });
  app.post("/api/videos-operation", async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
      if (!apiKey) {
        return res.status(503).json({
          error: "API key is not configured. Please add your GEMINI_API_KEY in Settings > Secrets."
        });
      }
      const ai = new import_genai.GoogleGenAI({ apiKey });
      const opName = req.body?.operation?.name;
      const storedOp = opName ? videoOps.get(opName) : void 0;
      if (!storedOp) {
        return res.status(404).json({ error: "Video operation not found on server." });
      }
      const op = await ai.operations.getVideosOperation({ operation: storedOp.op });
      if (op.name) {
        videoOps.set(op.name, { op, ownerKey: getClientKey(req) });
      }
      const responseCopy = op.response ? JSON.parse(JSON.stringify(op.response)) : void 0;
      if (op.done && responseCopy?.generatedVideos) {
        for (const gv of responseCopy.generatedVideos) {
          if (gv.video?.uri) {
            const b64 = Buffer.from(gv.video.uri, "utf-8").toString("base64url");
            gv.video.uri = `/api/video-download?b64=${b64}`;
          }
        }
      }
      return res.json({
        name: op.name,
        done: op.done,
        metadata: op.metadata,
        error: op.error,
        response: responseCopy
      });
    } catch (error) {
      console.error("[Backend] /api/videos-operation error:", error);
      return res.status(500).json({ error: error.message || "Failed to poll video operation." });
    }
  });
  app.get("/api/video-download", (_req, res) => {
    res.status(404).json({ error: "Video download is not enabled for this applet." });
  });
  app.post("/api/maps-grounding", async (req, res) => {
    try {
      const apiKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || "").trim();
      if (!apiKey) {
        return res.status(503).json({ error: "GEMINI_API_KEY is not configured on the server." });
      }
      const rawBody = stripHttpOptions({ ...req.body?.requestBody || req.body || {} });
      delete rawBody.model;
      rawBody.tools = [{ google_maps: {} }];
      const endpoint = "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent";
      const apiResponse = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify(rawBody)
      });
      const data = await apiResponse.json().catch(() => ({}));
      return res.status(apiResponse.status).json(data);
    } catch (error) {
      console.error("[Backend] /api/maps-grounding error:", error);
      return res.status(500).json({ error: error.message || "Failed to execute maps grounding." });
    }
  });
  const wss = new import_ws.WebSocketServer({ server, path: "/api/live-ws", maxPayload: 16 * 1024 * 1024 });
  wss.on("connection", (ws, req) => {
    if (!isAllowedWsOrigin(req)) {
      ws.close(1008, "Origin not allowed");
      return;
    }
    let liveSession = null;
    let musicSession = null;
    let sessionReady = false;
    const pendingClientMessages = [];
    const safeSend = (payload) => {
      if (ws.readyState === import_ws.WebSocket.OPEN) {
        ws.send(JSON.stringify(payload));
      }
    };
    const handleClientCommand = async (msg) => {
      try {
        const safeParams = stripHttpOptions(msg?.params);
        if (liveSession) {
          if (msg.type === "sendRealtimeInput") {
            liveSession.sendRealtimeInput(safeParams);
          } else if (msg.type === "sendClientContent") {
            liveSession.sendClientContent(safeParams);
          } else if (msg.type === "sendToolResponse") {
            liveSession.sendToolResponse(safeParams);
          } else if (msg.type === "close") {
            liveSession.close();
          }
        } else if (musicSession) {
          if (msg.type === "setWeightedPrompts") {
            await musicSession.setWeightedPrompts(safeParams);
          } else if (msg.type === "setMusicGenerationConfig") {
            await musicSession.setMusicGenerationConfig(safeParams);
          } else if (msg.type === "play") {
            musicSession.play();
          } else if (msg.type === "pause") {
            musicSession.pause();
          } else if (msg.type === "stop") {
            musicSession.stop();
          } else if (msg.type === "resetContext") {
            musicSession.resetContext();
          } else if (msg.type === "close") {
            musicSession.close();
          }
        }
      } catch (err) {
        console.error("[Backend WS] Command error:", err);
        safeSend({ type: "error", message: err?.message || String(err) });
      }
    };
    ws.on("message", async (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString());
        if (msg.type === "connect_live") {
          const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
          if (!apiKey) {
            safeSend({ type: "error", message: "GEMINI_API_KEY is not configured on the server." });
            ws.close(1011, "Missing GEMINI_API_KEY");
            return;
          }
          const opts = { apiKey };
          const safeApiVersion = msg.apiVersion === "v1alpha" || msg.apiVersion === "v1beta" ? msg.apiVersion : void 0;
          if (safeApiVersion) {
            opts.apiVersion = safeApiVersion;
            opts.httpOptions = { apiVersion: safeApiVersion };
          }
          const ai = new import_genai.GoogleGenAI(opts);
          const bufferedServerEvents = [];
          let connectedSent = false;
          const emitOrBuffer = (ev) => {
            if (connectedSent) {
              safeSend(ev);
            } else {
              bufferedServerEvents.push(ev);
            }
          };
          liveSession = await ai.live.connect({
            model: resolveModel(safeLiveModel(msg.model, "") || void 0),
            config: stripHttpOptions(msg.config),
            callbacks: {
              onopen: () => {
              },
              onmessage: (serverMsg) => {
                emitOrBuffer({ type: "message", data: serverMsg });
              },
              onerror: (err) => {
                emitOrBuffer({ type: "error", message: err?.message || err?.error?.message || String(err) });
              },
              onclose: (ev) => {
                emitOrBuffer({ type: "close", code: ev?.code || 1e3, reason: ev?.reason || "" });
              }
            }
          });
          connectedSent = true;
          sessionReady = true;
          safeSend({ type: "connected", setupComplete: liveSession?.setupComplete || {} });
          for (const ev of bufferedServerEvents) {
            safeSend(ev);
          }
          while (pendingClientMessages.length > 0) {
            const nextMsg = pendingClientMessages.shift();
            await handleClientCommand(nextMsg);
          }
        } else if (msg.type === "connect_music") {
          const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
          if (!apiKey) {
            safeSend({ type: "error", message: "GEMINI_API_KEY is not configured on the server." });
            ws.close(1011, "Missing GEMINI_API_KEY");
            return;
          }
          const apiVersion = msg.apiVersion === "v1alpha" || msg.apiVersion === "v1beta" ? msg.apiVersion : "v1alpha";
          const ai = new import_genai.GoogleGenAI({ apiKey, apiVersion, httpOptions: { apiVersion } });
          const bufferedServerEvents = [];
          let connectedSent = false;
          const emitOrBuffer = (ev) => {
            if (connectedSent) {
              safeSend(ev);
            } else {
              bufferedServerEvents.push(ev);
            }
          };
          musicSession = await ai.live.music.connect({
            model: safeLiveModel(msg.model, "models/lyria-realtime-exp"),
            callbacks: {
              onopen: () => {
              },
              onmessage: (serverMsg) => {
                emitOrBuffer({ type: "message", data: serverMsg });
              },
              onerror: (err) => {
                emitOrBuffer({ type: "error", message: err?.message || err?.error?.message || String(err) });
              },
              onclose: (ev) => {
                emitOrBuffer({ type: "close", code: ev?.code || 1e3, reason: ev?.reason || "" });
              }
            }
          });
          connectedSent = true;
          sessionReady = true;
          safeSend({ type: "connected" });
          for (const ev of bufferedServerEvents) {
            safeSend(ev);
          }
          while (pendingClientMessages.length > 0) {
            const nextMsg = pendingClientMessages.shift();
            await handleClientCommand(nextMsg);
          }
        } else {
          if (!sessionReady) {
            pendingClientMessages.push(msg);
          } else {
            await handleClientCommand(msg);
          }
        }
      } catch (err) {
        console.error("[Backend WS] Error:", err);
        safeSend({ type: "error", message: err?.message || String(err) });
      }
    });
    ws.on("close", () => {
      try {
        if (liveSession) liveSession.close();
      } catch (_e) {
      }
      try {
        if (musicSession) musicSession.close();
      } catch (_e) {
      }
    });
  });
  const ALLOWED_PLUGIN_HOSTS = /* @__PURE__ */ new Set([
    "github.com",
    "www.github.com",
    "raw.githubusercontent.com",
    "gist.githubusercontent.com",
    "figma.com",
    "www.figma.com"
  ]);
  const safeFetchText = async (targetUrl, accept = "*/*", maxBytes = 512e3) => {
    const parsed = new URL(targetUrl);
    if (parsed.protocol !== "https:") return null;
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_PLUGIN_HOSTS.has(host)) return null;
    const resp = await fetch(targetUrl, {
      headers: { "User-Agent": "InkStudio-PluginFetcher/1.0", Accept: accept },
      redirect: "manual",
      signal: AbortSignal.timeout(8e3)
    });
    if (!resp.ok) return null;
    const text = await resp.text();
    if (text.length > maxBytes) return text.slice(0, maxBytes);
    return text;
  };
  const fetchGitHubPlugin = async (owner, repo, branchHint, subPath = "") => {
    let branch = branchHint;
    let description = "";
    if (!branch) {
      try {
        const metaResp = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
          headers: { "User-Agent": "InkStudio-PluginFetcher/1.0", Accept: "application/vnd.github+json" },
          signal: AbortSignal.timeout(6e3)
        });
        if (metaResp.ok) {
          const meta = await metaResp.json();
          branch = meta.default_branch || "main";
          description = meta.description || "";
        }
      } catch {
      }
    }
    const cleanBranch = (branch || "main").replace(/[^a-zA-Z0-9._/-]/g, "");
    const cleanSub = subPath.replace(/^\/+|\/+$/g, "");
    const basePrefix = cleanSub ? `${cleanSub}/` : "";
    const rawBase = `https://raw.githubusercontent.com/${owner}/${repo}/${cleanBranch}/${basePrefix}`;
    let manifestJson = await safeFetchText(`${rawBase}manifest.json`, "application/json");
    let usedBase = rawBase;
    if (!manifestJson && !cleanSub) {
      manifestJson = await safeFetchText(`https://raw.githubusercontent.com/${owner}/${repo}/${cleanBranch}/dist/manifest.json`, "application/json");
      if (manifestJson) usedBase = `https://raw.githubusercontent.com/${owner}/${repo}/${cleanBranch}/dist/`;
    }
    let manifestObj = null;
    if (manifestJson) {
      try {
        manifestObj = JSON.parse(manifestJson);
      } catch {
      }
    }
    const mainRel = typeof manifestObj?.main === "string" ? manifestObj.main.replace(/^\/+/, "") : "code.js";
    let codeJs = await safeFetchText(`${usedBase}${mainRel}`);
    if (!codeJs && mainRel.endsWith(".js")) {
      codeJs = await safeFetchText(`${rawBase}${mainRel.replace(/\.js$/, ".ts")}`) || await safeFetchText(`${rawBase}src/${mainRel.replace(/\.js$/, ".ts")}`) || await safeFetchText(`${rawBase}code.ts`);
    }
    const uiRel = typeof manifestObj?.ui === "string" ? manifestObj.ui.replace(/^\/+/, "") : "ui.html";
    const uiHtml = await safeFetchText(`${usedBase}${uiRel}`);
    return {
      id: `gh-${owner}-${repo}-${Date.now()}`,
      name: manifestObj?.name || repo,
      sourceUrl: `https://github.com/${owner}/${repo}`,
      kind: "github",
      author: owner,
      description: description || (manifestObj ? `Figma API ${manifestObj.api || "1.0.0"} plugin` : "GitHub plugin repository"),
      manifestJson: manifestJson || void 0,
      codeJs: codeJs || void 0,
      uiHtml: uiHtml || void 0,
      fetchedAt: Date.now()
    };
  };
  app.post("/api/fetch-plugin", async (req, res) => {
    try {
      const rawInput = typeof req.body?.url === "string" ? req.body.url.trim() : "";
      if (!rawInput) {
        return res.status(400).json({ error: "Please enter a plugin URL." });
      }
      let parsed;
      try {
        parsed = new URL(rawInput);
      } catch {
        return res.status(400).json({ error: "Invalid URL format. Use https://..." });
      }
      if (parsed.protocol !== "https:") {
        return res.status(400).json({ error: "Only HTTPS URLs are supported." });
      }
      const host = parsed.hostname.toLowerCase();
      if (!ALLOWED_PLUGIN_HOSTS.has(host)) {
        return res.status(400).json({
          error: "Unsupported domain. Paste a github.com, raw.githubusercontent.com, or figma.com plugin link."
        });
      }
      if (host === "github.com" || host === "www.github.com") {
        const parts = parsed.pathname.split("/").filter(Boolean);
        if (parts.length < 2) {
          return res.status(400).json({ error: "Enter a full GitHub repository link (github.com/owner/repo)." });
        }
        const owner = parts[0];
        const repo = parts[1].replace(/\.git$/, "");
        const SAFE_SEG_RE = /^[A-Za-z0-9_.-]{1,100}$/;
        if (!SAFE_SEG_RE.test(owner) || !SAFE_SEG_RE.test(repo) || owner.includes("..") || repo.includes("..")) {
          return res.status(400).json({ error: "Invalid repository owner or name." });
        }
        let branch;
        let subPath = "";
        if (parts[2] === "tree" && parts[3]) {
          branch = parts[3];
          subPath = parts.slice(4).filter((s) => SAFE_SEG_RE.test(s) && !s.includes("..")).join("/");
        }
        const plugin = await fetchGitHubPlugin(owner, repo, branch, subPath);
        return res.json({ ok: true, plugin });
      }
      if (host === "raw.githubusercontent.com" || host === "gist.githubusercontent.com") {
        const text = await safeFetchText(parsed.toString());
        if (!text) {
          return res.status(404).json({ error: "Could not fetch file from raw URL." });
        }
        if (parsed.pathname.endsWith("manifest.json")) {
          const manifestObj = JSON.parse(text);
          const dirUrl = parsed.toString().replace(/manifest\.json$/, "");
          const codeJs = manifestObj.main ? await safeFetchText(`${dirUrl}${String(manifestObj.main).replace(/^\/+/, "")}`) : null;
          const uiHtml = manifestObj.ui ? await safeFetchText(`${dirUrl}${String(manifestObj.ui).replace(/^\/+/, "")}`) : null;
          return res.json({
            ok: true,
            plugin: {
              id: `raw-${Date.now()}`,
              name: manifestObj.name || "Fetched Plugin",
              sourceUrl: parsed.toString(),
              kind: "github",
              description: `Manifest loaded (${manifestObj.api || "1.0.0"})`,
              manifestJson: text,
              codeJs: codeJs || void 0,
              uiHtml: uiHtml || void 0,
              fetchedAt: Date.now()
            }
          });
        }
        const isSvg = text.trim().startsWith("<svg") || parsed.pathname.endsWith(".svg");
        return res.json({
          ok: true,
          plugin: {
            id: `asset-${Date.now()}`,
            name: parsed.pathname.split("/").pop() || (isSvg ? "Imported SVG" : "Imported JSON"),
            sourceUrl: parsed.toString(),
            kind: isSvg ? "svg" : "json",
            description: isSvg ? "Vector SVG layers ready to drop on board" : "Figma JSON node payload ready to map",
            rawPayload: text,
            fetchedAt: Date.now()
          }
        });
      }
      const html = await safeFetchText(parsed.toString(), "text/html");
      const titleMatch = html?.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i);
      const descMatch = html?.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i);
      const ghMatch = html?.match(/https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i);
      if (ghMatch) {
        const plugin = await fetchGitHubPlugin(ghMatch[1], ghMatch[2].replace(/\.git$/, ""));
        return res.json({
          ok: true,
          plugin: {
            ...plugin,
            name: titleMatch?.[1]?.replace(/\s*\|\s*Figma.*$/i, "") || plugin.name,
            sourceUrl: parsed.toString()
          }
        });
      }
      const fallbackTitle = titleMatch?.[1]?.replace(/\s*\|\s*Figma.*$/i, "") || parsed.pathname.split("/").filter(Boolean).pop()?.replace(/-/g, " ") || "Figma Community Plugin";
      const fallbackDesc = descMatch?.[1] || "Community plugin bundle is closed-source on Figma. Paste its GitHub repo link or exported JSON/SVG to run layers here.";
      return res.json({
        ok: true,
        plugin: {
          id: `comm-${Date.now()}`,
          name: fallbackTitle,
          sourceUrl: parsed.toString(),
          kind: "figma-community",
          description: fallbackDesc,
          fetchedAt: Date.now()
        }
      });
    } catch (err) {
      console.error("[Plugin Fetch Error]", err);
      return res.status(500).json({ error: "Failed to fetch plugin details from that URL." });
    }
  });
  if (process.env.NODE_ENV !== "production") {
    const vite = await (0, import_vite.createServer)({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = import_path.default.join(process.cwd(), "dist");
    app.use(["/server.cjs", "/server.cjs.map"], (_req, res) => res.status(404).end());
    app.use(import_express.default.static(distPath));
    app.use((_req, res) => {
      res.sendFile(import_path.default.join(distPath, "index.html"));
    });
  }
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`[Backend] Server running on http://localhost:${PORT}`);
  });
}
startServer();
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
//# sourceMappingURL=server.cjs.map
