import { introduction, questions } from '../guide/content';
import { absolute, guide, studio } from '../site';

export const dynamic = 'force-static';

export function GET() {
  const text = [
    '# Bonsai – Solana backtesting guide',
    introduction,
    '[Try the public agent demo](' + absolute('/#agent') + ')',
    '[Open Studio](' + absolute(studio.path) + ') · [Read the guide](' + absolute(guide.path) + ')',
    ...questions.flatMap(({ question, answer }) => [
      '## ' + question,
      Array.isArray(answer) ? answer.map((step, i) => i + 1 + '. ' + step).join('\n') : answer,
    ]),
  ];
  return new Response(text.join('\n\n') + '\n', {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'X-Robots-Tag': 'noindex',
      Link: '<' + absolute(guide.path) + '>; rel="canonical"',
    },
  });
}
