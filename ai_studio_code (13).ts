import { validateSafeExternalUrl } from '../utils/ssrf.ts';
import type { AgentTool } from './types.ts';

export const publicApiTool: AgentTool = {
  name: 'fetch_public_api',
  category: 'web',
  description:
    'Perform an HTTP GET request to a public JSON REST API (for example Open-Meteo weather, ExchangeRate-API, Wikipedia REST API, HackerNews Firebase API, or GitHub public API) and return parsed JSON.',
  parameters: {
    url: {
      type: 'string',
      description: 'Public HTTPS/HTTP REST API endpoint returning JSON.',
    },
  },
  required: ['url'],
  enabledByDefault: true,
  execute: async (args, context) => {
    const rawUrl = typeof args.url === 'string' ? args.url.trim() : '';
    const validatedUrl = await validateSafeExternalUrl(rawUrl);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    try {
      const response = await fetch(validatedUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'MeridianAgent/1.0',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        throw new Error('Redirects are blocked on API calls; call the final API URL directly.');
      }

      if (!response.ok) {
        throw new Error(`API returned HTTP ${response.status} ${response.statusText}`);
      }

      const rawText = await response.text();
      if (rawText.length > 250000) {
        throw new Error('API response exceeded 250KB safety limit.');
      }

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(rawText);
      } catch {
        throw new Error('Response body was not valid JSON.');
      }

      if (context.onGroundingSources) {
        context.onGroundingSources([
          {
            title: `API: ${validatedUrl.hostname}${validatedUrl.pathname}`,
            uri: validatedUrl.toString(),
            sourceType: 'public_api',
          },
        ]);
      }

      return {
        url: validatedUrl.toString(),
        status: response.status,
        data: parsedJson,
      };
    } finally {
      clearTimeout(timeout);
    }
  },
};