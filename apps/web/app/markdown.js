import { absolute, studio } from './site';

// Keep plain-text copies readable while directing search results to the HTML pages.
export function markdownResponse(text, canonical) {
  const headers = {
    'Content-Type': 'text/markdown; charset=utf-8',
    'X-Robots-Tag': 'noindex',
  };
  if (canonical) headers.Link = '<' + absolute(canonical) + '>; rel="canonical"';
  return new Response(text.trimEnd() + '\n', { headers });
}

export function referenceMarkdown(page, introduction, questions, related) {
  const sections = questions.flatMap(({ id, question, answer, code, link }) => [
    '## ' + question,
    Array.isArray(answer) ? answer.map((step, i) => i + 1 + '. ' + step).join('\n') : answer,
    ...(code ? ['```\n' + code + '\n```'] : []),
    ...(link ? ['[' + link.label + '](' + absolute(link.href) + ')'] : []),
    '[Source](' + absolute(page.path + '#' + id) + ')',
  ]);
  return markdownResponse(
    [
      '# Bonsai – ' + page.heading,
      introduction,
      '[Try the public agent demo](' + absolute('/#agent') + ')',
      '[Open Studio](' + absolute(studio.path) + ') · [Read the guide](' + absolute(page.path) + ')',
      '[' + related.heading + '](' + absolute(related.markdown) + ')',
      ...sections,
    ].join('\n\n'),
    page.path,
  );
}
