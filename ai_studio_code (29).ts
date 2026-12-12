import { useEffect, useState } from 'react';
import { Check, Copy, Download, Loader2, Smartphone } from 'lucide-react';
import { fetchAndroidExport, type AndroidExportPayload } from '../services/agentApi.ts';

export function AndroidExportView() {
  const [payload, setPayload] = useState<AndroidExportPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedFile, setCopiedFile] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetchAndroidExport()
      .then((data) => {
        if (active) setPayload(data);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load export kit.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCopy = (key: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedFile(key);
    setTimeout(() => setCopiedFile(null), 1800);
  };

  const handleDownload = (filename: string, text: string) => {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-6 space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900">
          Android Integration & Setup Guide
        </h1>
        <p className="mt-1 text-sm text-slate-600 max-w-3xl">
          The backend exposes a clean, stateless REST and SSE API designed so your Android app
          can trigger autonomous multi-step reasoning without bundling LLM keys inside the APK.
        </p>
      </div>

      {/* Architecture & Setup Instructions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Modular Project Structure
          </h2>
          <p className="text-sm text-slate-600">
            Frontend and backend are cleanly decoupled. Deploy the Node.js backend independently or
            together with the React console.
          </p>
          <pre className="p-4 bg-slate-900 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto leading-relaxed">
{`server.ts                  # Express entrypoint (port 3000)
server/
  config/env.ts            # Secure GEMINI_API_KEY env loader
  chat/chatService.ts      # Multilingual Gemini Flash chat service
  providers/               # Official @google/genai provider
  router/modelRouter.ts    # Gemini task classifier & policy router
  tools/                   # Web search, URL fetch, API, math, data, reports
  agent/engine.ts          # Autonomous ReAct execution loop
  routes/agentRoutes.ts    # /api/chat & /api/agent/* REST + SSE endpoints
shared/types.ts            # Shared TypeScript contracts
src/                       # React frontend console & Chat UI`}
          </pre>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            Local & Production Setup
          </h2>
          <ol className="space-y-3 text-sm text-slate-700 list-decimal pl-5">
            <li>
              Copy <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">.env.example</code>{' '}
              to <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">.env</code> and set{' '}
              <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">GEMINI_API_KEY</code>.
              Optionally set <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">AGENT_API_TOKEN</code>{' '}
              for bearer auth on mobile endpoints.
            </li>
            <li>
              Install dependencies with{' '}
              <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">npm install</code>.
            </li>
            <li>
              Start development server with{' '}
              <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">npm run dev</code>{' '}
              (runs Express + Vite on port 3000).
            </li>
            <li>
              Build production bundle with{' '}
              <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">npm run build</code>{' '}
              and run <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">NODE_ENV=production npm start</code>.
            </li>
          </ol>

          {payload && (
            <div className="pt-3 border-t border-slate-200 space-y-1.5 text-xs">
              <div className="font-medium text-slate-800">Active REST Endpoints</div>
              <div className="font-mono text-slate-600 break-all">
                POST {payload.endpoints.chat}
              </div>
              <div className="font-mono text-slate-600 break-all">
                POST {payload.endpoints.runSync}
              </div>
              <div className="font-mono text-slate-600 break-all">
                POST {payload.endpoints.runStream}
              </div>
              <div className="font-mono text-slate-600 break-all">
                GET {payload.endpoints.capabilities}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Android Kotlin Export Files */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
          <Smartphone className="w-5 h-5 text-blue-700" />
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Exportable Android Kotlin Client (OkHttp + Kotlinx Serialization)
            </h2>
            <p className="text-xs text-slate-600">
              Drop these two files into your Android module alongside{' '}
              <code className="font-mono">com.squareup.okhttp3:okhttp</code> and{' '}
              <code className="font-mono">org.jetbrains.kotlinx:kotlinx-serialization-json</code>.
            </p>
          </div>
        </div>

        {loading && (
          <div className="py-8 flex items-center gap-2 text-sm text-slate-600">
            <Loader2 className="w-4 h-4 animate-spin text-blue-700" />
            <span>Generating Kotlin client files...</span>
          </div>
        )}

        {error && <div className="text-sm text-red-700">{error}</div>}

        {payload && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {Object.entries(payload.files).map(([filename, code]) => (
              <div
                key={filename}
                className="border border-slate-200 rounded-lg overflow-hidden bg-slate-900 text-slate-100"
              >
                <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate-800 text-xs">
                  <span className="font-mono font-medium text-slate-200">{filename}</span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleCopy(filename, code)}
                      className="inline-flex items-center gap-1 text-slate-300 hover:text-white cursor-pointer"
                    >
                      {copiedFile === filename ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedFile === filename ? 'Copied' : 'Copy'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownload(filename, code)}
                      className="inline-flex items-center gap-1 text-slate-300 hover:text-white cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </button>
                  </div>
                </div>
                <pre className="p-4 text-xs font-mono overflow-x-auto max-h-[460px] leading-relaxed">
                  <code>{code}</code>
                </pre>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}