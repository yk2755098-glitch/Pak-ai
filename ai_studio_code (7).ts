import crypto from 'node:crypto';
import {
  GoogleGenAI,
  ThinkingLevel,
  type Content,
  type GenerateContentResponse,
  type Part,
  type Tool,
} from '@google/genai';
import type { GroundingSource, ToolCallInvocation } from '../../shared/types.ts';
import { getServerConfig } from '../config/env.ts';
import { defaultToolRegistry } from '../tools/registry.ts';
import type { LLMProvider, ProviderMessage, ProviderTurnRequest, ProviderTurnResponse } from './base.ts';

function mapThinkingLevel(level?: 'LOW' | 'MEDIUM' | 'HIGH' | 'XHIGH'): ThinkingLevel | undefined {
  switch (level) {
    case 'LOW':
      return ThinkingLevel.LOW;
    case 'MEDIUM':
      return ThinkingLevel.MEDIUM;
    case 'HIGH':
      return ThinkingLevel.HIGH;
    case 'XHIGH':
      return ThinkingLevel.XHIGH;
    default:
      return undefined;
  }
}

function toGeminiContents(messages: ProviderMessage[]): Content[] {
  const contents: Content[] = [];

  for (const msg of messages) {
    if (msg.role === 'user') {
      contents.push({
        role: 'user',
        parts: [{ text: msg.text ?? '' }],
      });
    } else if (msg.role === 'assistant') {
      if (msg.rawAssistantContent) {
        contents.push(msg.rawAssistantContent as Content);
      } else {
        const parts: Part[] = [];
        if (msg.text) parts.push({ text: msg.text });
        if (msg.toolCalls) {
          for (const tc of msg.toolCalls) {
            parts.push({
              functionCall: {
                id: tc.id,
                name: tc.name,
                args: tc.args,
              },
            });
          }
        }
        contents.push({ role: 'model', parts });
      }
    } else if (msg.role === 'tool_results' && msg.toolResults) {
      const parts: Part[] = msg.toolResults.map((result) => ({
        functionResponse: {
          id: result.id,
          name: result.toolName,
          response: result.success
            ? { result: result.output }
            : { error: result.error ?? 'Tool execution failed' },
        },
      }));
      contents.push({
        role: 'user',
        parts,
      });
    }
  }

  return contents;
}

function extractGroundingSources(response: GenerateContentResponse): GroundingSource[] {
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const sources: GroundingSource[] = [];
  const seen = new Set<string>();

  for (const chunk of chunks) {
    const uri = chunk?.web?.uri;
    const title = chunk?.web?.title;
    if (typeof uri === 'string' && uri.startsWith('http') && !seen.has(uri)) {
      seen.add(uri);
      sources.push({
        title: typeof title === 'string' && title.trim() ? title.trim() : uri,
        uri,
        sourceType: 'google_search',
      });
    }
  }
  return sources;
}

function isRetryableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes('503') ||
    msg.includes('502') ||
    msg.includes('500') ||
    msg.includes('UNAVAILABLE') ||
    msg.includes('ECONNRESET') ||
    msg.includes('ETIMEDOUT')
  );
}

function formatGeminiError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err);

  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('"code":429')) {
    return new Error(
      'Gemini API quota or rate limit exceeded (429 RESOURCE_EXHAUSTED). Please check your API key plan and quota in Settings > Secrets or retry shortly.'
    );
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('"code":403')) {
    return new Error(
      'Gemini API key was rejected (400/403). Please verify your GEMINI_API_KEY in Settings > Secrets.'
    );
  }
  if (raw.includes('NOT_FOUND') || raw.includes('"code":404')) {
    return new Error(
      'Requested Gemini model was not found (404 NOT_FOUND). Verify model configuration on the server.'
    );
  }

  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string; code?: number } };
    if (parsed?.error?.message) {
      return new Error(`Gemini API error (${parsed.error.code ?? 'upstream'}): ${parsed.error.message}`);
    }
  } catch {
    // raw is already plain text
  }

  return err instanceof Error ? err : new Error(raw);
}

export class GeminiProvider implements LLMProvider {
  readonly id = 'gemini' as const;

  isConfigured(): boolean {
    return Boolean(getServerConfig().geminiApiKey);
  }

  private getClient(): GoogleGenAI {
    const { geminiApiKey } = getServerConfig();
    if (!geminiApiKey) {
      throw new Error('GEMINI_API_KEY is missing. Configure it in Settings > Secrets.');
    }
    return new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }

  async generateTurn(request: ProviderTurnRequest): Promise<ProviderTurnResponse> {
    const ai = this.getClient();
    const contents = toGeminiContents(request.messages);

    const tools: Tool[] = [];
    const hasCustomTools = request.allowTools && request.tools.length > 0;
    const useHybridSearch = request.allowTools && request.enableGoogleSearchGrounding;

    if (useHybridSearch) {
      tools.push({ googleSearch: {} });
    }
    if (hasCustomTools) {
      tools.push({
        functionDeclarations: defaultToolRegistry.toGeminiFunctionDeclarations(request.tools),
      });
    }

    const mappedThinking = request.model.startsWith('gemini-4')
      ? mapThinkingLevel(request.thinkingLevel)
      : undefined;

    const config: Record<string, unknown> = {
      systemInstruction: request.systemInstruction,
      ...(mappedThinking ? { thinkingConfig: { thinkingLevel: mappedThinking } } : {}),
      ...(tools.length > 0 ? { tools } : {}),
      ...(useHybridSearch && hasCustomTools
        ? { toolConfig: { includeServerSideToolInvocations: true } }
        : {}),
    };

    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const response = await ai.models.generateContent({
          model: request.model,
          contents,
          config,
        });

        const rawToolCalls = response.functionCalls ?? [];
        const toolCalls: ToolCallInvocation[] = rawToolCalls.map((fc) => ({
          id: fc.id || `call_${crypto.randomBytes(4).toString('hex')}`,
          name: fc.name || 'unknown_tool',
          args: (fc.args && typeof fc.args === 'object' ? fc.args : {}) as Record<string, unknown>,
        }));

        const usage = response.usageMetadata;
        const inputTokens = usage?.promptTokenCount ?? 0;
        const outputTokens = usage?.candidatesTokenCount ?? 0;

        return {
          provider: 'gemini',
          model: request.model,
          text: (response.text ?? '').trim(),
          toolCalls,
          groundingSources: extractGroundingSources(response),
          tokenUsage: {
            inputTokens,
            outputTokens,
            totalTokens: usage?.totalTokenCount ?? inputTokens + outputTokens,
          },
          rawAssistantContent: response.candidates?.[0]?.content,
        };
      } catch (err) {
        lastError = err;
        if (attempt === 0 && isRetryableError(err)) {
          await new Promise((resolve) => setTimeout(resolve, 650));
          continue;
        }
        throw formatGeminiError(err);
      }
    }

    throw formatGeminiError(lastError);
  }
}

export const geminiProvider = new GeminiProvider();