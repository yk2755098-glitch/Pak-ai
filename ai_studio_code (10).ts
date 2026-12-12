import type { GroundingSource, ReportArtifact, ToolParameterProperty } from '../../shared/types.ts';

export interface ToolExecutionContext {
  runId: string;
  onGroundingSources?: (sources: GroundingSource[]) => void;
  onArtifactCreated?: (artifact: ReportArtifact) => void;
}

export interface AgentTool {
  name: string;
  category: 'search' | 'web' | 'compute' | 'data' | 'utility' | 'artifact';
  description: string;
  parameters: Record<string, ToolParameterProperty>;
  required: string[];
  enabledByDefault: boolean;
  execute: (args: Record<string, unknown>, context: ToolExecutionContext) => Promise<unknown>;
}