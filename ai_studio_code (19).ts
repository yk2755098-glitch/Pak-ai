import crypto from 'node:crypto';
import type {
  AgentRunRequest,
  AgentRunResult,
  AgentStep,
  AgentStreamEvent,
  GroundingSource,
  ReportArtifact,
  RoutingDecision,
  TokenUsage,
} from '../../shared/types.ts';
import { getServerConfig } from '../config/env.ts';
import type { ProviderMessage } from '../providers/base.ts';
import { defaultModelRouter, getProvider } from '../router/modelRouter.ts';
import { defaultToolRegistry } from '../tools/registry.ts';

const DEFAULT_AGENT_SYSTEM_PROMPT = `You are Meridian, an autonomous AI execution agent.
Your responsibility is to solve the user's goal accurately by reasoning step-by-step, selecting the best tools, verifying real-time facts via web search or public APIs, performing exact calculations with tools rather than mental math, and synthesizing a clear, well-structured final response.

Operating rules:
1. For current events, recent product releases, live prices, weather, or uncertain facts, ALWAYS use web_search (or Google Search grounding) before answering.
2. When you find a relevant URL and need deeper details, use fetch_url_content or fetch_public_api.
3. For any non-trivial arithmetic, percentages, financial compounding, or statistics, ALWAYS call calculate_expression or analyze_dataset.
4. When a task asks for a comprehensive report or deliverable document, call save_structured_report in addition to summarizing key takeaways in your final response.
5. Never fabricate URLs, tool outputs, or citations. Only cite sources actually returned by tools or search grounding.
6. Provide your final response in clean Markdown.`;

const RUN_HISTORY_LIMIT = 30;
const runHistoryStore = new Map<string, AgentRunResult>();

export function listStoredRuns(): AgentRunResult[] {
  return Array.from(runHistoryStore.values()).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export function getStoredRun(runId: string): AgentRunResult | undefined {
  return runHistoryStore.get(runId);
}

function saveRunToHistory(result: AgentRunResult): void {
  runHistoryStore.set(result.runId, result);
  if (runHistoryStore.size > RUN_HISTORY_LIMIT) {
    const oldestKey = runHistoryStore.keys().next().value;
    if (oldestKey) {
      runHistoryStore.delete(oldestKey);
    }
  }
}

function mergeSources(target: GroundingSource[], incoming: GroundingSource[]): void {
  const existingUris = new Set(target.map((s) => s.uri));
  for (const src of incoming) {
    if (src.uri && !existingUris.has(src.uri)) {
      existingUris.add(src.uri);
      target.push(src);
    }
  }
}

export interface RunAgentOptions {
  onEvent?: (event: AgentStreamEvent) => void;
  abortSignal?: AbortSignal;
}

export async function executeAgentRun(
  request: AgentRunRequest,
  options: RunAgentOptions = {}
): Promise<AgentRunResult> {
  const config = getServerConfig();
  const runId = `run_${crypto.randomBytes(6).toString('hex')}`;
  const createdAt = new Date().toISOString();
  const startedAt = Date.now();

  const goal = request.goal.trim();
  if (!goal) {
    throw new Error('Agent goal cannot be empty.');
  }

  const maxSteps = Math.min(
    Math.max(1, request.maxSteps ?? config.defaultMaxSteps),
    15
  );
  const enabledTools = defaultToolRegistry.getEnabledTools(request.enabledTools);
  const enableGoogleSearchGrounding = request.enableGoogleSearchGrounding !== false;

  const steps: AgentStep[] = [];
  const groundingSources: GroundingSource[] = [];
  const artifacts: ReportArtifact[] = [];
  const totalTokens: TokenUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
  let toolCallsCount = 0;
  let routing: RoutingDecision | null = null;

  const emit = (event: AgentStreamEvent) => {
    if (options.onEvent) {
      options.onEvent(event);
    }
  };

  const pushStep = (step: AgentStep) => {
    steps.push(step);
    emit({ type: 'step_added', runId, step });
  };

  emit({ type: 'run_started', runId, goal, createdAt });

  try {
    // Phase 0: Model Routing
    routing = await defaultModelRouter.decide(goal, request.routingPolicy ?? 'auto');
    emit({ type: 'routing_decided', runId, routing });

    pushStep({
      id: `step_${crypto.randomBytes(4).toString('hex')}`,
      iteration: 0,
      phase: 'route',
      title: `Routed to ${routing.model}`,
      content: routing.rationale,
      timestamp: new Date().toISOString(),
      durationMs: routing.latencyMs,
      provider: routing.provider,
      model: routing.model,
    });

    const provider = getProvider(routing.provider);
    const baseSystemInstruction = [
      request.systemPrompt?.trim() || DEFAULT_AGENT_SYSTEM_PROMPT,
      request.clientContext?.timezone ? `User timezone: ${request.clientContext.timezone}.` : '',
      `Current UTC timestamp: ${new Date().toISOString()}.`,
    ]
      .filter(Boolean)
      .join('\n');

    const messages: ProviderMessage[] = [{ role: 'user', text: goal }];
    let finalAnswer = '';
    let status: AgentRunResult['status'] = 'completed';

    // Phase 1..N: Autonomous Reasoning & Tool Execution Loop
    for (let iteration = 1; iteration <= maxSteps; iteration += 1) {
      if (options.abortSignal?.aborted) {
        throw new Error('Agent execution was cancelled by the client.');
      }

      const turnStartedAt = Date.now();
      const isFinalForcedTurn = iteration === maxSteps;

      const turnResponse = await provider.generateTurn({
        model: routing.model,
        systemInstruction: baseSystemInstruction,
        messages,
        tools: enabledTools,
        allowTools: !isFinalForcedTurn,
        enableGoogleSearchGrounding:
          routing.provider === 'gemini' && enableGoogleSearchGrounding && !isFinalForcedTurn,
        thinkingLevel: routing.thinkingLevel,
      });

      const turnDurationMs = Date.now() - turnStartedAt;
      totalTokens.inputTokens += turnResponse.tokenUsage.inputTokens;
      totalTokens.outputTokens += turnResponse.tokenUsage.outputTokens;
      totalTokens.totalTokens += turnResponse.tokenUsage.totalTokens;

      if (turnResponse.groundingSources.length > 0) {
        mergeSources(groundingSources, turnResponse.groundingSources);
      }

      if (turnResponse.toolCalls.length > 0 && !isFinalForcedTurn) {
        // Model wants to call tools
        if (turnResponse.text) {
          pushStep({
            id: `step_${crypto.randomBytes(4).toString('hex')}`,
            iteration,
            phase: 'reason',
            title: `Iteration ${iteration} reasoning`,
            content: turnResponse.text,
            timestamp: new Date().toISOString(),
            durationMs: turnDurationMs,
            provider: routing.provider,
            model: routing.model,
            groundingSources:
              turnResponse.groundingSources.length > 0 ? turnResponse.groundingSources : undefined,
            tokenUsage: turnResponse.tokenUsage,
          });
        }

        pushStep({
          id: `step_${crypto.randomBytes(4).toString('hex')}`,
          iteration,
          phase: 'tool_call',
          title: `Selecting ${turnResponse.toolCalls.length} tool${turnResponse.toolCalls.length > 1 ? 's' : ''}`,
          content: turnResponse.toolCalls.map((tc) => tc.name).join(', '),
          timestamp: new Date().toISOString(),
          durationMs: turnResponse.text ? 0 : turnDurationMs,
          provider: routing.provider,
          model: routing.model,
          toolCalls: turnResponse.toolCalls,
          tokenUsage: turnResponse.text ? undefined : turnResponse.tokenUsage,
        });

        messages.push({
          role: 'assistant',
          text: turnResponse.text,
          toolCalls: turnResponse.toolCalls,
          rawAssistantContent: turnResponse.rawAssistantContent,
        });

        const toolResults = await Promise.all(
          turnResponse.toolCalls.map((call) => {
            toolCallsCount += 1;
            return defaultToolRegistry.executeTool(call.id, call.name, call.args, {
              runId,
              onGroundingSources: (sources) => mergeSources(groundingSources, sources),
              onArtifactCreated: (artifact) => {
                artifacts.push(artifact);
                emit({ type: 'artifact_created', runId, artifact });
              },
            });
          })
        );

        for (const result of toolResults) {
          pushStep({
            id: `step_${crypto.randomBytes(4).toString('hex')}`,
            iteration,
            phase: 'tool_result',
            title: `${result.toolName} ${result.success ? 'completed' : 'failed'}`,
            content: result.success
              ? `Executed in ${result.durationMs} ms`
              : result.error || 'Tool error',
            timestamp: new Date().toISOString(),
            durationMs: result.durationMs,
            toolResult: result,
          });
        }

        messages.push({
          role: 'tool_results',
          toolResults,
        });

        continue;
      }

      // Final response reached
      finalAnswer = turnResponse.text || 'Execution completed without additional text output.';
      if (isFinalForcedTurn && turnResponse.toolCalls.length > 0) {
        status = 'max_steps_reached';
      }

      pushStep({
        id: `step_${crypto.randomBytes(4).toString('hex')}`,
        iteration,
        phase: 'final',
        title: 'Final synthesized response',
        content: finalAnswer,
        timestamp: new Date().toISOString(),
        durationMs: turnDurationMs,
        provider: routing.provider,
        model: routing.model,
        groundingSources:
          turnResponse.groundingSources.length > 0 ? turnResponse.groundingSources : undefined,
        tokenUsage: turnResponse.tokenUsage,
      });

      break;
    }

    if (!finalAnswer) {
      status = 'max_steps_reached';
      finalAnswer =
        'The agent reached the maximum step limit before producing a final summary. Review the execution trace for tool outputs.';
    }

    const result: AgentRunResult = {
      runId,
      status,
      goal,
      routing,
      steps,
      finalAnswer,
      groundingSources,
      artifacts,
      totalTokens,
      totalDurationMs: Date.now() - startedAt,
      toolCallsCount,
      createdAt,
    };

    saveRunToHistory(result);
    emit({ type: 'run_completed', runId, result });
    return result;
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : 'Agent execution failed.';

    pushStep({
      id: `step_${crypto.randomBytes(4).toString('hex')}`,
      iteration: steps.length,
      phase: 'error',
      title: 'Execution error',
      content: errorMessage,
      timestamp: new Date().toISOString(),
      durationMs: Date.now() - startedAt,
      provider: routing?.provider,
      model: routing?.model,
    });

    const failedResult: AgentRunResult = {
      runId,
      status: 'failed',
      goal,
      routing,
      steps,
      finalAnswer: '',
      groundingSources,
      artifacts,
      totalTokens,
      totalDurationMs: Date.now() - startedAt,
      toolCallsCount,
      createdAt,
      errorMessage,
    };

    saveRunToHistory(failedResult);
    emit({ type: 'run_error', runId, error: errorMessage, result: failedResult });
    return failedResult;
  }
}