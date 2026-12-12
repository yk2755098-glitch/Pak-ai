import { evaluateMathExpression } from '../utils/safeMath.ts';
import type { AgentTool } from './types.ts';

export const mathTool: AgentTool = {
  name: 'calculate_expression',
  category: 'compute',
  description:
    'Safely evaluate deterministic mathematical expressions including arithmetic (+, -, *, /, ^, %), parentheses, constants (pi, e), and functions (sqrt, abs, round, floor, ceil, log, ln, sin, cos, tan, pow, min, max). Use this instead of mental math for accuracy.',
  parameters: {
    expression: {
      type: 'string',
      description: 'Mathematical expression to evaluate, e.g. "(145000 * 1.07^5) - 145000" or "round(sqrt(144) / 3.5, 2)".',
    },
    unit: {
      type: 'string',
      description: 'Optional unit label for clarity in output (e.g. USD, %, ms, kg).',
    },
  },
  required: ['expression'],
  enabledByDefault: true,
  execute: async (args) => {
    const expression = typeof args.expression === 'string' ? args.expression.trim() : '';
    const unit = typeof args.unit === 'string' ? args.unit.trim() : undefined;

    const value = evaluateMathExpression(expression);
    return {
      expression,
      result: value,
      formatted: unit ? `${value} ${unit}` : String(value),
      ...(unit ? { unit } : {}),
    };
  },
};