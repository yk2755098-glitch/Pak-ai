import type {
  GroundingSource,
  ProviderId,
  TokenUsage,
  ToolCallInvocation,
  ToolExecutionRecord,
} from '../../shared/types.ts';
import type { AgentTool } from '../tools/types.ts';

export interface ProviderMessage {
  role: 'user' | 'assistant' | 'tool_results';
  text?: string;
  toolCalls?: ToolCallInvocation[];
  toolResults?: ToolExecutionRecord[];
  /** Opaque provider-specific content block (e.g. Gemini Content with thoughtSignature) */
  rawAssistantContent?: unknown;
}

export interface ProviderTurnRequest {
  model: string;
  systemInstruction: string;
  messages: ProviderMessage[];
  tools: AgentTool[];
  allowTools: boolean;
  enableGoogleSearchGrounding: boolean;
  thinkingLevel?: 'LOW' | 'MEDIUM' | 'HIGH' | 'XHIGH';
}

export interface ProviderTurnResponse {
  provider: ProviderId;
  model: string;
  text: string;
  toolCalls: ToolCallInvocation[];
  groundingSources: GroundingSource[];
  tokenUsage: TokenUsage;
  rawAssistantContent?: unknown;
}

export interface LLMProvider {
  readonly id: ProviderId;
  isConfigured(): boolean;
  generateTurn(request: ProviderTurnRequest): Promise<ProviderTurnResponse>;
}