import type {
  AgentCapabilitiesResponse,
  AgentRunRequest,
  AgentRunResult,
  AgentStreamEvent,
  ChatRequest,
  ChatResponse,
  RoutingDecision,
  RoutingPolicy,
  ToolExecutionRecord,
} from '../../shared/types.ts';

export interface AndroidExportPayload {
  baseUrl: string;
  endpoints: {
    chat: string;
    runSync: string;
    runStream: string;
    capabilities: string;
  };
  files: Record<string, string>;
}

export async function sendChatMessage(
  payload: ChatRequest,
  signal?: AbortSignal
): Promise<ChatResponse> {
  const res = await fetch('/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });

  let data: (ChatResponse & { error?: string }) | null = null;
  try {
    data = (await res.json()) as ChatResponse & { error?: string };
  } catch {
    data = null;
  }

  if (!res.ok) {
    throw new Error(data?.error || `Chat request failed (HTTP ${res.status})`);
  }

  if (!data || typeof data.reply !== 'string') {
    throw new Error('Unexpected response format from chat API.');
  }

  return data;
}

export async function fetchCapabilities(): Promise<AgentCapabilitiesResponse> {
  const res = await fetch('/api/agent/capabilities');
  if (!res.ok) {
    throw new Error(`Failed to load agent capabilities (HTTP ${res.status})`);
  }
  return res.json() as Promise<AgentCapabilitiesResponse>;
}

export async function previewRouting(
  goal: string,
  routingPolicy: RoutingPolicy
): Promise<RoutingDecision> {
  const res = await fetch('/api/agent/route-preview', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ goal, routingPolicy }),
  });
  const data = (await res.json()) as RoutingDecision & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Router preview failed (HTTP ${res.status})`);
  }
  return data;
}

export async function testToolExecution(
  toolName: string,
  args: Record<string, unknown>
): Promise<ToolExecutionRecord> {
  const res = await fetch('/api/agent/tools/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ toolName, args }),
  });
  const data = (await res.json()) as ToolExecutionRecord & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Tool test failed (HTTP ${res.status})`);
  }
  return data;
}

export async function fetchAndroidExport(): Promise<AndroidExportPayload> {
  const res = await fetch('/api/agent/export/android');
  if (!res.ok) {
    throw new Error(`Failed to load Android export kit (HTTP ${res.status})`);
  }
  return res.json() as Promise<AndroidExportPayload>;
}

export async function streamAgentRun(
  request: AgentRunRequest,
  onEvent: (event: AgentStreamEvent) => void,
  signal?: AbortSignal
): Promise<AgentRunResult | null> {
  const response = await fetch('/api/agent/run/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  });

  if (!response.ok) {
    let errorMsg = `Agent request failed (HTTP ${response.status})`;
    try {
      const errJson = (await response.json()) as { error?: string };
      if (errJson.error) errorMsg = errJson.error;
    } catch {
      // ignore json parse error
    }
    throw new Error(errorMsg);
  }

  if (!response.body) {
    throw new Error('Streaming response body unavailable.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalResult: AgentRunResult | null = null;

  const processBlock = (block: string) => {
    const lines = block.split('\n');
    let dataLine = '';
    for (const line of lines) {
      if (line.startsWith('data:')) {
        dataLine += line.slice(5).trim();
      }
    }
    if (!dataLine) return;

    try {
      const parsed = JSON.parse(dataLine) as AgentStreamEvent;
      onEvent(parsed);
      if (parsed.type === 'run_completed') {
        finalResult = parsed.result;
      } else if (parsed.type === 'run_error' && parsed.result) {
        finalResult = parsed.result;
      }
    } catch {
      // ignore malformed SSE chunk
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let separatorIndex = buffer.indexOf('\n\n');
    while (separatorIndex !== -1) {
      const block = buffer.slice(0, separatorIndex);
      buffer = buffer.slice(separatorIndex + 2);
      processBlock(block);
      separatorIndex = buffer.indexOf('\n\n');
    }
  }

  if (buffer.trim()) {
    processBlock(buffer);
  }

  return finalResult;
}