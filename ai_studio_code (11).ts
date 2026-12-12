import { GoogleGenAI } from '@google/genai';
import { getServerConfig } from '../config/env.ts';
import type { GroundingSource } from '../../shared/types.ts';
import type { AgentTool } from './types.ts';

export const webSearchTool: AgentTool = {
  name: 'web_search',
  category: 'search',
  description:
    'Search the live web for real-time information, current news, recent releases, documentation, facts, and prices. Returns a synthesized brief and verified source URLs.',
  parameters: {
    query: {
      type: 'string',
      description: 'Specific search query to look up on the live web.',
    },
    focus: {
      type: 'string',
      description: 'Optional focus mode: general, news, technical, or pricing.',
      enum: ['general', 'news', 'technical', 'pricing'],
    },
  },
  required: ['query'],
  enabledByDefault: true,
  execute: async (args, context) => {
    const query = typeof args.query === 'string' ? args.query.trim() : '';
    const focus = typeof args.focus === 'string' ? args.focus : 'general';
    if (!query) {
      throw new Error('web_search requires a non-empty "query" string.');
    }

    const { geminiApiKey } = getServerConfig();
    if (!geminiApiKey) {
      throw new Error('GEMINI_API_KEY is not configured on the server for live web search.');
    }

    const ai = new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Perform a real-time web search (${focus} focus) for: "${query}". Summarize the most accurate, up-to-date facts, dates, and numbers clearly.`,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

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

    if (sources.length > 0 && context.onGroundingSources) {
      context.onGroundingSources(sources);
    }

    return {
      query,
      focus,
      summary: (response.text ?? '').trim() || 'No text summary returned from search.',
      sources,
      searchedAt: new Date().toISOString(),
    };
  },
};