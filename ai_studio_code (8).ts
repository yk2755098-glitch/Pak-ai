import { GoogleGenAI, Type } from '@google/genai';
import type {
  ProviderCapability,
  ProviderId,
  RoutingDecision,
  RoutingPolicy,
  TaskComplexity,
  TaskDomain,
} from '../../shared/types.ts';
import { getServerConfig } from '../config/env.ts';
import type { LLMProvider } from '../providers/base.ts';
import { geminiProvider } from '../providers/geminiProvider.ts';

const PROVIDERS: Record<ProviderId, LLMProvider> = {
  gemini: geminiProvider,
};

export function getProvider(id: ProviderId): LLMProvider {
  return PROVIDERS[id];
}

export function getProviderCapabilities(): ProviderCapability[] {
  return [
    {
      id: 'gemini',
      name: 'Google Gemini (Free Tier)',
      configured: geminiProvider.isConfigured(),
      models: [
        {
          id: 'gemini-4-hydrogen',
          label: 'Gemini 4 Hydrogen (Active Flash)',
          tier: 'balanced',
          supportsFunctionCalling: true,
          supportsNativeSearchGrounding: true,
          supportsThinkingLevel: true,
        },
        {
          id: 'gemini-3.5-flash-lite',
          label: 'Gemini 3.5 Flash Lite',
          tier: 'fast',
          supportsFunctionCalling: true,
          supportsNativeSearchGrounding: true,
          supportsThinkingLevel: false,
        },
      ],
      notes:
        'Configured exclusively with Google Gemini free-tier compatible Flash models, native Google Search grounding, and adaptive ThinkingLevel.',
    },
  ];
}

function heuristicClassify(goal: string): {
  domain: TaskDomain;
  complexity: TaskComplexity;
  requiresWebSearch: boolean;
  rationale: string;
} {
  const lower = goal.toLowerCase();
  const requiresWebSearch =
    /(latest|current|today|news|2025|2026|price|weather|release|compare|research|search|stock|who won)/.test(
      lower
    );
  const isQuant = /(calculate|compute|roi|compound|statistics|mean|median|dataset|json|csv|percent|math)/.test(
    lower
  );
  const isArch = /(architect|design|system|android|kotlin|api|migrate|refactor|plan|multi-step|report)/.test(
    lower
  );
  const isApi = /(api|endpoint|url|fetch|http|github|weather|wikipedia|hackernews)/.test(lower);

  let domain: TaskDomain = 'general_synthesis';
  if (requiresWebSearch) domain = 'real_time_research';
  else if (isQuant) domain = 'quantitative_analysis';
  else if (isApi) domain = 'api_and_data';
  else if (isArch) domain = 'technical_architecture';

  const wordCount = goal.trim().split(/\s+/).length;
  const complexity: TaskComplexity =
    wordCount > 28 || (requiresWebSearch && isQuant) || isArch
      ? 'high'
      : wordCount > 12 || requiresWebSearch || isQuant || isApi
        ? 'medium'
        : 'low';

  return {
    domain,
    complexity,
    requiresWebSearch,
    rationale: `Heuristic classification (${domain}, ${complexity} complexity) routed to Gemini Flash.`,
  };
}

export class ModelRouter {
  async decide(goal: string, policy: RoutingPolicy = 'auto'): Promise<RoutingDecision> {
    const startedAt = Date.now();
    const config = getServerConfig();

    if (!geminiProvider.isConfigured()) {
      throw new Error('GEMINI_API_KEY is not configured on the server. Please add it in Settings > Secrets.');
    }

    if (policy === 'gemini-fast') {
      const cls = heuristicClassify(goal);
      return {
        policy,
        provider: 'gemini',
        model: 'gemini-4-hydrogen',
        thinkingLevel: 'LOW',
        domain: cls.domain,
        complexity: cls.complexity,
        requiresWebSearch: cls.requiresWebSearch,
        rationale: 'Fast Flash policy: Gemini 4 Hydrogen with ThinkingLevel.LOW for minimal latency.',
        routedBy: 'policy-override',
        latencyMs: Date.now() - startedAt,
      };
    }

    if (policy === 'gemini-balanced') {
      const cls = heuristicClassify(goal);
      return {
        policy,
        provider: 'gemini',
        model: 'gemini-4-hydrogen',
        thinkingLevel: 'HIGH',
        domain: cls.domain,
        complexity: cls.complexity,
        requiresWebSearch: cls.requiresWebSearch,
        rationale: 'Balanced Flash policy: Gemini 4 Hydrogen with ThinkingLevel.HIGH.',
        routedBy: 'policy-override',
        latencyMs: Date.now() - startedAt,
      };
    }

    if (policy === 'gemini-deep') {
      const cls = heuristicClassify(goal);
      return {
        policy,
        provider: 'gemini',
        model: 'gemini-4-hydrogen',
        thinkingLevel: 'XHIGH',
        domain: cls.domain,
        complexity: 'high',
        requiresWebSearch: cls.requiresWebSearch,
        rationale: 'Deep reasoning policy: Gemini 4 Hydrogen with ThinkingLevel.XHIGH.',
        routedBy: 'policy-override',
        latencyMs: Date.now() - startedAt,
      };
    }

    // Auto-routing via Gemini 3.5 Flash Lite structured classifier
    try {
      const ai = new GoogleGenAI({
        apiKey: config.geminiApiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const classifierResp = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: `Classify this autonomous agent task for Gemini reasoning depth.\nTask: "${goal}"`,
        config: {
          systemInstruction:
            'You are a fast Gemini model router. Classify task domain, complexity, and whether live web search is needed. Keep rationale under 25 words.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              domain: {
                type: Type.STRING,
                enum: [
                  'real_time_research',
                  'quantitative_analysis',
                  'api_and_data',
                  'technical_architecture',
                  'general_synthesis',
                ],
              },
              complexity: {
                type: Type.STRING,
                enum: ['low', 'medium', 'high'],
              },
              requiresWebSearch: { type: Type.BOOLEAN },
              rationale: { type: Type.STRING },
            },
            required: ['domain', 'complexity', 'requiresWebSearch', 'rationale'],
          },
        },
      });

      const parsed = JSON.parse((classifierResp.text ?? '{}').trim()) as {
        domain?: TaskDomain;
        complexity?: TaskComplexity;
        requiresWebSearch?: boolean;
        rationale?: string;
      };

      const domain = parsed.domain ?? 'general_synthesis';
      const complexity = parsed.complexity ?? 'medium';
      const requiresWebSearch = Boolean(parsed.requiresWebSearch);

      const thinkingLevel: 'LOW' | 'HIGH' | 'XHIGH' =
        complexity === 'high' ? 'XHIGH' : complexity === 'medium' ? 'HIGH' : 'LOW';

      return {
        policy: 'auto',
        provider: 'gemini',
        model: 'gemini-4-hydrogen',
        thinkingLevel,
        domain,
        complexity,
        requiresWebSearch,
        rationale:
          parsed.rationale ||
          `Auto-routed to Gemini 4 Hydrogen (${thinkingLevel}) for ${domain.replace(/_/g, ' ')}.`,
        routedBy: 'llm-classifier',
        latencyMs: Date.now() - startedAt,
      };
    } catch {
      const cls = heuristicClassify(goal);
      const thinkingLevel: 'LOW' | 'HIGH' | 'XHIGH' =
        cls.complexity === 'high' ? 'XHIGH' : cls.complexity === 'medium' ? 'HIGH' : 'LOW';

      return {
        policy: 'auto',
        provider: 'gemini',
        model: 'gemini-4-hydrogen',
        thinkingLevel,
        domain: cls.domain,
        complexity: cls.complexity,
        requiresWebSearch: cls.requiresWebSearch,
        rationale: cls.rationale,
        routedBy: 'heuristic-fallback',
        latencyMs: Date.now() - startedAt,
      };
    }
  }
}

export const defaultModelRouter = new ModelRouter();