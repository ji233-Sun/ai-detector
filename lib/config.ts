// 应用配置：统一从环境变量读取，集中管理三类接口与监控参数

export type ApiType = "anthropic" | "openai-response" | "openai-compatible";

export interface AppConfig {
  apiType: ApiType;
  baseUrl: string;
  apiKey: string;
  model: string;
  /** 检测周期（毫秒），由 CHECK_INTERVAL（秒）换算 */
  intervalMs: number;
  /** 对话延迟“慢”阈值（毫秒），超过则历史条标记为橙色 */
  slowThresholdMs: number;
  /** 展示用的供应商名称 */
  providerName: string;
  databaseUrl: string;
  /** 手动/外部 cron 触发检测的密钥；为空则完全禁用 /api/check 外部触发 */
  checkSecret: string;
}

/** 对外暴露给前端的安全配置（不含密钥） */
export interface PublicConfig {
  apiType: ApiType;
  baseUrl: string;
  model: string;
  intervalMs: number;
  slowThresholdMs: number;
  providerName: string;
}

function deriveProviderName(apiType: ApiType, baseUrl: string): string {
  if (apiType === "anthropic") return "Anthropic";
  try {
    const host = new URL(baseUrl).host;
    if (host.includes("openai")) return "OpenAI";
    if (host.includes("anthropic")) return "Anthropic";
    return host;
  } catch {
    return apiType === "openai-response" ? "OpenAI" : "Compatible";
  }
}

export function getConfig(): AppConfig {
  const apiType = (process.env.API_TYPE ?? "anthropic").trim() as ApiType;
  const baseUrl = (process.env.BASE_URL ?? "").trim().replace(/\/+$/, "");
  const apiKey = (process.env.API_KEY ?? "").trim();
  const model = (process.env.MODEL ?? "").trim();
  const intervalSec = Number(process.env.CHECK_INTERVAL ?? 15) || 15;
  const slowThresholdMs = Number(process.env.SLOW_THRESHOLD_MS ?? 5000) || 5000;
  const databaseUrl = (process.env.DATABASE_URL ?? "").trim();
  const checkSecret = (process.env.CHECK_SECRET ?? "").trim();

  return {
    apiType,
    baseUrl,
    apiKey,
    model,
    intervalMs: Math.max(3, intervalSec) * 1000,
    slowThresholdMs,
    providerName: deriveProviderName(apiType, baseUrl),
    databaseUrl,
    checkSecret,
  };
}

export function getPublicConfig(): PublicConfig {
  const c = getConfig();
  return {
    apiType: c.apiType,
    baseUrl: c.baseUrl,
    model: c.model,
    intervalMs: c.intervalMs,
    slowThresholdMs: c.slowThresholdMs,
    providerName: c.providerName,
  };
}
