import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Play, Search } from 'lucide-react';
import type { ToolDefinitionSummary, ToolExecutionRecord } from '../../shared/types.ts';
import { testToolExecution } from '../services/agentApi.ts';

interface ToolsRegistryViewProps {
  tools: ToolDefinitionSummary[];
}

const DEFAULT_SAMPLE_ARGS: Record<string, Record<string, string>> = {
  web_search: { query: 'Latest stable Node.js LTS release version', focus: 'technical' },
  fetch_url_content: { url: 'https://example.com', maxChars: '3000' },
  fetch_public_api: {
    url: 'https://api.open-meteo.com/v1/forecast?latitude=37.7749&longitude=-122.4194&current_weather=true',
  },
  calculate_expression: { expression: '(45000 * (1.072 ^ 5)) - 45000', unit: 'USD' },
  get_current_datetime: { timezone: 'America/New_York' },
  analyze_dataset: {
    recordsJson:
      '[{"region":"North","revenue":12400},{"region":"South","revenue":9800},{"region":"North","revenue":15200},{"region":"West","revenue":11900}]',
    numericField: 'revenue',
    groupByField: 'region',
  },
  save_structured_report: {
    title: 'Sample Architecture Brief',
    summary: 'Concise sample report verification.',
    markdownBody: '## Summary\n\nVerified portable report generation tool.',
  },
};

export function ToolsRegistryView({ tools }: ToolsRegistryViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedToolName, setSelectedToolName] = useState<string>(tools[0]?.name ?? 'web_search');
  const [argValues, setArgValues] = useState<Record<string, string>>(
    DEFAULT_SAMPLE_ARGS[tools[0]?.name ?? 'web_search'] ?? {}
  );
  const [isTesting, setIsTesting] = useState<boolean>(false);
  const [testResult, setTestResult] = useState<ToolExecutionRecord | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  const categories = ['all', 'search', 'web', 'compute', 'data', 'utility', 'artifact'];

  const filteredTools = useMemo(() => {
    return tools.filter((tool) => {
      if (categoryFilter !== 'all' && tool.category !== categoryFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          tool.name.toLowerCase().includes(q) || tool.description.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [tools, categoryFilter, searchQuery]);

  const selectedTool =
    tools.find((t) => t.name === selectedToolName) ?? filteredTools[0] ?? tools[0];

  const handleSelectTool = (tool: ToolDefinitionSummary) => {
    setSelectedToolName(tool.name);
    setArgValues(DEFAULT_SAMPLE_ARGS[tool.name] ?? {});
    setTestResult(null);
    setTestError(null);
  };

  const handleRunTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTool) return;

    setIsTesting(true);
    setTestError(null);
    setTestResult(null);

    try {
      const parsedArgs: Record<string, unknown> = {};
      for (const [key, prop] of Object.entries(selectedTool.parameters)) {
        const raw = argValues[key];
        if (raw === undefined || raw.trim() === '') continue;
        if (prop.type === 'integer' || prop.type === 'number') {
          const num = Number(raw);
          parsedArgs[key] = Number.isFinite(num) ? num : raw;
        } else if (prop.type === 'boolean') {
          parsedArgs[key] = raw === 'true';
        } else {
          parsedArgs[key] = raw;
        }
      }

      const result = await testToolExecution(selectedTool.name, parsedArgs);
      setTestResult(result);
    } catch (err) {
      setTestError(err instanceof Error ? err.message : 'Tool execution failed.');
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Tool Registry & Execution Sandbox
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Inspect the function-calling schemas exposed to Google Gemini and invoke any backend
            tool directly to verify live execution.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter tools..."
              className="pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-700"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  categoryFilter === cat
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] gap-6 items-start">
        {/* Tool List */}
        <section className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
          {filteredTools.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No tools match your current filter.
            </div>
          ) : (
            filteredTools.map((tool) => {
              const isSelected = selectedTool?.name === tool.name;
              return (
                <button
                  key={tool.name}
                  type="button"
                  onClick={() => handleSelectTool(tool)}
                  className={`w-full text-left p-5 transition-colors cursor-pointer ${
                    isSelected ? 'bg-blue-50/50' : 'hover:bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-4">
                    <span className="font-mono text-sm font-semibold text-slate-900">
                      {tool.name}
                    </span>
                    <span className="text-xs text-slate-500 capitalize">
                      {tool.category} · {Object.keys(tool.parameters).length} params
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                    {tool.description}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500 font-mono">
                    {Object.entries(tool.parameters).map(([paramName, prop]) => (
                      <span key={paramName}>
                        {paramName}: {prop.type}
                        {tool.required.includes(paramName) ? '*' : ''}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })
          )}
        </section>

        {/* Interactive Tool Tester */}
        {selectedTool && (
          <section className="bg-white border border-slate-200 rounded-xl p-6 lg:sticky lg:top-22 space-y-5">
            <div className="pb-3 border-b border-slate-200">
              <div className="text-xs text-slate-500">Direct Backend Test</div>
              <h2 className="font-mono text-base font-semibold text-slate-900 mt-0.5">
                {selectedTool.name}
              </h2>
            </div>

            <form onSubmit={handleRunTest} className="space-y-4">
              {Object.entries(selectedTool.parameters).map(([paramName, prop]) => {
                const isRequired = selectedTool.required.includes(paramName);
                const val = argValues[paramName] ?? '';
                return (
                  <div key={paramName} className="space-y-1">
                    <label className="block text-xs font-medium text-slate-800">
                      <span className="font-mono">{paramName}</span>{' '}
                      <span className="text-slate-500 font-normal">
                        ({prop.type}
                        {isRequired ? ', required' : ', optional'})
                      </span>
                    </label>
                    <p className="text-xs text-slate-500">{prop.description}</p>
                    {prop.enum ? (
                      <select
                        value={val}
                        onChange={(e) =>
                          setArgValues((prev) => ({ ...prev, [paramName]: e.target.value }))
                        }
                        className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
                      >
                        <option value="">Default</option>
                        {prop.enum.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <textarea
                        rows={paramName.includes('Json') || paramName.includes('Body') ? 3 : 2}
                        value={val}
                        onChange={(e) =>
                          setArgValues((prev) => ({ ...prev, [paramName]: e.target.value }))
                        }
                        placeholder={`Enter ${paramName}...`}
                        className="w-full px-3 py-2 text-sm font-mono bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-blue-700"
                      />
                    )}
                  </div>
                );
              })}

              <button
                type="submit"
                disabled={isTesting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                {isTesting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Executing Tool...</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" />
                    <span>Execute {selectedTool.name}</span>
                  </>
                )}
              </button>
            </form>

            {testError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2 text-xs text-red-900">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{testError}</span>
              </div>
            )}

            {testResult && (
              <div className="pt-4 border-t border-slate-200 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <div className="inline-flex items-center gap-1.5 font-medium">
                    {testResult.success ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        <span className="text-emerald-800">Execution Succeeded</span>
                      </>
                    ) : (
                      <>
                        <AlertCircle className="w-4 h-4 text-red-600" />
                        <span className="text-red-800">Execution Failed</span>
                      </>
                    )}
                  </div>
                  <span className="font-mono tabular-nums text-slate-500">
                    {testResult.durationMs} ms
                  </span>
                </div>
                <pre className="p-3 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto max-h-80 leading-relaxed">
                  {testResult.success
                    ? JSON.stringify(testResult.output, null, 2)
                    : testResult.error}
                </pre>
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}