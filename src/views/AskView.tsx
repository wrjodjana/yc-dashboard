import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { CompanyPicker } from "../components/CompanyPicker";
import { Exchange } from "../components/Exchange";
import { Focus } from "../components/Focus";
import { ChatIcon, CloseIcon, SendIcon, StopIcon } from "../components/icons";
import { Logo } from "../components/Logo";
import {
  CHAT_URL,
  ChatError,
  NO_CHAT,
  chatStore,
  contextStore,
  keyStore,
  turnAnswers,
  sendChat,
  toggleContext,
  userTurn,
  type Answer,
  type Asked,
  type Step,
} from "../lib/ask";
import { useIndex } from "../lib/data";
import { useLocalStore } from "../lib/localStore";
import { number } from "../lib/labels";
import { useOpenCompany } from "../lib/nav";
import type { Company } from "../lib/types";

type Pending = { turn: Asked; text: string; steps: Step[] };

export function AskView() {
  const password = useLocalStore(keyStore);
  const [rejected, setRejected] = useState<string | null>(null);
  if (!CHAT_URL) {
    return (
      <div className="view centered">
        <h1>Ask</h1>
        <p className="muted">The chat is not set up on this copy of the site.</p>
      </div>
    );
  }
  if (!password) return <Unlock wrong={rejected !== null} />;
  return (
    <Chat
      password={password}
      initialDraft={rejected ?? ""}
      onWrongPassword={(question) => {
        setRejected(question);
        keyStore.set("");
      }}
    />
  );
}

function Unlock({ wrong = false }: { wrong?: boolean }) {
  const [value, setValue] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (value.trim()) keyStore.set(value.trim());
  };
  return (
    <div className="view centered">
      <form className="unlock" onSubmit={submit}>
        <ChatIcon size={22} />
        <h1>Ask</h1>
        <p className="muted">Research and compare the companies here with Claude. Enter the password you were given.</p>
        <input type="password" className="field" aria-label="Password" placeholder="Password" autoComplete="current-password" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
        {wrong && <p className="error-text">That password did not work.</p>}
        <button type="submit" className="button primary" disabled={!value.trim()}>
          Unlock
        </button>
      </form>
    </div>
  );
}

function Chat({ password, initialDraft, onWrongPassword }: { password: string; initialDraft: string; onWrongPassword: (question: string) => void }) {
  const index = useIndex();
  const chat = useLocalStore(chatStore);
  const context = useLocalStore(contextStore);
  const companies = useMemo(() => context.map((id) => index.byId.get(id)).filter((c): c is Company => Boolean(c)), [context, index]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<{ message: string; question: string } | null>(null);
  const [draft, setDraft] = useState(initialDraft);
  const abort = useRef<AbortController | null>(null);
  const thread = useRef<HTMLDivElement>(null);

  useEffect(() => () => abort.current?.abort(), []);

  const count = chat.turns.length + (pending ? 1 : 0);
  useLayoutEffect(() => {
    if (count > 0) thread.current?.querySelector(".exchange:last-of-type")?.scrollIntoView({ block: "start" });
  }, [count]);

  const answers = useMemo(() => turnAnswers(chat), [chat]);

  const send = async (question: string) => {
    const q = question.trim();
    if (!q || pending) return;
    const { message, turn } = userTurn(index, q, context, chat.sent);
    const messages = [...chat.messages, message];
    const controller = new AbortController();
    abort.current = controller;
    setError(null);
    setDraft("");
    setPending({ turn, text: "", steps: [] });
    try {
      for await (const event of sendChat(messages, password, controller.signal)) {
        if (event.type === "text") setPending((p) => p && { ...p, text: p.text + event.text });
        else if (event.type === "step") setPending((p) => p && { ...p, text: "", steps: [...p.steps, { name: event.name, input: event.input }] });
        else if (event.type === "error") throw new ChatError(event.message);
        else if (event.stopReason === "refusal") throw new ChatError("Claude declined to answer this. Try asking it another way.");
        else {
          chatStore.set({ messages: [...messages, ...event.messages], turns: [...chat.turns, { ...turn, size: 1 + event.messages.length }], sent: context });
          setPending(null);
          return;
        }
      }
      throw new ChatError("The answer stopped before it was complete. Try again.");
    } catch (e) {
      if (controller.signal.aborted) {
        setDraft(q);
      } else if (e instanceof ChatError && e.wrongPassword) {
        onWrongPassword(q);
        return;
      } else {
        setError({ message: e instanceof ChatError ? e.message : "Something went wrong. Try again.", question: q });
      }
      setPending(null);
    } finally {
      if (abort.current === controller) abort.current = null;
    }
  };

  const exchanges: { turn: Asked; answer: Answer; streaming: boolean }[] = chat.turns.map((turn, i) => ({ turn, answer: answers[i]!, streaming: false }));
  if (pending) exchanges.push({ turn: pending.turn, answer: { text: pending.text, sources: [], steps: pending.steps }, streaming: true });
  const started = exchanges.length > 0;

  const composer = <Composer companies={companies} docked={started} value={draft} onChange={setDraft} onSend={() => send(draft)} onStop={() => abort.current?.abort()} busy={Boolean(pending)} />;
  const failure = error && (
    <div className="notice error" role="alert">
      <span>{error.message}</span>
      <button type="button" className="button" onClick={() => send(error.question)}>
        Try again
      </button>
    </div>
  );

  if (!started) {
    return (
      <div className="view ask">
        <div className="view-heading">
          <h1>Ask about any YC company</h1>
          <p className="ask-intro">
            Claude knows all {number.format(index.dataset.companies.length)} companies on this dashboard, and reads founders, news and websites live.
          </p>
        </div>
        {composer}
        {failure}
        <Focus companies={companies} />
        <Starters companies={companies} onPick={send} />
      </div>
    );
  }

  return (
    <div className="view ask started">
      <header className="ask-header">
        <h1>Ask</h1>
        <button type="button" className="link-button" disabled={Boolean(pending)} onClick={() => (chatStore.set(NO_CHAT), setError(null))}>
          New chat
        </button>
      </header>
      <div className="thread" aria-live="polite" ref={thread}>
        {exchanges.map((e, i) => (
          <Exchange key={i} {...e} />
        ))}
        {failure}
      </div>
      {composer}
    </div>
  );
}

type Starter = { label: string; question: string };

function starters(companies: Company[]): Starter[] {
  const [a, b] = companies;
  if (!a) {
    return [
      { label: "Momentum", question: "Which groups grew the most over the last three batches?" },
      { label: "Gaps", question: "Which groups have few companies but a large market?" },
      { label: "Founders", question: "Who founded the voice AI companies in the latest batch?" },
      { label: "Head to head", question: "Compare the three closest rivals in dental." },
    ];
  }
  if (!b) {
    return [
      { label: "Profile", question: `What does ${a.name} do, who buys it, and who runs it?` },
      { label: "Founders", question: `Who founded ${a.name}, and what did they do before?` },
      { label: "Funding", question: `What is public about ${a.name}'s funding and traction?` },
      { label: "Rivals", question: `Who competes with ${a.name}, inside and outside YC?` },
      { label: "New market", question: `Which other market could ${a.name} sell to, and what would change?` },
    ];
  }
  const them = companies.length === 2 ? `${a.name} and ${b.name}` : "these companies";
  return [
    { label: "Side by side", question: `Compare ${them}: product, buyer, pricing, team and traction.` },
    { label: "Founders", question: `Compare the founders of ${them}. Who fits their market best?` },
    { label: "Overlap", question: `Where do ${them} compete directly, and where do they not?` },
    { label: "Best bet", question: `Which of ${them} would you back, and why?` },
  ];
}

function Starters({ companies, onPick }: { companies: Company[]; onPick: (q: string) => void }) {
  return (
    <ul className="starters" aria-label="Starting points">
      {starters(companies).map((s) => (
        <li key={s.label}>
          <button type="button" onClick={() => onPick(s.question)}>
            <span className="starter-label">{s.label}</span>
            <span>{s.question}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const SHOWN_CHIPS = 4;

type ComposerProps = { companies: Company[]; docked: boolean; value: string; onChange: (v: string) => void; onSend: () => void; onStop: () => void; busy: boolean };

function Composer({ companies, docked, value, onChange, onSend, onStop, busy }: ComposerProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [, open] = useOpenCompany();
  const [showAll, setShowAll] = useState(false);
  const removeAll = () => {
    contextStore.set([]);
    setShowAll(false);
    ref.current?.focus();
  };
  const hidden = showAll ? 0 : Math.max(0, companies.length - SHOWN_CHIPS);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [value]);
  return (
    <div className={`composer${docked ? " docked" : ""}`}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) onSend();
        }}
      >
        <textarea
          ref={ref}
          rows={1}
          autoFocus
          aria-label="Question"
          placeholder={companies.length === 1 ? `Ask about ${companies[0]!.name}` : companies.length ? "Ask about these companies" : "Ask about a company, a group or a trend"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (!busy) onSend();
            }
          }}
        />
        <div className="composer-row">
          <section aria-label="Companies in this chat">
            <ul>
              {companies.slice(hidden).map((c) => (
                <li key={c.id} className="context-chip">
                  <button type="button" className="context-chip-name" onClick={() => open(c.slug)}>
                    <Logo src={c.logo} name={c.name} size={16} />
                    {c.name}
                  </button>
                  <button type="button" className="context-chip-remove" aria-label={`Remove ${c.name} from the chat`} onClick={() => toggleContext(c.id)}>
                    <CloseIcon />
                  </button>
                </li>
              ))}
              {companies.length > SHOWN_CHIPS && (
                <li>
                  <button type="button" className="chips-more" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)}>
                    {showAll ? "Show fewer" : `${hidden} more`}
                  </button>
                </li>
              )}
              {companies.length > 1 && (
                <li>
                  <button type="button" className="chips-more" aria-label="Remove all companies from the chat" onClick={removeAll}>
                    Remove all
                  </button>
                </li>
              )}
              <li>
                <CompanyPicker chosen={companies} up={docked} />
              </li>
            </ul>
          </section>
          {busy ? (
            <button type="button" className="send" aria-label="Stop" onClick={onStop}>
              <StopIcon />
            </button>
          ) : (
            <button type="submit" className="send" aria-label="Send" disabled={!value.trim()}>
              <SendIcon />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
