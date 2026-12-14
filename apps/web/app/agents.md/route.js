import { introduction, questions } from '../agents/content';
import { referenceMarkdown } from '../markdown';
import { agents, guide } from '../site';

export const dynamic = 'force-static';

export function GET() {
  return referenceMarkdown(agents, introduction, questions, guide);
}
