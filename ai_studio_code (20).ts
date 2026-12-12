import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import type {
  AgentCapabilitiesResponse,
  AgentRunRequest,
  ChatLanguageMode,
  ChatModelChoice,
  ChatRequest,
  RoutingPolicy,
} from '../../shared/types.ts';
import { executeAgentRun, getStoredRun, listStoredRuns } from '../agent/engine.ts';
import { ChatApiError, generateChatReply } from '../chat/chatService.ts';
import { getServerConfig } from '../config/env.ts';
import { defaultModelRouter, getProviderCapabilities } from '../router/modelRouter.ts';
import { defaultToolRegistry } from '../tools/registry.ts';

export const agentRouter = Router();

function requireOptionalBearerAuth(req: Request, res: Response, next: NextFunction): void {
  const { agentApiToken } = getServerConfig();
  if (!agentApiToken) {
    next();
    return;
  }

  const header = req.headers.authorization ?? '';
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : '';
  if (token !== agentApiToken) {
    res.status(401).json({ error: 'Unauthorized: invalid or missing Bearer token.' });
    return;
  }
  next();
}

function validateChatRequest(body: unknown): ChatRequest {
  if (!body || typeof body !== 'object') {
    throw new ChatApiError('Request body must be a JSON object.', 400);
  }
  const raw = body as Record<string, unknown>;
  const message = typeof raw.message === 'string' ? raw.message.trim() : '';
  if (!message) {
    throw new ChatApiError('Field "message" is required and must be non-empty.', 400);
  }
  if (message.length > 8000) {
    throw new ChatApiError('Message exceeds maximum length of 8,000 characters.', 400);
  }

  const allowedModes = new Set<ChatLanguageMode>(['auto', 'en', 'ur', 'hi', 'trilingual']);
  const languageMode =
    typeof raw.languageMode === 'string' && allowedModes.has(raw.languageMode as ChatLanguageMode)
      ? (raw.languageMode as ChatLanguageMode)
      : 'auto';

  const allowedModels = new Set<ChatModelChoice>(['gemini-4-hydrogen', 'gemini-3.5-flash-lite']);
  const model =
    typeof raw.model === 'string' && allowedModels.has(raw.model as ChatModelChoice)
      ? (raw.model as ChatModelChoice)
      : 'gemini-3.5-flash-lite';

  const history = Array.isArray(raw.history)
    ? raw.history
        .filter(
          (item): item is { role: 'user' | 'assistant'; content: string } =>
            Boolean(item) &&
            typeof item === 'object' &&
            ((item as { role?: unknown }).role === 'user' ||
              (item as { role?: unknown }).role === 'assistant') &&
            typeof (item as { content?: unknown }).content === 'string' &&
            String((item as { content: string }).content).trim().length > 0
        )
        .slice(-16)
    : [];

  return { message, history, languageMode, model };
}

function validateRunRequest(body: unknown): AgentRunRequest {
  if (!body || typeof body !== 'object') {
    throw new Error('Request body must be a JSON object.');
  }
  const raw = body as Record<string, unknown>;
  const goal = typeof raw.goal === 'string' ? raw.goal.trim() : '';
  if (!goal) {
    throw new Error('Field "goal" is required and must be a non-empty string.');
  }
  if (goal.length > 12000) {
    throw new Error('Field "goal" exceeds maximum length of 12,000 characters.');
  }

  const allowedPolicies = new Set<RoutingPolicy>([
    'auto',
    'gemini-fast',
    'gemini-balanced',
    'gemini-deep',
  ]);

  const routingPolicy =
    typeof raw.routingPolicy === 'string' && allowedPolicies.has(raw.routingPolicy as RoutingPolicy)
      ? (raw.routingPolicy as RoutingPolicy)
      : 'auto';

  const enabledTools = Array.isArray(raw.enabledTools)
    ? raw.enabledTools.filter((item): item is string => typeof item === 'string')
    : undefined;

  const maxSteps =
    typeof raw.maxSteps === 'number' && Number.isFinite(raw.maxSteps)
      ? Math.min(Math.max(1, Math.floor(raw.maxSteps)), 15)
      : undefined;

  const systemPrompt = typeof raw.systemPrompt === 'string' ? raw.systemPrompt.slice(0, 4000) : undefined;
  const enableGoogleSearchGrounding =
    typeof raw.enableGoogleSearchGrounding === 'boolean' ? raw.enableGoogleSearchGrounding : true;

  const clientContext =
    raw.clientContext && typeof raw.clientContext === 'object'
      ? {
          platform:
            (raw.clientContext as Record<string, unknown>).platform === 'android'
              ? ('android' as const)
              : (raw.clientContext as Record<string, unknown>).platform === 'api'
                ? ('api' as const)
                : ('web' as const),
          timezone:
            typeof (raw.clientContext as Record<string, unknown>).timezone === 'string'
              ? String((raw.clientContext as Record<string, unknown>).timezone).slice(0, 80)
              : undefined,
        }
      : undefined;

  return {
    goal,
    routingPolicy,
    enabledTools,
    maxSteps,
    systemPrompt,
    enableGoogleSearchGrounding,
    clientContext,
  };
}

agentRouter.get('/health', (_req, res) => {
  const config = getServerConfig();
  res.json({
    status: 'ok',
    service: 'meridian-gemini-backend',
    timestamp: new Date().toISOString(),
    geminiConfigured: Boolean(config.geminiApiKey),
  });
});

agentRouter.post('/chat', requireOptionalBearerAuth, async (req, res) => {
  try {
    const validated = validateChatRequest(req.body);
    const result = await generateChatReply(validated);
    res.json(result);
  } catch (err) {
    if (err instanceof ChatApiError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    const message = err instanceof Error ? err.message : 'Chat request failed.';
    res.status(502).json({ error: message });
  }
});

agentRouter.get('/agent/capabilities', (_req, res) => {
  const config = getServerConfig();
  const payload: AgentCapabilitiesResponse = {
    appName: 'Meridian Agent',
    providers: getProviderCapabilities(),
    tools: defaultToolRegistry.listSummaries(),
    defaultRoutingPolicy: 'auto',
    defaultMaxSteps: config.defaultMaxSteps,
    authRequired: Boolean(config.agentApiToken),
  };
  res.json(payload);
});

agentRouter.post('/agent/route-preview', requireOptionalBearerAuth, async (req, res) => {
  try {
    const body = req.body as { goal?: unknown; routingPolicy?: unknown };
    const goal = typeof body?.goal === 'string' ? body.goal.trim() : '';
    if (!goal) {
      res.status(400).json({ error: 'Field "goal" is required.' });
      return;
    }
    const policy = typeof body?.routingPolicy === 'string' ? (body.routingPolicy as RoutingPolicy) : 'auto';
    const decision = await defaultModelRouter.decide(goal, policy);
    res.json(decision);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Routing failed.';
    res.status(400).json({ error: message });
  }
});

agentRouter.post('/agent/tools/test', requireOptionalBearerAuth, async (req, res) => {
  try {
    const body = req.body as { toolName?: unknown; args?: unknown };
    const toolName = typeof body?.toolName === 'string' ? body.toolName.trim() : '';
    if (!toolName) {
      res.status(400).json({ error: 'Field "toolName" is required.' });
      return;
    }
    const args =
      body?.args && typeof body.args === 'object' && !Array.isArray(body.args)
        ? (body.args as Record<string, unknown>)
        : {};

    const result = await defaultToolRegistry.executeTool(
      `test_${crypto.randomBytes(4).toString('hex')}`,
      toolName,
      args,
      { runId: 'tool_sandbox' }
    );
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Tool execution failed.';
    res.status(400).json({ error: message });
  }
});

agentRouter.post('/agent/run', requireOptionalBearerAuth, async (req, res) => {
  try {
    const validated = validateRunRequest(req.body);
    const result = await executeAgentRun(validated);
    if (result.status === 'failed') {
      res.status(502).json(result);
      return;
    }
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid request.';
    res.status(400).json({ error: message });
  }
});

agentRouter.post('/agent/run/stream', requireOptionalBearerAuth, async (req, res) => {
  let validated: AgentRunRequest;
  try {
    validated = validateRunRequest(req.body);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid request.';
    res.status(400).json({ error: message });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const abortController = new AbortController();
  req.on('close', () => {
    abortController.abort();
  });

  await executeAgentRun(validated, {
    abortSignal: abortController.signal,
    onEvent: (event) => {
      if (!res.writableEnded) {
        res.write(`event: ${event.type}\n`);
        res.write(`data: ${JSON.stringify(event)}\n\n`);
      }
    },
  });

  if (!res.writableEnded) {
    res.end();
  }
});

agentRouter.get('/agent/runs', requireOptionalBearerAuth, (_req, res) => {
  res.json({ runs: listStoredRuns() });
});

agentRouter.get('/agent/runs/:id', requireOptionalBearerAuth, (req, res) => {
  const run = getStoredRun(req.params.id);
  if (!run) {
    res.status(404).json({ error: 'Run not found.' });
    return;
  }
  res.json(run);
});

agentRouter.get('/agent/export/android', (req, res) => {
  const config = getServerConfig();
  const baseUrl =
    config.appUrl || `${req.protocol}://${req.get('host') ?? `localhost:${config.port}`}`;

  const kotlinModels = `package com.meridian.agent.data

import kotlinx.serialization.Serializable

@Serializable
data class ChatRequest(
    val message: String,
    val languageMode: String = "auto",
    val model: String = "gemini-4-hydrogen"
)

@Serializable
data class ChatResponse(
    val reply: String,
    val model: String,
    val languageMode: String,
    val latencyMs: Long
)

@Serializable
data class AgentRunRequest(
    val goal: String,
    val routingPolicy: String = "auto",
    val enabledTools: List<String>? = null,
    val maxSteps: Int = 8,
    val enableGoogleSearchGrounding: Boolean = true,
    val clientContext: ClientContext = ClientContext(platform = "android")
)

@Serializable
data class ClientContext(
    val platform: String = "android",
    val timezone: String? = null
)

@Serializable
data class RoutingDecision(
    val policy: String,
    val provider: String,
    val model: String,
    val thinkingLevel: String? = null,
    val domain: String,
    val complexity: String,
    val requiresWebSearch: Boolean,
    val rationale: String,
    val routedBy: String,
    val latencyMs: Long
)

@Serializable
data class GroundingSource(
    val title: String,
    val uri: String,
    val sourceType: String
)

@Serializable
data class AgentStep(
    val id: String,
    val iteration: Int,
    val phase: String,
    val title: String,
    val content: String,
    val timestamp: String,
    val durationMs: Long
)

@Serializable
data class AgentRunResult(
    val runId: String,
    val status: String,
    val goal: String,
    val routing: RoutingDecision? = null,
    val steps: List<AgentStep> = emptyList(),
    val finalAnswer: String,
    val groundingSources: List<GroundingSource> = emptyList(),
    val totalDurationMs: Long,
    val toolCallsCount: Int,
    val errorMessage: String? = null
)`;

  const kotlinClient = `package com.meridian.agent.network

import com.meridian.agent.data.AgentRunRequest
import com.meridian.agent.data.AgentRunResult
import com.meridian.agent.data.ChatRequest
import com.meridian.agent.data.ChatResponse
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.concurrent.TimeUnit

class MeridianAgentClient(
    private val baseUrl: String = "${baseUrl}",
    private val bearerToken: String? = null
) {
    private val json = Json { ignoreUnknownKeys = true }

    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(120, TimeUnit.SECONDS)
        .build()

    suspend fun sendChat(payload: ChatRequest): Result<ChatResponse> =
        withContext(Dispatchers.IO) {
            runCatching {
                val body = json.encodeToString(payload)
                    .toRequestBody("application/json".toMediaType())

                val builder = Request.Builder()
                    .url("\${baseUrl.trimEnd('/')}/api/chat")
                    .post(body)
                    .addHeader("Content-Type", "application/json")

                if (!bearerToken.isNullOrBlank()) {
                    builder.addHeader("Authorization", "Bearer \$bearerToken")
                }

                client.newCall(builder.build()).execute().use { response ->
                    val raw = response.body?.string() ?: error("Empty response body")
                    if (!response.isSuccessful) error("HTTP \${response.code}: \$raw")
                    json.decodeFromString<ChatResponse>(raw)
                }
            }
        }

    suspend fun runAgent(requestPayload: AgentRunRequest): Result<AgentRunResult> =
        withContext(Dispatchers.IO) {
            runCatching {
                val body = json.encodeToString(requestPayload)
                    .toRequestBody("application/json".toMediaType())

                val builder = Request.Builder()
                    .url("\${baseUrl.trimEnd('/')}/api/agent/run")
                    .post(body)
                    .addHeader("Content-Type", "application/json")

                if (!bearerToken.isNullOrBlank()) {
                    builder.addHeader("Authorization", "Bearer \$bearerToken")
                }

                client.newCall(builder.build()).execute().use { response ->
                    val raw = response.body?.string() ?: error("Empty response body")
                    if (!response.isSuccessful) error("HTTP \${response.code}: \$raw")
                    json.decodeFromString<AgentRunResult>(raw)
                }
            }
        }
}`;

  res.json({
    baseUrl,
    endpoints: {
      chat: `${baseUrl}/api/chat`,
      runSync: `${baseUrl}/api/agent/run`,
      runStream: `${baseUrl}/api/agent/run/stream`,
      capabilities: `${baseUrl}/api/agent/capabilities`,
    },
    files: {
      'AgentModels.kt': kotlinModels,
      'MeridianAgentClient.kt': kotlinClient,
    },
  });
});