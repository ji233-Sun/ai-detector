// 检测器：对三类接口发送 ping-pong 健康检查，分别测量端点延迟与对话延迟

import { getConfig, type AppConfig, type ApiType } from "./config";

export interface CheckResult {
  /** 对话是否成功（HTTP 2xx 且拿到回复） */
  ok: boolean;
  /** 端点延迟：到 BASE_URL 的轻量探测往返（毫秒），网络不可达为 null */
  pingMs: number | null;
  /** 对话延迟：完整 ping→pong 往返（毫秒） */
  chatMs: number | null;
  /** 失败时的错误摘要 */
  error: string | null;
}

const CHAT_TIMEOUT_MS = 30_000;
const PING_TIMEOUT_MS = 10_000;

/** 智能拼接 endpoint，避免 BASE_URL 已含 /v1 时重复 */
function joinUrl(base: string, suffix: string): string {
  const b = base.replace(/\/+$/, "");
  if (suffix.startsWith("/v1") && b.endsWith("/v1")) {
    return b + suffix.slice(3);
  }
  return b + suffix;
}

interface ChatRequest {
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

/** 按接口类型构造 ping-pong 请求 */
function buildChatRequest(cfg: AppConfig): ChatRequest {
  const type: ApiType = cfg.apiType;
  if (type === "anthropic") {
    return {
      url: joinUrl(cfg.baseUrl, "/v1/messages"),
      headers: {
        "content-type": "application/json",
        "x-api-key": cfg.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: {
        model: cfg.model,
        max_tokens: 16,
        system: "You are a health-check endpoint. Reply with exactly: pong",
        messages: [{ role: "user", content: "ping" }],
      },
    };
  }
  if (type === "openai-response") {
    return {
      url: joinUrl(cfg.baseUrl, "/v1/responses"),
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${cfg.apiKey}`,
      },
      body: {
        model: cfg.model,
        max_output_tokens: 16,
        instructions: "You are a health-check endpoint. Reply with exactly: pong",
        input: "ping",
      },
    };
  }
  // openai-compatible：标准 chat completions
  return {
    url: joinUrl(cfg.baseUrl, "/v1/chat/completions"),
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${cfg.apiKey}`,
    },
    body: {
      model: cfg.model,
      max_tokens: 16,
      messages: [
        { role: "system", content: "You are a health-check endpoint. Reply with exactly: pong" },
        { role: "user", content: "ping" },
      ],
    },
  };
}

/** 端点延迟：对 BASE_URL 的 origin 发轻量请求，任何 HTTP 响应都算可达 */
async function measurePing(baseUrl: string): Promise<number | null> {
  let target = baseUrl;
  try {
    target = new URL(baseUrl).origin;
  } catch {
    return null;
  }
  const start = performance.now();
  try {
    const res = await fetch(target, {
      method: "GET",
      signal: AbortSignal.timeout(PING_TIMEOUT_MS),
      cache: "no-store",
    });
    // 立即丢弃响应体，只关心首字节往返
    await res.body?.cancel().catch(() => {});
    return Math.round(performance.now() - start);
  } catch {
    return null;
  }
}

/** 对话延迟：完整 ping-pong 往返 */
async function measureChat(cfg: AppConfig): Promise<{ ms: number; ok: boolean; error: string | null }> {
  const req = buildChatRequest(cfg);
  const start = performance.now();
  try {
    const res = await fetch(req.url, {
      method: "POST",
      headers: req.headers,
      body: JSON.stringify(req.body),
      signal: AbortSignal.timeout(CHAT_TIMEOUT_MS),
      cache: "no-store",
    });
    const text = await res.text();
    const ms = Math.round(performance.now() - start);
    if (!res.ok) {
      return { ms, ok: false, error: `HTTP ${res.status}: ${text.slice(0, 300)}` };
    }
    return { ms, ok: true, error: null };
  } catch (e) {
    const ms = Math.round(performance.now() - start);
    const msg = e instanceof Error ? e.message : String(e);
    return { ms, ok: false, error: msg };
  }
}

/** 执行一次完整检测：并行测量端点延迟与对话延迟 */
export async function runCheck(cfg: AppConfig = getConfig()): Promise<CheckResult> {
  const [pingMs, chat] = await Promise.all([measurePing(cfg.baseUrl), measureChat(cfg)]);
  return {
    ok: chat.ok,
    pingMs,
    chatMs: chat.ms,
    error: chat.error,
  };
}
