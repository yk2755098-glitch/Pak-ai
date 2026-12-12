import type { AgentTool } from './types.ts';

function computeNumericStats(values: number[]) {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const sum = values.reduce((acc, v) => acc + v, 0);
  const mean = sum / values.length;
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  const variance = values.reduce((acc, v) => acc + (v - mean) ** 2, 0) / values.length;

  return {
    count: values.length,
    sum,
    mean: Number(mean.toFixed(4)),
    median: Number(median.toFixed(4)),
    min: sorted[0],
    max: sorted[sorted.length - 1],
    stdDev: Number(Math.sqrt(variance).toFixed(4)),
  };
}

export const dataAnalysisTool: AgentTool = {
  name: 'analyze_dataset',
  category: 'data',
  description:
    'Analyze a JSON array of numbers or objects to compute exact descriptive statistics (count, sum, mean, median, min, max, standard deviation) and optional category grouping.',
  parameters: {
    recordsJson: {
      type: 'string',
      description: 'JSON string representing an array of numbers or an array of objects.',
    },
    numericField: {
      type: 'string',
      description: 'When recordsJson is an array of objects, the field name containing numeric values to summarize.',
    },
    groupByField: {
      type: 'string',
      description: 'Optional object field name to group records by and compute per-group counts and sums.',
    },
  },
  required: ['recordsJson'],
  enabledByDefault: true,
  execute: async (args) => {
    const rawJson = typeof args.recordsJson === 'string' ? args.recordsJson.trim() : '';
    if (!rawJson) {
      throw new Error('recordsJson must be a non-empty JSON array string.');
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new Error('recordsJson is not valid JSON.');
    }

    if (!Array.isArray(parsed) || parsed.length === 0) {
      throw new Error('recordsJson must parse to a non-empty JSON array.');
    }

    const numericField = typeof args.numericField === 'string' ? args.numericField.trim() : '';
    const groupByField = typeof args.groupByField === 'string' ? args.groupByField.trim() : '';

    if (typeof parsed[0] === 'number') {
      const numbers = parsed.filter((item): item is number => typeof item === 'number' && Number.isFinite(item));
      return {
        totalRecords: parsed.length,
        validNumericRecords: numbers.length,
        statistics: computeNumericStats(numbers),
      };
    }

    const objects = parsed.filter(
      (item): item is Record<string, unknown> => typeof item === 'object' && item !== null && !Array.isArray(item)
    );

    const values: number[] = [];
    if (numericField) {
      for (const obj of objects) {
        const val = obj[numericField];
        if (typeof val === 'number' && Number.isFinite(val)) {
          values.push(val);
        }
      }
    }

    const groups: Record<string, { count: number; sum: number }> = {};
    if (groupByField) {
      for (const obj of objects) {
        const key = String(obj[groupByField] ?? 'unknown');
        if (!groups[key]) {
          groups[key] = { count: 0, sum: 0 };
        }
        groups[key].count += 1;
        if (numericField && typeof obj[numericField] === 'number' && Number.isFinite(obj[numericField] as number)) {
          groups[key].sum += obj[numericField] as number;
        }
      }
    }

    return {
      totalRecords: objects.length,
      numericField: numericField || null,
      statistics: numericField ? computeNumericStats(values) : null,
      ...(groupByField ? { groupedBy: groupByField, groups } : {}),
    };
  },
};