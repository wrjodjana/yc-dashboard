import { useMemo } from "react";
import Markdown, { defaultUrlTransform, type Components } from "react-markdown";
import { Link } from "react-router-dom";
import remarkGfm from "remark-gfm";
import { addContext, contextStore, describeStep, hostOf, mentioned, type Answer, type Asked } from "../lib/ask";
import { useIndex } from "../lib/data";
import { useLocalStore } from "../lib/localStore";
import { useLinkTo, useOpenCompany } from "../lib/nav";
import { ChevronIcon } from "./icons";
import { Logo } from "./Logo";

const MAX_COMPARE = 4;

const keepOwnLinks = (url: string) => (/^(company|group):/.test(url) ? url : defaultUrlTransform(url));

function useAnswerComponents(): Components {
  const index = useIndex();
  const linkTo = useLinkTo();
  const [, open] = useOpenCompany();
  return {
    a: ({ href = "", children }) => {
      const [kind, id = ""] = href.split(/:(.*)/s);
      if (kind === "company") {
        const company = index.bySlug.get(id);
        if (!company) return <>{children}</>;
        return (
          <button type="button" className="company-link" onClick={() => open(company.slug)}>
            <Logo src={company.logo} name={company.name} size={16} />
            {children}
          </button>
        );
      }
      if (kind === "group") {
        const group = index.group.get(id);
        return group ? <Link to={linkTo(`/${group.industry}/${group.id}`)}>{children}</Link> : <>{children}</>;
      }
      return (
        <a href={href} target="_blank" rel="noreferrer">
          {children}
        </a>
      );
    },
    img: () => null,
    table: ({ children }) => (
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Comparison table">
        <table>{children}</table>
      </div>
    ),
  };
}

export function Exchange({ turn, answer, streaming }: { turn: Asked; answer: Answer; streaming: boolean }) {
  const components = useAnswerComponents();
  const changes = [turn.added.length > 0 && `Added ${turn.added.join(", ")}`, turn.removed.length > 0 && `Removed ${turn.removed.join(", ")}`].filter(Boolean).join(" · ");
  return (
    <article className="exchange">
      <header>
        <h2 className="question">{turn.question}</h2>
        {changes && <p className="context-note">{changes}</p>}
      </header>
      <div className="answer" aria-busy={streaming}>
        <Steps answer={answer} streaming={streaming} />
        {answer.text && (
          <div className="markdown">
            <Markdown remarkPlugins={[remarkGfm]} urlTransform={keepOwnLinks} components={components}>
              {answer.text}
            </Markdown>
          </div>
        )}
        {!streaming && <AnswerFooter answer={answer} />}
      </div>
    </article>
  );
}

function Steps({ answer, streaming }: { answer: Answer; streaming: boolean }) {
  const index = useIndex();
  const steps = useMemo(() => [...new Set(answer.steps.map((s) => describeStep(index, s)))], [answer.steps, index]);
  if (streaming && !answer.text) {
    return (
      <div className="steps">
        {steps.length > 0 && (
          <ul>
            {steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        )}
        <p className="thinking">Thinking…</p>
      </div>
    );
  }
  if (!steps.length) return null;
  return (
    <details className="steps">
      <summary>
        <ChevronIcon open={false} />
        {steps.length === 1 ? steps[0] : `${steps[0]} and ${steps.length - 1} more ${steps.length === 2 ? "step" : "steps"}`}
      </summary>
      <ul>
        {steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ul>
    </details>
  );
}

function AnswerFooter({ answer }: { answer: Answer }) {
  const index = useIndex();
  const linkTo = useLinkTo();
  const inChat = useLocalStore(contextStore);
  const companies = useMemo(() => mentioned(index, answer.text), [index, answer.text]);
  const fresh = companies.filter((c) => !inChat.includes(c.id));
  if (!companies.length && !answer.sources.length) return null;
  return (
    <footer className="answer-footer">
      {answer.sources.length > 0 && (
        <p className="sources">
          <span>{answer.sources.length === 1 ? "Source" : "Sources"}</span>
          {answer.sources.map((s) => (
            <a key={s.url} href={s.url} target="_blank" rel="noreferrer" title={hostOf(s.url)}>
              {s.title}
            </a>
          ))}
        </p>
      )}
      {companies.length > 0 && (
        <p className="next">
          {companies.length >= 2 && companies.length <= MAX_COMPARE && <Link to={linkTo("/compare", { cmp: companies.map((c) => c.id).join(",") })}>Open side by side</Link>}
          {fresh.length > 0 && (
            <button type="button" onClick={() => addContext(fresh.map((c) => c.id))}>
              {fresh.length === 1 ? `Keep ${fresh[0]!.name} in this chat` : `Keep these ${fresh.length} companies in this chat`}
            </button>
          )}
        </p>
      )}
    </footer>
  );
}
