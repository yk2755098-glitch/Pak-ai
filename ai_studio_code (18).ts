import { Type, type FunctionDeclaration, type Schema } from '@google/genai';
import type { ToolDefinitionSummary, ToolExecutionRecord, ToolParameterProperty } from '../../shared/types.ts';
import { dataAnalysisTool } from './dataAnalysisTool.ts';
import { datetimeTool } from './datetimeTool.ts';
import { fetchUrlTool } from './fetchUrlTool.ts';
import { mathTool } from './mathTool.ts';
import { publicApiTool } from './publicApiTool.ts';
import { reportTool } from './reportTool.ts';
import type { AgentTool, ToolExecutionContext } from './types.ts';
import { webSearchTool } from './webSearchTool.ts';

const REGISTERED_TOOLS: AgentTool[] = [
  webSearchTool,
  fetchUrlTool,
  publicApiTool,
  mathTool,
  datetimeTool,
  dataAnalysisTool,
  reportTool,
];

function mapTypeToGemini(type: ToolParameterProperty['type']): Type {
  switch (type) {
    case 'string':
      return Type.STRING;
    case 'number':
      return Type.NUMBER;
    case 'integer':
      return Type.INTEGER;
    case 'boolean':
      return Type.BOOLEAN;
    case 'array':
      return Type.ARRAY;
    case 'object':
      return Type.OBJECT;
    default:
      return Type.STRING;
  }
}

export class ToolRegistry {
  private readonly tools = new Map<string, AgentTool>();

  constructor(tools: AgentTool[] = REGISTERED_TOOLS) {
    for (const tool of tools) {
      this.tools.set(tool.name, tool);
    }
  }

  listSummaries(): ToolDefinitionSummary[] {
    return Array.from(this.tools.values()).map((tool) => ({
      name: tool.name,
      category: tool.category,
      description: tool.description,
      parameters: tool.parameters,
      required: tool.required,
      enabledByDefault: tool.enabledByDefault,
    }));
  }

  getEnabledTools(enabledNames?: string[]): AgentTool[] {
    if (!enabledNames || enabledNames.length === 0) {
      return Array.from(this.tools.values()).filter((t) => t.enabledByDefault);
    }
    const allowed = new Set(enabledNames);
    return Array.from(this.tools.values()).filter((t) => allowed.has(t.name));
  }

  getTool(name: string): AgentTool | undefined {
    return this.tools.get(name);
  }

  toGeminiFunctionDeclarations(tools: AgentTool[]): FunctionDeclaration[] {
    return tools.map((tool) => {
      const properties: Record<string, Schema> = {};
      for (const [key, prop] of Object.entries(tool.parameters)) {
        properties[key] = {
          type: mapTypeToGemini(prop.type),
          description: prop.description,
          ...(prop.enum ? { enum: prop.enum } : {}),
        };
      }
      return {
        name: tool.name,
        description: tool.description,
        parameters: {
          type: Type.OBJECT,
          properties,
          required: tool.required,
        },
      };
    });
  }

  async executeTool(
    toolCallId: string,
    toolName: string,
    args: Record<string, unknown>,
    context: ToolExecutionContext
  ): Promise<ToolExecutionRecord> {
    const startedAt = Date.now();
    const tool = this.tools.get(toolName);

    if (!tool) {
      return {
        id: toolCallId,
        toolName,
        args,
        success: false,
        output: null,
        error: `Tool "${toolName}" is not registered.`,
        durationMs: Date.now() - startedAt,
      };
    }

    try {
      const output = await tool.execute(args, context);
      return {
        id: toolCallId,
        toolName,
        args,
        success: true,
        output,
        durationMs: Date.now() - startedAt,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unknown tool execution failure';
      return {
        id: toolCallId,
        toolName,
        args,
        success: false,
        output: null,
        error: message,
        durationMs: Date.now() - startedAt,
      };
    }
  }
}

export const defaultToolRegistry = new ToolRegistry();