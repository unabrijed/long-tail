import { ArrowRight, ArrowUp, FileText } from 'lucide-react';
import { StructuredData } from '../structured-data';
import styles from './guide.module.css';

export function Reference({ page, introduction, questions, related }) {
  return (
    <>
      <StructuredData page={page} questions={questions} />
      <header className={styles.header} id="top">
        <a className="brand" href="/" aria-label="Bonsai home">
          <img src="/bonsai.svg" width="32" height="32" alt="" />
          Bonsai
        </a>
        <a className={styles.open} href="/">
          Open Studio <ArrowRight />
        </a>
      </header>
      <main className={styles.guide}>
        <div className={styles.intro}>
          <img
            className={styles.landscape}
            src="/ridge.svg"
            width="1050"
            height="210"
            alt=""
            fetchPriority="high"
          />
          <h1>{page.heading}</h1>
          <p>{introduction}</p>
        </div>
        <div className={styles.body}>
          <nav aria-label="On this page">
            <strong>On this page</strong>
            {questions.map(({ id, topic }) => (
              <a key={id} href={'#' + id}>
                {topic}
              </a>
            ))}
          </nav>
          <article>
            {questions.map(({ id, question, answer, code, link }) => (
              <section id={id} key={id}>
                <h2>{question}</h2>
                {Array.isArray(answer) ? (
                  <ol>
                    {answer.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                ) : (
                  <p>{answer}</p>
                )}
                {code && (
                  <pre>
                    <code>{code}</code>
                  </pre>
                )}
                {link && (
                  <a href={link.href}>
                    {link.label} <ArrowRight />
                  </a>
                )}
              </section>
            ))}
            <footer>
              <a href="/#agent">
                Try the agent <ArrowRight />
              </a>
              <a href={related.path}>{related.heading}</a>
              <a href={page.markdown}>
                <FileText /> Markdown guide
              </a>
              <a href="#top">
                Back to top <ArrowUp />
              </a>
            </footer>
          </article>
        </div>
      </main>
    </>
  );
}
