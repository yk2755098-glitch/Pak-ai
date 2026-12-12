import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, GitBranch, Loader2, Play } from 'lucide-react';
import type {
  ProviderCapability,
  RoutingDecision,
  RoutingPolicy,
} from '../../shared/types.ts';
import { previewRouting } from '../services/agentApi.ts';

interface ModelRouterViewProps {
  providers: ProviderCapability[];
}

export function ModelRouterView({ providers }: ModelRouterViewProps) {
  const [sampleGoal, setSampleGoal] = useState<string>(
    'Search for the latest Android Kotlin Multiplatform benchmarks and calculate memory overhead savings across 12 modules.'
  );
  const [policy, setPolicy] = useState<RoutingPolicy>('auto');
  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [decision, setDecision] = useState<RoutingDecision | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSimulate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sampleGoal.trim()) return;
    setIsSimulating(true);
    setError(null);
    try {
      const result = await previewRouting(sampleGoal.trim(), policy);
      setDecision(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Routing simulation failed.');
    } finally {
      setIsSimulating(false);
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-6 space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Gemini Model Router
        </h1>
        <p className="mt-1 text-sm text-slate-600 max-w-2xl">
          Task classification and adaptive reasoning depth selection for Google Gemini free-tier
          models. API keys are managed strictly on the server via GEMINI_API_KEY.
        </p>
      </div>

      {/* Live Routing Simulator */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <GitBranch className="w-4 h-4 text-blue-700" />
          <h2 className="font-display text-base font-semibold text-slate-900">
            Test Routing Decision
          </h2>
        </div>

        <form onSubmit={handleSimulate} className="space-y-4">
          <textarea
            rows={2}
            value={sampleGoal}
            onChange={(e) => setSampleGoal(e.target.value)}
            placeholder="Enter a sample prompt to inspect how the router classifies and routes it..."
            className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700">
              <span className="font-medium">Policy</span>
              <select
                value={policy}
                onChange={(e) => setPolicy(e.target.value as RoutingPolicy)}
                className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg"
              >
                <option value="auto">Auto Router</option>
                <option value="gemini-fast">Gemini Fast (LOW)</option>
                <option value="gemini-balanced">Gemini Balanced (HIGH)</option>
                <option value="gemini-deep">Gemini Deep (XHIGH)</option>
              </select>
            </label>

            <button
              type="submit"
              disabled={isSimulating || !sampleGoal.trim()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg cursor-pointer disabled:opacity-50"
            >
              {isSimulating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Classifying...</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>Simulate Route</span>
                </>
              )}
            </button>
          </div>
        </form>

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2 text-xs text-red-900">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {decision && (
          <div className="pt-4 border-t border-slate-200 grid grid-cols-2 md:grid-cols-5 gap-4 text-sm">
            <div>
              <div className="text-xs text-slate-500">Provider</div>
              <div className="mt-0.5 font-mono font-semibold text-slate-900">
                {decision.provider}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Selected Model</div>
              <div className="mt-0.5 font-mono font-semibold text-slate-900">
                {decision.model}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Domain & Complexity</div>
              <div className="mt-0.5 font-medium text-slate-900">
                {decision.domain.replace(/_/g, ' ')} · {decision.complexity}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Web Search Needed</div>
              <div className="mt-0.5 font-mono font-medium text-slate-900">
                {decision.requiresWebSearch ? 'Yes' : 'Optional'}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Router Latency</div>
              <div className="mt-0.5 font-mono tabular-nums font-medium text-slate-900">
                {decision.latencyMs} ms ({decision.routedBy})
              </div>
            </div>
            <div className="col-span-2 md:col-span-5 text-xs text-slate-600 pt-2 border-t border-slate-100">
              <span className="font-medium text-slate-800">Rationale: </span>
              {decision.rationale}
            </div>
          </div>
        )}
      </section>

      {/* Provider Capabilities Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Registered LLM Providers
          </h2>
        </div>

        <div className="divide-y divide-slate-200">
          {providers.map((provider) => (
            <div key={provider.id} className="p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="font-display text-base font-semibold text-slate-900">
                    {provider.name}
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">{provider.notes}</p>
                </div>

                <div className="inline-flex items-center gap-1.5 text-xs font-medium">
                  {provider.configured ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      <span className="text-emerald-800">Configured in server environment</span>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="w-4 h-4 text-slate-400" />
                      <span className="text-slate-500">Optional key not set</span>
                    </>
                  )}
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="px-4 py-2.5 font-medium">Model ID</th>
                      <th className="px-4 py-2.5 font-medium">Display Name</th>
                      <th className="px-4 py-2.5 font-medium">Tier</th>
                      <th className="px-4 py-2.5 font-medium">Function Calling</th>
                      <th className="px-4 py-2.5 font-medium">Native Grounding</th>
                      <th className="px-4 py-2.5 font-medium">ThinkingLevel</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {provider.models.map((m) => (
                      <tr key={m.id}>
                        <td className="px-4 py-2.5 font-mono font-medium text-slate-900">
                          {m.id}
                        </td>
                        <td className="px-4 py-2.5 text-slate-700">{m.label}</td>
                        <td className="px-4 py-2.5 capitalize text-slate-700">{m.tier}</td>
                        <td className="px-4 py-2.5 font-mono text-slate-700">
                          {m.supportsFunctionCalling ? 'Supported' : 'No'}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-700">
                          {m.supportsNativeSearchGrounding ? 'Google Search' : 'Via tool'}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-slate-700">
                          {m.supportsThinkingLevel ? 'Adaptive' : 'Standard'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}