import { introduction, questions } from '../guide/content';
import { referenceMarkdown } from '../markdown';
import { agents, guide } from '../site';

export const dynamic = 'force-static';

export function GET() {
  return referenceMarkdown(guide, introduction, questions, agents);
}
