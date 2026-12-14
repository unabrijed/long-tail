import { absolute, studio } from './site';

const website = {
  '@type': 'WebSite',
  '@id': absolute('/#website'),
  url: absolute('/'),
  name: 'Bonsai',
  inLanguage: 'en',
};

const application = {
  '@type': 'WebApplication',
  '@id': absolute('/#app'),
  name: 'Bonsai',
  url: absolute('/'),
  description: studio.description,
  image: absolute(studio.image),
  applicationCategory: 'FinanceApplication',
  operatingSystem: 'Any',
  browserRequirements: 'Requires JavaScript',
  isPartOf: { '@id': website['@id'] },
};

export function StructuredData({ page, questions }) {
  const document = {
    '@type': questions ? 'FAQPage' : 'WebPage',
    '@id': absolute(page.path + '#page'),
    url: absolute(page.path),
    name: page.title,
    description: page.description,
    image: absolute(page.image),
    inLanguage: 'en',
    isPartOf: { '@id': website['@id'] },
    about: { '@id': application['@id'] },
    mainEntity: questions
      ? questions.map(({ id, question, answer, code }) => ({
          '@type': 'Question',
          url: absolute(page.path + '#' + id),
          name: question,
          acceptedAnswer: { '@type': 'Answer', text: [answer, code].flat().filter(Boolean).join(' ') },
        }))
      : { '@id': application['@id'] },
  };
  const data = { '@context': 'https://schema.org', '@graph': [website, application, document] };
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    />
  );
}
