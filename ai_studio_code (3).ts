import dotenv from 'dotenv';

dotenv.config();

export interface ServerConfig {
  port: number;
  nodeEnv: string;
  geminiApiKey: string;
  agentApiToken: string;
  appUrl: string;
  defaultMaxSteps: number;
}

export function getServerConfig(): ServerConfig {
  const port = Number.parseInt(process.env.PORT ?? '3000', 10);
  const maxSteps = Number.parseInt(process.env.AGENT_MAX_STEPS ?? '8', 10);

  return {
    port: Number.isFinite(port) && port > 0 ? port : 3000,
    nodeEnv: process.env.NODE_ENV ?? 'development',
    geminiApiKey: (process.env.GEMINI_API_KEY ?? '').trim(),
    agentApiToken: (process.env.AGENT_API_TOKEN ?? '').trim(),
    appUrl: (process.env.APP_URL ?? '').trim(),
    defaultMaxSteps: Number.isFinite(maxSteps) && maxSteps >= 1 && maxSteps <= 15 ? maxSteps : 8,
  };
}