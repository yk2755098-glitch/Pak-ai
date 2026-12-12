import crypto from 'node:crypto';
import type { ReportArtifact } from '../../shared/types.ts';
import type { AgentTool } from './types.ts';

export const reportTool: AgentTool = {
  name: 'save_structured_report',
  category: 'artifact',
  description:
    'Save a structured, downloadable Markdown deliverable report artifact for the user when completing research, architecture plans, or multi-step analyses.',
  parameters: {
    title: {
      type: 'string',
      description: 'Concise report title.',
    },
    summary: {
      type: 'string',
      description: 'Executive summary (1-3 sentences).',
    },
    markdownBody: {
      type: 'string',
      description: 'Complete Markdown body of the deliverable report.',
    },
  },
  required: ['title', 'summary', 'markdownBody'],
  enabledByDefault: true,
  execute: async (args, context) => {
    const title = typeof args.title === 'string' ? args.title.trim() : 'Agent Report';
    const summary = typeof args.summary === 'string' ? args.summary.trim() : '';
    const markdownBody = typeof args.markdownBody === 'string' ? args.markdownBody.trim() : '';

    if (!markdownBody) {
      throw new Error('markdownBody cannot be empty.');
    }

    const artifact: ReportArtifact = {
      id: `art_${crypto.randomBytes(4).toString('hex')}`,
      title,
      summary,
      markdown: `# ${title}\n\n${summary ? `> ${summary}\n\n` : ''}${markdownBody}`,
      createdAt: new Date().toISOString(),
    };

    if (context.onArtifactCreated) {
      context.onArtifactCreated(artifact);
    }

    return {
      saved: true,
      artifactId: artifact.id,
      title: artifact.title,
      characterCount: artifact.markdown.length,
    };
  },
};