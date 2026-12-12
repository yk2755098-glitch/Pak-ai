import type { AgentTool } from './types.ts';

export const datetimeTool: AgentTool = {
  name: 'get_current_datetime',
  category: 'utility',
  description:
    'Get the exact current date, time, day of week, and Unix timestamp in UTC and an optional IANA timezone (e.g. America/New_York, Europe/London, Asia/Tokyo).',
  parameters: {
    timezone: {
      type: 'string',
      description: 'Optional IANA timezone string, defaults to UTC.',
    },
  },
  required: [],
  enabledByDefault: true,
  execute: async (args) => {
    const requestedTz = typeof args.timezone === 'string' && args.timezone.trim() ? args.timezone.trim() : 'UTC';
    const now = new Date();

    let formattedLocal: string;
    let resolvedTimezone = requestedTz;
    try {
      formattedLocal = new Intl.DateTimeFormat('en-US', {
        timeZone: requestedTz,
        dateStyle: 'full',
        timeStyle: 'long',
      }).format(now);
    } catch {
      resolvedTimezone = 'UTC';
      formattedLocal = new Intl.DateTimeFormat('en-US', {
        timeZone: 'UTC',
        dateStyle: 'full',
        timeStyle: 'long',
      }).format(now);
    }

    return {
      isoUtc: now.toISOString(),
      unixSeconds: Math.floor(now.getTime() / 1000),
      timezone: resolvedTimezone,
      formatted: formattedLocal,
    };
  },
};