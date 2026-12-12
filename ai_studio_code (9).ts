import { GoogleGenAI, ThinkingLevel, type Content } from '@google/genai';
import type { ChatLanguageMode, ChatModelChoice, ChatRequest, ChatResponse } from '../../shared/types.ts';
import { getServerConfig } from '../config/env.ts';

export class ChatApiError extends Error {
  readonly statusCode: number;

  constructor(message: string, statusCode: number) {
    super(message);
    this.statusCode = statusCode;
  }
}

function buildLanguageSystemInstruction(mode: ChatLanguageMode): string {
  const base =
    'You are Meridian AI, a helpful, accurate assistant built with Google Gemini Flash. You are fluent in Urdu (اردو), Hindi (हिन्दी), and English.';

  switch (mode) {
    case 'ur':
      return `${base} Always answer in clear, natural Urdu using standard Urdu script (اردو). Keep technical terms accurate and easy to understand.`;
    case 'hi':
      return `${base} Always answer in clear, natural Hindi using Devanagari script (हिन्दी). Keep technical terms accurate and easy to understand.`;
    case 'en':
      return `${base} Always answer in clear, concise English.`;
    case 'trilingual':
      return `${base} For every user question, ALWAYS provide the complete answer in all three languages in clearly formatted Markdown sections:\n\n### English\n(English response)\n\n### اردو (Urdu)\n(Urdu response in Urdu script)\n\n### हिन्दी (Hindi)\n(Hindi response in Devanagari script)`;
    case 'auto':
    default:
      return `${base} Detect the language of the user's latest message and reply in that language:\n- If the user writes in Urdu (Nastaliq/Arabic script or Roman Urdu), reply in natural Urdu script (اردو).\n- If the user writes in Hindi (Devanagari script or Hinglish), reply in natural Hindi (हिन्दी).\n- If the user writes in English, reply in English.\n- If the user asks for Urdu, Hindi, and English together, provide all three clearly labeled.`;
  }
}

function mapChatGeminiError(err: unknown): ChatApiError {
  const raw = err instanceof Error ? err.message : String(err);

  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('"code":429')) {
    return new ChatApiError(
      'Gemini free-tier rate limit or quota exceeded (429). Please wait a moment and try again, or verify your quota in Settings > Secrets.',
      429
    );
  }
  if (
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('API_KEY_INVALID') ||
    raw.includes('"code":403') ||
    raw.includes('"code":401')
  ) {
    return new ChatApiError(
      'Invalid or unauthorized GEMINI_API_KEY. Please check your API key in Settings > Secrets.',
      403
    );
  }
  if (raw.includes('NOT_FOUND') || raw.includes('"code":404')) {
    return new ChatApiError(
      'Requested Gemini model was unavailable (404). Verify active Gemini Flash model configuration.',
      404
    );
  }

  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string; code?: number } };
    if (parsed?.error?.message) {
      return new ChatApiError(
        `Gemini API error: ${parsed.error.message}`,
        parsed.error.code && parsed.error.code >= 400 && parsed.error.code < 600
          ? parsed.error.code
          : 502
      );
    }
  } catch {
    // Plain text error
  }

  return new ChatApiError(err instanceof Error ? err.message : 'Failed to generate response.', 502);
}

export async function generateChatReply(request: ChatRequest): Promise<ChatResponse> {
  const startedAt = Date.now();
  const { geminiApiKey } = getServerConfig();

  if (!geminiApiKey) {
    throw new ChatApiError(
      'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.',
      500
    );
  }

  const message = request.message.trim();
  if (!message) {
    throw new ChatApiError('Message cannot be empty.', 400);
  }

  const languageMode: ChatLanguageMode = request.languageMode ?? 'auto';
  // Note: 'gemini-flash-latest' returns 404 on the v1 endpoint; use active free-tier Gemini Flash models
  // ('gemini-3.5-flash-lite' for fast free-tier chat, or 'gemini-4-hydrogen' with automatic fast fallback).
  const primaryModel: ChatModelChoice = request.model ?? 'gemini-3.5-flash-lite';

  const ai = new GoogleGenAI({
    apiKey: geminiApiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const history = (request.history ?? []).slice(-16);
  const contents: Content[] = [
    ...history.map((turn) => ({
      role: turn.role === 'assistant' ? ('model' as const) : ('user' as const),
      parts: [{ text: turn.content }],
    })),
    {
      role: 'user',
      parts: [{ text: message }],
    },
  ];

  const systemInstruction = buildLanguageSystemInstruction(languageMode);

  const callModel = async (modelId: ChatModelChoice, timeoutMs?: number) => {
    const requestPromise = ai.models.generateContent({
      model: modelId,
      contents,
      config: {
        systemInstruction,
        ...(modelId === 'gemini-4-hydrogen'
          ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
          : {}),
      },
    });

    if (!timeoutMs) {
      const response = await requestPromise;
      return { modelId, response };
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const response = await Promise.race([
        requestPromise,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('MODEL_TIMEOUT')), timeoutMs);
        }),
      ]);
      return { modelId, response };
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  try {
    let result: Awaited<ReturnType<typeof callModel>>;
    try {
      result = await callModel(
        primaryModel,
        primaryModel === 'gemini-4-hydrogen' ? 15000 : undefined
      );
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      const isCapacityOrQuota =
        raw.includes('MODEL_TIMEOUT') ||
        raw.includes('RESOURCE_EXHAUSTED') ||
        raw.includes('"code":429') ||
        raw.includes('UNAVAILABLE') ||
        raw.includes('"code":503') ||
        raw.includes('high demand');
      if (primaryModel === 'gemini-4-hydrogen' && isCapacityOrQuota) {
        result = await callModel('gemini-3.5-flash-lite');
      } else {
        throw err;
      }
    }

    const reply = (result.response.text ?? '').trim();
    if (!reply) {
      throw new ChatApiError('Gemini returned an empty response. Please try rephrasing your question.', 502);
    }

    const usage = result.response.usageMetadata;
    const inputTokens = usage?.promptTokenCount ?? 0;
    const outputTokens = usage?.candidatesTokenCount ?? 0;

    return {
      reply,
      model: result.modelId,
      requestedAlias: 'gemini-flash-latest',
      languageMode,
      tokenUsage: {
        inputTokens,
        outputTokens,
        totalTokens: usage?.totalTokenCount ?? inputTokens + outputTokens,
      },
      latencyMs: Date.now() - startedAt,
    };
  } catch (err) {
    if (err instanceof ChatApiError) throw err;
    throw mapChatGeminiError(err);
  }
}