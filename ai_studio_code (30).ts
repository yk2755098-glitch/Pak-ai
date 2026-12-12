import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AgentCapabilitiesResponse,
  AgentRunResult,
  RoutingPolicy,
} from '../shared/types.ts';
import { AndroidExportView } from './components/AndroidExportView.tsx';
import { ChatView, type ChatThread } from './components/ChatView.tsx';
import { ModelRouterView } from './components/ModelRouterView.tsx';
import { ToolsRegistryView } from './components/ToolsRegistryView.tsx';
import { TopBar, type AppTab } from './components/TopBar.tsx';
import { WorkbenchView } from './components/WorkbenchView.tsx';
import { fetchCapabilities, streamAgentRun } from './services/agentApi.ts';

const RUNS_STORAGE_KEY = 'meridian_agent_runs_v1';
const CHATS_STORAGE_KEY = 'meridian_chat_threads_v1';

function loadRunsFromStorage(): AgentRunResult[] {
  try {
    const raw = localStorage.getItem(RUNS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AgentRunResult[]) : [];
  } catch {
    return [];
  }
}

function loadChatsFromStorage(): ChatThread[] {
  try {
    const raw = localStorage.getItem(CHATS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ChatThread[]) : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('chat');
  const [capabilities, setCapabilities] = useState<AgentCapabilitiesResponse | null>(null);

  // Chat state
  const [chatThreads, setChatThreads] = useState<ChatThread[]>(() => loadChatsFromStorage());
  const [activeChatId, setActiveChatId] = useState<string | null>(() => {
    const stored = loadChatsFromStorage();
    return stored[0]?.id ?? null;
  });

  // Autonomous Workbench state
  const [runs, setRuns] = useState<AgentRunResult[]>(() => loadRunsFromStorage());
  const [activeRun, setActiveRun] = useState<AgentRunResult | null>(() => {
    const stored = loadRunsFromStorage();
    return stored[0] ?? null;
  });
  const [composerGoal, setComposerGoal] = useState<string>('');
  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    fetchCapabilities()
      .then((data) => setCapabilities(data))
      .catch((err) => {
        setErrorMessage(
          err instanceof Error ? err.message : 'Unable to reach agent backend server.'
        );
      });
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(RUNS_STORAGE_KEY, JSON.stringify(runs.slice(0, 20)));
    } catch {
      // ignore storage quota errors
    }
  }, [runs]);

  useEffect(() => {
    try {
      localStorage.setItem(CHATS_STORAGE_KEY, JSON.stringify(chatThreads.slice(0, 25)));
    } catch {
      // ignore storage quota errors
    }
  }, [chatThreads]);

  const activeChatThread =
    chatThreads.find((t) => t.id === activeChatId) ?? null;

  const handleUpdateThread = useCallback((updated: ChatThread) => {
    setActiveChatId(updated.id);
    setChatThreads((prev) => {
      const idx = prev.findIndex((t) => t.id === updated.id);
      if (idx === -1) return [updated, ...prev].slice(0, 25);
      const next = [...prev];
      next[idx] = updated;
      return next;
    });
  }, []);

  const handleDeleteThread = (threadId: string) => {
    setChatThreads((prev) => prev.filter((t) => t.id !== threadId));
    if (activeChatId === threadId) {
      setActiveChatId(null);
    }
  };

  const handleCreateNewChat = () => {
    setActiveTab('chat');
    setActiveChatId(null);
  };

  const upsertRun = useCallback((run: AgentRunResult) => {
    setActiveRun(run);
    setRuns((prev) => {
      const idx = prev.findIndex((r) => r.runId === run.runId);
      if (idx === -1) return [run, ...prev].slice(0, 20);
      const next = [...prev];
      next[idx] = run;
      return next;
    });
  }, []);

  const handleStartRun = async (params: {
    goal: string;
    routingPolicy: RoutingPolicy;
    enabledTools: string[];
    maxSteps: number;
    enableGoogleSearchGrounding: boolean;
  }) => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsRunning(true);
    setErrorMessage(null);

    let liveRun: AgentRunResult = {
      runId: 'pending',
      status: 'completed',
      goal: params.goal,
      routing: null,
      steps: [],
      finalAnswer: '',
      groundingSources: [],
      artifacts: [],
      totalTokens: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
      totalDurationMs: 0,
      toolCallsCount: 0,
      createdAt: new Date().toISOString(),
    };

    setActiveRun(liveRun);

    try {
      const finalResult = await streamAgentRun(
        {
          goal: params.goal,
          routingPolicy: params.routingPolicy,
          enabledTools: params.enabledTools,
          maxSteps: params.maxSteps,
          enableGoogleSearchGrounding: params.enableGoogleSearchGrounding,
          clientContext: {
            platform: 'web',
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          },
        },
        (event) => {
          if (event.type === 'run_started') {
            liveRun = { ...liveRun, runId: event.runId, createdAt: event.createdAt };
            setActiveRun({ ...liveRun });
          } else if (event.type === 'routing_decided') {
            liveRun = { ...liveRun, routing: event.routing };
            setActiveRun({ ...liveRun });
          } else if (event.type === 'step_added') {
            const toolCallDelta = event.step.toolCalls?.length ?? 0;
            liveRun = {
              ...liveRun,
              steps: [...liveRun.steps, event.step],
              toolCallsCount: liveRun.toolCallsCount + toolCallDelta,
              totalTokens: event.step.tokenUsage
                ? {
                    inputTokens:
                      liveRun.totalTokens.inputTokens + event.step.tokenUsage.inputTokens,
                    outputTokens:
                      liveRun.totalTokens.outputTokens + event.step.tokenUsage.outputTokens,
                    totalTokens:
                      liveRun.totalTokens.totalTokens + event.step.tokenUsage.totalTokens,
                  }
                : liveRun.totalTokens,
            };
            if (event.step.phase === 'final') {
              liveRun.finalAnswer = event.step.content;
            }
            setActiveRun({ ...liveRun });
          } else if (event.type === 'artifact_created') {
            liveRun = {
              ...liveRun,
              artifacts: [...liveRun.artifacts, event.artifact],
            };
            setActiveRun({ ...liveRun });
          } else if (event.type === 'run_completed') {
            liveRun = event.result;
            upsertRun(event.result);
          } else if (event.type === 'run_error') {
            setErrorMessage(event.error);
            if (event.result) {
              upsertRun(event.result);
            }
          }
        },
        controller.signal
      );

      if (finalResult) {
        upsertRun(finalResult);
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        setErrorMessage(err instanceof Error ? err.message : 'Agent execution failed.');
      }
    } finally {
      setIsRunning(false);
    }
  };

  const handleStopRun = () => {
    abortControllerRef.current?.abort();
    setIsRunning(false);
  };

  const handleNewAction = () => {
    if (activeTab === 'chat') {
      handleCreateNewChat();
      return;
    }
    setActiveTab('workbench');
    setActiveRun(null);
    setComposerGoal('');
    setErrorMessage(null);
  };

  const handleDeleteRun = (runId: string) => {
    setRuns((prev) => prev.filter((r) => r.runId !== runId));
    if (activeRun?.runId === runId) {
      setActiveRun(null);
    }
  };

  const handleClearHistory = () => {
    setRuns([]);
    setActiveRun(null);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopBar activeTab={activeTab} onSelectTab={setActiveTab} onNewAction={handleNewAction} />

      <div className="flex-1">
        {activeTab === 'chat' && (
          <ChatView
            threads={chatThreads}
            activeThread={activeChatThread}
            onSelectThread={(id) => setActiveChatId(id)}
            onCreateNewChat={handleCreateNewChat}
            onDeleteThread={handleDeleteThread}
            onUpdateThread={handleUpdateThread}
          />
        )}

        {activeTab === 'workbench' && (
          <WorkbenchView
            capabilities={capabilities}
            runs={runs}
            activeRun={activeRun}
            isRunning={isRunning}
            errorMessage={errorMessage}
            composerGoal={composerGoal}
            onComposerGoalChange={setComposerGoal}
            onSelectRun={(run) => {
              setActiveRun(run);
              setErrorMessage(run.errorMessage ?? null);
            }}
            onDeleteRun={handleDeleteRun}
            onClearHistory={handleClearHistory}
            onStartRun={handleStartRun}
            onStopRun={handleStopRun}
          />
        )}

        {activeTab === 'tools' && (
          <ToolsRegistryView tools={capabilities?.tools ?? []} />
        )}

        {activeTab === 'router' && (
          <ModelRouterView providers={capabilities?.providers ?? []} />
        )}

        {activeTab === 'android' && <AndroidExportView />}
      </div>
    </div>
  );
}