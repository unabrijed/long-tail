import { ArrowRight, ArrowUp, FileText } from 'lucide-react';
import { guide, pageMetadata } from '../site';
import { StructuredData } from '../structured-data';
import { introduction, questions } from './content';
import styles from './guide.module.css';

export const metadata = pageMetadata(guide);

export default function Guide() {
  return (
    <>
      <StructuredData page={guide} questions={questions} />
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
          <h1>Solana backtesting guide</h1>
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
            {questions.map(({ id, question, answer }) => (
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
              </section>
            ))}
            <footer>
              <a href="/#agent">
                Try the agent <ArrowRight />
              </a>
              <a href={guide.markdown}>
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
