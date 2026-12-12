import { validateSafeExternalUrl } from '../utils/ssrf.ts';
import type { AgentTool } from './types.ts';

function extractReadableTextFromHtml(html: string): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';

  const withoutScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg[\s\S]*?<\/svg>/gi, ' ');

  const text = withoutScripts
    .replace(/<\/(p|div|h1|h2|h3|h4|h5|h6|li|tr|section|article|br)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();

  return { title, text };
}

export const fetchUrlTool: AgentTool = {
  name: 'fetch_url_content',
  category: 'web',
  description:
    'Fetch and extract readable text content from a public HTTP or HTTPS webpage URL. Useful for reading full articles, documentation, or specifications.',
  parameters: {
    url: {
      type: 'string',
      description: 'Public HTTP or HTTPS URL to fetch.',
    },
    maxChars: {
      type: 'integer',
      description: 'Maximum characters of extracted text to return (default 8000, max 16000).',
    },
  },
  required: ['url'],
  enabledByDefault: true,
  execute: async (args, context) => {
    const rawUrl = typeof args.url === 'string' ? args.url.trim() : '';
    const requestedMax = typeof args.maxChars === 'number' ? args.maxChars : 8000;
    const maxChars = Math.min(Math.max(500, Math.floor(requestedMax)), 16000);

    const validatedUrl = await validateSafeExternalUrl(rawUrl);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);

    try {
      const response = await fetch(validatedUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'MeridianAgent/1.0 (+https://example.org)',
          Accept: 'text/html,application/xhtml+xml,text/plain,application/json;q=0.9',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        throw new Error(
          `URL redirected (${response.status}) to ${location ?? 'unknown target'}. Please request the destination URL directly.`
        );
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }

      const contentType = response.headers.get('content-type') ?? 'text/plain';
      const rawBody = await response.text();
      const boundedBody = rawBody.slice(0, 350000);

      let title = validatedUrl.hostname;
      let text = boundedBody;

      if (contentType.includes('text/html') || contentType.includes('application/xhtml+xml')) {
        const parsed = extractReadableTextFromHtml(boundedBody);
        if (parsed.title) title = parsed.title;
        text = parsed.text;
      }

      const truncated = text.length > maxChars;
      const excerpt = text.slice(0, maxChars);

      if (context.onGroundingSources) {
        context.onGroundingSources([
          {
            title,
            uri: validatedUrl.toString(),
            sourceType: 'web_fetch',
          },
        ]);
      }

      return {
        url: validatedUrl.toString(),
        status: response.status,
        contentType,
        title,
        truncated,
        characterCount: excerpt.length,
        content: excerpt,
      };
    } finally {
      clearTimeout(timeout);
    }
  },
};