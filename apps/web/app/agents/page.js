import { Reference } from '../guide/reference';
import { agents, guide, pageMetadata } from '../site';
import { introduction, questions } from './content';

export const metadata = pageMetadata(agents);

export default function AgentGuide() {
  return <Reference page={agents} introduction={introduction} questions={questions} related={guide} />;
}
