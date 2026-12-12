import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Download,
  ExternalLink,
  GitBranch,
  Globe,
  Loader2,
  Play,
  SlidersHorizontal,
  Square,
  Trash2,
  Wrench,
} from 'lucide-react';
import type {
  AgentCapabilitiesResponse,
  AgentRunResult,
  AgentStep,
  RoutingPolicy,
} from '../../shared/types.ts';
import { MarkdownRenderer } from './MarkdownRenderer.tsx';

interface WorkbenchViewProps {
  capabilities: AgentCapabilitiesResponse | null;
  runs: AgentRunResult[];
  activeRun: AgentRunResult | null;
  isRunning: boolean;
  errorMessage: string | null;
  composerGoal: string;
  onComposerGoalChange: (goal: string) => void;
  onSelectRun: (run: AgentRunResult) => void;
  onDeleteRun: (runId: string) => void;
  onClearHistory: () => void;
  onStartRun: (params: {
    goal: string;
    routingPolicy: RoutingPolicy;
    enabledTools: string[];
    maxSteps: number;
    enableGoogleSearchGrounding: boolean;
  }) => void;
  onStopRun: () => void;
}

const STARTER_MISSIONS = [
  {
    title: 'Real-Time Tech Research & Report',
    category: 'Web Search + Artifact',
    goal: 'Search the web for the latest major updates in Android Jetpack Compose and Kotlin Multiplatform, synthesize the key takeaways, and save a structured report artifact.',
  },
  {
    title: 'Live Public API Weather Analysis',
    category: 'Public API + Statistics',
    goal: 'Query the Open-Meteo public API (https://api.open-meteo.com/v1/forecast?latitude=35.6762&longitude=139.6503&daily=temperature_2m_max,temperature_2m_min&timezone=Asia%2FTokyo) for Tokyo 7-day forecast, analyze the daily max temperatures using analyze_dataset, and present the exact min, max, and mean.',
  },
  {
    title: 'Quantitative Investment Comparison',
    category: 'Exact Compute',
    goal: 'Calculate the exact future value of $45,000 compounded annually over 5 years and 10 years at 6.8% vs 8.2% annual return, and compute the exact dollar differences.',
  },
  {
    title: 'Live FX Rate & Multi-Tool Synthesis',
    category: 'Search + Time + Math',
    goal: 'Check the current UTC date/time, search for current USD to EUR and USD to JPY exchange rates, and calculate the converted amounts for $2,750 USD.',
  },
];

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

function StepRow({ step }: { step: AgentStep }) {
  const [expanded, setExpanded] = useState(
    step.phase === 'tool_call' || step.phase === 'tool_result' || step.phase === 'error'
  );

  const phaseLabel =
    step.phase === 'route'
      ? 'Model Router'
      : step.phase === 'reason'
        ? 'Reasoning'
        : step.phase === 'tool_call'
          ? 'Tool Selection'
          : step.phase === 'tool_result'
            ? 'Tool Output'
            : step.phase === 'final'
              ? 'Synthesis'
              : 'Error';

  const hasDetail =
    Boolean(step.toolCalls?.length) ||
    Boolean(step.toolResult) ||
    Boolean(step.groundingSources?.length) ||
    step.content.length > 140;

  return (
    <div className="py-3.5 first:pt-0 last:pb-0">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-mono tabular-nums text-slate-700 font-medium">
              Step {step.iteration}
            </span>
            <span aria-hidden="true">·</span>
            <span
              className={`font-medium ${
                step.phase === 'error'
                  ? 'text-red-700'
                  : step.phase === 'tool_result' && step.toolResult && !step.toolResult.success
                    ? 'text-amber-700'
                    : step.phase === 'final'
                      ? 'text-emerald-700'
                      : 'text-slate-700'
              }`}
            >
              {phaseLabel}
            </span>
            {step.model && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-slate-600">{step.model}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{formatDuration(step.durationMs)}</span>
            {step.tokenUsage && step.tokenUsage.totalTokens > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {step.tokenUsage.totalTokens.toLocaleString()} tokens
                </span>
              </>
            )}
          </div>

          <div className="mt-1 flex items-center gap-2">
            <h4 className="text-sm font-medium text-slate-900">{step.title}</h4>
          </div>

          {step.phase !== 'final' && step.content && (
            <p className="mt-1 text-sm text-slate-600 leading-relaxed line-clamp-3">
              {step.content}
            </p>
          )}
        </div>

        {hasDetail && (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md shrink-0 cursor-pointer"
          >
            {expanded ? (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Hide</span>
              </>
            ) : (
              <>
                <ChevronRight className="w-3.5 h-3.5" />
                <span>Inspect</span>
              </>
            )}
          </button>
        )}
      </div>

      {expanded && (
        <div className="mt-3 space-y-2.5">
          {step.toolCalls && step.toolCalls.length > 0 && (
            <div className="space-y-2">
              {step.toolCalls.map((call) => (
                <div
                  key={call.id}
                  className="bg-slate-50 border border-slate-200 rounded-lg p-3"
                >
                  <div className="text-xs font-mono text-slate-700 font-medium mb-1.5">
                    {call.name}({Object.keys(call.args).join(', ')})
                  </div>
                  <pre className="text-xs font-mono text-slate-700 overflow-x-auto leading-relaxed">
                    {JSON.stringify(call.args, null, 2)}
                  </pre>
                </div>
              ))}
            </div>
          )}

          {step.toolResult && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="font-mono font-medium text-slate-800">
                  {step.toolResult.toolName} · {step.toolResult.success ? 'Success' : 'Failed'}
                </span>
                <span className="font-mono tabular-nums text-slate-500">
                  {step.toolResult.durationMs} ms
                </span>
              </div>
              <pre className="text-xs font-mono text-slate-700 overflow-x-auto max-h-72 leading-relaxed">
                {step.toolResult.success
                  ? JSON.stringify(step.toolResult.output, null, 2)
                  : step.toolResult.error}
              </pre>
            </div>
          )}

          {step.groundingSources && step.groundingSources.length > 0 && (
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3">
              <div className="text-xs font-medium text-slate-700 mb-1.5">
                Groundings returned in this turn
              </div>
              <ul className="space-y-1">
                {step.groundingSources.map((src) => (
                  <li key={src.uri} className="text-xs">
                    <a
                      href={src.uri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-blue-700 hover:underline break-all"
                    >
                      <span>{src.title}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function WorkbenchView({
  capabilities,
  runs,
  activeRun,
  isRunning,
  errorMessage,
  composerGoal,
  onComposerGoalChange,
  onSelectRun,
  onDeleteRun,
  onClearHistory,
  onStartRun,
  onStopRun,
}: WorkbenchViewProps) {
  const [routingPolicy, setRoutingPolicy] = useState<RoutingPolicy>('auto');
  const [maxSteps, setMaxSteps] = useState<number>(8);
  const [enableGrounding, setEnableGrounding] = useState<boolean>(true);
  const [showToolsPanel, setShowToolsPanel] = useState<boolean>(false);
  const [selectedTools, setSelectedTools] = useState<string[] | null>(null);
  const [copiedAnswer, setCopiedAnswer] = useState<boolean>(false);

  const allToolNames = useMemo(
    () => (capabilities?.tools ?? []).map((t) => t.name),
    [capabilities]
  );

  const activeToolNames = selectedTools ?? allToolNames;

  const toggleTool = (name: string) => {
    const current = new Set(activeToolNames);
    if (current.has(name)) {
      current.delete(name);
    } else {
      current.add(name);
    }
    setSelectedTools(Array.from(current));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isRunning) {
      onStopRun();
      return;
    }
    const trimmed = composerGoal.trim();
    if (!trimmed) return;
    onStartRun({
      goal: trimmed,
      routingPolicy,
      enabledTools: activeToolNames,
      maxSteps,
      enableGoogleSearchGrounding: enableGrounding,
    });
  };

  const handleCopyAnswer = (text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedAnswer(true);
    setTimeout(() => setCopiedAnswer(false), 1800);
  };

  const handleDownloadArtifact = (title: string, markdown: string) => {
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-[272px_minmax(0,1fr)] gap-6 items-start">
      {/* Left Sidebar: Execution History */}
      <aside className="bg-white border border-slate-200 rounded-xl p-4 lg:sticky lg:top-22">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Execution History
          </h2>
          {runs.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>

        {runs.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-xs text-slate-500 leading-relaxed">
              Completed and active agent missions appear here for instant inspection.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 mt-1 max-h-[520px] overflow-y-auto">
            {runs.map((run) => {
              const isSelected = activeRun?.runId === run.runId;
              return (
                <li key={run.runId} className="py-2.5 first:pt-2 last:pb-1">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectRun(run)}
                      className={`text-left flex-1 min-w-0 cursor-pointer rounded p-1 -m-1 transition-colors ${
                        isSelected ? 'text-blue-700' : 'text-slate-800 hover:text-slate-950'
                      }`}
                    >
                      <p className="text-xs font-medium line-clamp-2 leading-snug">
                        {run.goal}
                      </p>
                      <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500 font-mono tabular-nums">
                        <span>{run.routing?.model ?? 'Routing...'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{run.toolCallsCount} tools</span>
                      </div>
                    </button>
                    <button
                      type="button"
                      aria-label="Delete run"
                      onClick={() => onDeleteRun(run.runId)}
                      className="p-1 text-slate-400 hover:text-red-600 shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </aside>

      {/* Main Agent Console */}
      <main className="space-y-6 min-w-0">
        {/* Mission Composer */}
        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <label
                htmlFor="agent-goal-input"
                className="font-display text-base font-semibold text-slate-900"
              >
                Agent Mission
              </label>
              <span className="text-xs text-slate-500">
                Multi-step reasoning · Function calling · Real-time web search
              </span>
            </div>

            <textarea
              id="agent-goal-input"
              rows={3}
              value={composerGoal}
              onChange={(e) => onComposerGoalChange(e.target.value)}
              placeholder="Describe a complex goal requiring live research, public APIs, exact math, or structured analysis..."
              className="w-full px-3.5 py-3 text-[15px] text-slate-900 placeholder:text-slate-400 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700 focus:ring-2 focus:ring-blue-700/15 resize-y"
            />

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-slate-600">
                  <span className="font-medium text-slate-700">Router</span>
                  <select
                    value={routingPolicy}
                    onChange={(e) => setRoutingPolicy(e.target.value as RoutingPolicy)}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
                  >
                    <option value="auto">Auto Router (Smart Classifier)</option>
                    <option value="gemini-fast">Gemini 4 Hydrogen · Fast (LOW)</option>
                    <option value="gemini-balanced">Gemini 4 Hydrogen · Balanced (HIGH)</option>
                    <option value="gemini-deep">Gemini 4 Hydrogen · Deep (XHIGH)</option>
                  </select>
                </label>

                <label className="inline-flex items-center gap-2 text-xs text-slate-600">
                  <span className="font-medium text-slate-700">Max steps</span>
                  <select
                    value={maxSteps}
                    onChange={(e) => setMaxSteps(Number(e.target.value))}
                    className="px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-800 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
                  >
                    <option value={4}>4</option>
                    <option value={6}>6</option>
                    <option value={8}>8</option>
                    <option value={12}>12</option>
                  </select>
                </label>

                <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={enableGrounding}
                    onChange={(e) => setEnableGrounding(e.target.checked)}
                    className="rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                  />
                  <span>Native Google Search</span>
                </label>

                <button
                  type="button"
                  onClick={() => setShowToolsPanel((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span className="tabular-nums">
                    Tools ({activeToolNames.length}/{allToolNames.length})
                  </span>
                </button>
              </div>

              <button
                type="submit"
                disabled={!isRunning && !composerGoal.trim()}
                className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                  isRunning
                    ? 'bg-red-600 hover:bg-red-700 text-white'
                    : 'bg-blue-700 hover:bg-blue-800 text-white'
                }`}
              >
                {isRunning ? (
                  <>
                    <Square className="w-4 h-4 fill-current" />
                    <span>Stop Execution</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" />
                    <span>Run Agent</span>
                  </>
                )}
              </button>
            </div>

            {showToolsPanel && capabilities && (
              <div className="pt-3 mt-2 border-t border-slate-200">
                <div className="text-xs font-medium text-slate-700 mb-2">
                  Enabled Tools for this Run
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                  {capabilities.tools.map((tool) => {
                    const checked = activeToolNames.includes(tool.name);
                    return (
                      <label
                        key={tool.name}
                        className="flex items-start gap-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-slate-50 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleTool(tool.name)}
                          className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-700"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-mono font-medium text-slate-900 truncate">
                            {tool.name}
                          </div>
                          <div className="text-[11px] text-slate-500 capitalize">
                            {tool.category}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </form>
        </section>

        {errorMessage && (
          <div
            role="alert"
            className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3 text-sm text-red-900"
          >
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-medium">Execution could not complete</div>
              <p className="mt-0.5 text-red-800">{errorMessage}</p>
            </div>
          </div>
        )}

        {/* Empty / Starter Missions State */}
        {!activeRun && !isRunning && (
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Autonomous Execution Pipeline
              </h2>
              <p className="mt-1 text-sm text-slate-600 max-w-2xl">
                Every prompt is classified by the model router, executed through a multi-step
                reasoning and tool-calling loop with real-time web grounding, and synthesized into
                a verified response.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
              {STARTER_MISSIONS.map((mission) => (
                <button
                  key={mission.title}
                  type="button"
                  onClick={() => {
                    onComposerGoalChange(mission.goal);
                    onStartRun({
                      goal: mission.goal,
                      routingPolicy,
                      enabledTools: activeToolNames,
                      maxSteps,
                      enableGoogleSearchGrounding: enableGrounding,
                    });
                  }}
                  className="text-left p-4 rounded-lg border border-slate-200 hover:border-blue-700/50 hover:bg-slate-50/70 transition-colors cursor-pointer group"
                >
                  <div className="text-xs text-slate-500 mb-1">{mission.category}</div>
                  <div className="font-display text-sm font-semibold text-slate-900 group-hover:text-blue-700">
                    {mission.title}
                  </div>
                  <p className="mt-1.5 text-xs text-slate-600 leading-relaxed line-clamp-2">
                    {mission.goal}
                  </p>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Active / Selected Run Results */}
        {activeRun && (
          <div className="space-y-6">
            {/* Run Telemetry & Routing Summary Strip */}
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-slate-200">
                <div className="p-4">
                  <div className="text-xs text-slate-500">Execution Status</div>
                  <div className="mt-1 flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                    {isRunning ? (
                      <>
                        <Loader2 className="w-4 h-4 text-blue-700 animate-spin shrink-0" />
                        <span>Running Loop</span>
                      </>
                    ) : activeRun.status === 'failed' ? (
                      <>
                        <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                        <span className="text-red-700">Failed</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>
                          {activeRun.status === 'max_steps_reached' ? 'Max Steps' : 'Completed'}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="p-4">
                  <div className="text-xs text-slate-500">Routed Model</div>
                  <div className="mt-1 flex items-center gap-1.5 text-sm font-mono font-semibold text-slate-900 truncate">
                    <GitBranch className="w-4 h-4 text-slate-500 shrink-0" />
                    <span className="truncate">
                      {activeRun.routing?.model ?? 'Selecting...'}
                    </span>
                  </div>
                </div>

                <div className="p-4">
                  <div className="text-xs text-slate-500">Tool Executions</div>
                  <div className="mt-1 flex items-center gap-1.5 text-sm font-mono tabular-nums font-semibold text-slate-900">
                    <Wrench className="w-4 h-4 text-slate-500 shrink-0" />
                    <span>
                      {activeRun.toolCallsCount} calls · {activeRun.steps.length} steps
                    </span>
                  </div>
                </div>

                <div className="p-4">
                  <div className="text-xs text-slate-500">Latency & Tokens</div>
                  <div className="mt-1 flex items-center gap-1.5 text-sm font-mono tabular-nums font-semibold text-slate-900">
                    <Clock className="w-4 h-4 text-slate-500 shrink-0" />
                    <span>
                      {isRunning ? 'Streaming...' : formatDuration(activeRun.totalDurationMs)}
                      {activeRun.totalTokens.totalTokens > 0
                        ? ` · ${activeRun.totalTokens.totalTokens.toLocaleString()} tok`
                        : ''}
                    </span>
                  </div>
                </div>
              </div>

              {activeRun.routing && (
                <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                  <span className="font-medium text-slate-800">Routing Decision:</span>
                  <span>{activeRun.routing.provider}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeRun.routing.domain.replace(/_/g, ' ')}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeRun.routing.complexity} complexity</span>
                  {activeRun.routing.thinkingLevel && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">
                        ThinkingLevel.{activeRun.routing.thinkingLevel}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-700">{activeRun.routing.rationale}</span>
                </div>
              )}
            </section>

            {/* Final Synthesized Answer */}
            {(activeRun.finalAnswer || isRunning) && (
              <section className="bg-white border border-slate-200 rounded-xl p-6">
                <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-200">
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    Final Response
                  </h2>
                  {activeRun.finalAnswer && (
                    <button
                      type="button"
                      onClick={() => handleCopyAnswer(activeRun.finalAnswer)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 border border-slate-200 rounded-lg cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>{copiedAnswer ? 'Copied' : 'Copy Markdown'}</span>
                    </button>
                  )}
                </div>

                {activeRun.finalAnswer ? (
                  <div className="pt-4">
                    <MarkdownRenderer content={activeRun.finalAnswer} />
                  </div>
                ) : (
                  <div className="py-8 flex items-center gap-3 text-sm text-slate-600">
                    <Loader2 className="w-4 h-4 text-blue-700 animate-spin shrink-0" />
                    <span>
                      Executing reasoning loop and external tools. Inspect live steps below.
                    </span>
                  </div>
                )}
              </section>
            )}

            {/* Deliverable Report Artifacts */}
            {activeRun.artifacts.length > 0 && (
              <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Generated Artifacts
                </h2>
                <div className="divide-y divide-slate-200">
                  {activeRun.artifacts.map((artifact) => (
                    <div
                      key={artifact.id}
                      className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-4"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-slate-900">
                          {artifact.title}
                        </div>
                        <p className="text-xs text-slate-600 mt-0.5">{artifact.summary}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleDownloadArtifact(artifact.title, artifact.markdown)
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download .md</span>
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Verified Grounding & Web Sources */}
            {activeRun.groundingSources.length > 0 && (
              <section className="bg-white border border-slate-200 rounded-xl p-6">
                <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
                  <Globe className="w-4 h-4 text-slate-600" />
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    Verified Web & API Sources ({activeRun.groundingSources.length})
                  </h2>
                </div>
                <ul className="divide-y divide-slate-100 mt-2">
                  {activeRun.groundingSources.map((src) => (
                    <li
                      key={src.uri}
                      className="py-2.5 flex items-center justify-between gap-4 text-sm"
                    >
                      <a
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-blue-700 hover:underline font-medium min-w-0 truncate"
                      >
                        <span className="truncate">{src.title}</span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                      </a>
                      <span className="text-xs text-slate-500 font-mono shrink-0">
                        {src.sourceType}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* Step-by-Step Execution Loop Trace */}
            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-200">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Agent Execution Loop Trace ({activeRun.steps.length} events)
                </h2>
                <span className="text-xs font-mono text-slate-500">{activeRun.runId}</span>
              </div>
              <div className="divide-y divide-slate-200 mt-2">
                {activeRun.steps.map((step) => (
                  <StepRow key={step.id} step={step} />
                ))}
              </div>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}