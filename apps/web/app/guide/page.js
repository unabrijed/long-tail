import { agents, guide, pageMetadata } from '../site';
import { introduction, questions } from './content';
import { Reference } from './reference';

export const metadata = pageMetadata(guide);

export default function Guide() {
  return <Reference page={guide} introduction={introduction} questions={questions} related={agents} />;
}
