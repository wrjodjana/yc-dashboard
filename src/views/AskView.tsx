import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ChatIcon, CloseIcon, SearchIcon, SendIcon, StopIcon } from "../components/icons";
import { Logo } from "../components/Logo";
import {
  CHAT_URL,
  ChatError,
  MAX_CONTEXT,
  NO_CHAT,
  chatStore,
  contextStore,
  hostOf,
  keyStore,
  readAnswer,
  sendChat,
  toggleContext,
  userTurn,
  type Answer,
  type Turn,
} from "../lib/ask";
import { useIndex } from "../lib/data";
import { useLocalStore } from "../lib/localStore";
import { useOpenCompany } from "../lib/nav";
import type { Company } from "../lib/types";

type Pending = { turn: Turn; text: string; searches: string[] };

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
        <p className="muted">Chat with Claude about the companies here. Enter the password you were given.</p>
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
  const end = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  useEffect(() => () => abort.current?.abort(), []);

  useEffect(() => {
    const main = end.current?.closest(".main");
    if (!main) return;
    const onScroll = () => {
      stick.current = main.scrollHeight - main.scrollTop - main.clientHeight < 120;
    };
    main.addEventListener("scroll", onScroll, { passive: true });
    return () => main.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    const main = end.current?.closest(".main");
    if (main && stick.current) main.scrollTop = main.scrollHeight;
  }, [chat.turns.length, pending, error]);

  const answers = chat.turns.map((_, i) => readAnswer(chat.messages[i * 2 + 1]!.content as Parameters<typeof readAnswer>[0]));

  const send = async (question: string) => {
    const q = question.trim();
    if (!q || pending) return;
    const { message, turn } = userTurn(index, q, context, chat.sent);
    const messages = [...chat.messages, message];
    const controller = new AbortController();
    abort.current = controller;
    stick.current = true;
    setError(null);
    setDraft("");
    setPending({ turn, text: "", searches: [] });
    try {
      for await (const event of sendChat(messages, password, controller.signal)) {
        if (event.type === "text") setPending((p) => p && { ...p, text: p.text + event.text });
        else if (event.type === "search") setPending((p) => p && { ...p, searches: [...p.searches, event.query] });
        else if (event.type === "error") throw new ChatError(event.message);
        else if (event.stopReason === "refusal") throw new ChatError("Claude declined to answer this. Try asking it another way.");
        else {
          chatStore.set({ messages: [...messages, { role: "assistant", content: event.content }], turns: [...chat.turns, turn], sent: context });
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

  const empty = chat.turns.length === 0 && !pending;

  return (
    <div className="view ask">
      <header className="view-header">
        <div className="view-heading">
          <h1>Ask</h1>
          <p className="muted">Add companies, then ask Claude what you want to decide. It reads their YC records and searches the web.</p>
        </div>
        {!empty && (
          <button type="button" className="button" disabled={Boolean(pending)} onClick={() => (chatStore.set(NO_CHAT), setError(null))}>
            New chat
          </button>
        )}
      </header>

      <ContextBar companies={companies} />

      <div className="thread" aria-live="polite">
        {empty && <Starters companies={companies} onPick={send} />}
        {chat.turns.map((turn, i) => (
          <Exchange key={i} turn={turn} answer={answers[i]!} />
        ))}
        {pending && <Exchange turn={pending.turn} answer={{ text: pending.text, sources: [], searches: pending.searches }} streaming />}
        {error && (
          <div className="notice error" role="alert">
            <span>{error.message}</span>
            <button type="button" className="button" onClick={() => send(error.question)}>
              Try again
            </button>
          </div>
        )}
        <div ref={end} />
      </div>

      <Composer value={draft} onChange={setDraft} onSend={() => send(draft)} onStop={() => abort.current?.abort()} busy={Boolean(pending)} />
    </div>
  );
}

function ContextBar({ companies }: { companies: Company[] }) {
  const [, open] = useOpenCompany();
  return (
    <section className="context-bar" aria-label="Companies in this chat">
      <ul className="chip-list">
        {companies.map((c) => (
          <li key={c.id} className="context-chip">
            <button type="button" className="context-chip-name" onClick={() => open(c.slug)}>
              <Logo src={c.logo} name={c.name} size={18} />
              {c.name}
            </button>
            <button type="button" className="context-chip-remove" aria-label={`Remove ${c.name} from the chat`} onClick={() => toggleContext(c.id)}>
              <CloseIcon />
            </button>
          </li>
        ))}
        <li>
          <CompanyPicker chosen={companies} />
        </li>
      </ul>
      {companies.length === 0 && <p className="muted small">No companies yet. You can still ask general questions.</p>}
    </section>
  );
}

function CompanyPicker({ chosen }: { chosen: Company[] }) {
  const index = useIndex();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(false);
  const listId = useId();
  const full = chosen.length >= MAX_CONTEXT;
  const results = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return [];
    const taken = new Set(chosen.map((c) => c.id));
    const all = index.dataset.companies.filter((c) => !taken.has(c.id));
    const byName = all.filter((c) => c.name.toLowerCase().includes(needle));
    const byLine = all.filter((c) => !byName.includes(c) && c.oneLiner.toLowerCase().includes(needle));
    return [...byName.sort((a, b) => Number(!a.name.toLowerCase().startsWith(needle)) - Number(!b.name.toLowerCase().startsWith(needle))), ...byLine].slice(0, 8);
  }, [q, chosen, index]);

  const pick = (c: Company) => {
    toggleContext(c.id);
    setQ("");
    setActive(0);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    const target = results[active];
    if (e.key === "ArrowDown") setActive((a) => Math.min(a + 1, results.length - 1));
    else if (e.key === "ArrowUp") setActive((a) => Math.max(a - 1, 0));
    else if (e.key === "Enter" && target) pick(target);
    else if (e.key === "Escape") setQ("");
    else return;
    e.preventDefault();
  };

  return (
    <div className="picker">
      <label className="picker-field">
        <SearchIcon />
        <input
          type="text"
          role="combobox"
          aria-expanded={focused && results.length > 0}
          aria-controls={listId}
          aria-activedescendant={results[active] ? `${listId}-${results[active].id}` : undefined}
          aria-label="Add a company to the chat"
          placeholder={full ? `Up to ${MAX_CONTEXT} companies` : "Add a company"}
          disabled={full}
          value={q}
          onChange={(e) => (setQ(e.target.value), setActive(0))}
          onKeyDown={onKey}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
      </label>
      {focused && results.length > 0 && (
        <ul className="picker-panel" role="listbox" id={listId}>
          {results.map((c, i) => (
            <li
              key={c.id}
              id={`${listId}-${c.id}`}
              role="option"
              aria-selected={i === active}
              className="picker-option"
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => (e.preventDefault(), pick(c))}
            >
              <Logo src={c.logo} name={c.name} size={20} />
              <span>
                <strong>{c.name}</strong> <span className="muted">{c.batch}</span>
                <span className="picker-line">{c.oneLiner}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Starters({ companies, onPick }: { companies: Company[]; onPick: (q: string) => void }) {
  const [a, b] = companies;
  const prompts = !a
    ? ["Which YC groups look most crowded, and which have room?", "What kinds of AI agents did the latest batch fund?"]
    : !b
      ? [`What if ${a.name} sold to a different market? Name the best two and why.`, `Who competes with ${a.name} outside YC?`, `What is the biggest risk for ${a.name}, and how would you test it fast?`]
      : [`Compare ${companies.length === 2 ? `${a.name} and ${b.name}` : "these companies"}: who they sell to, how they make money, and their moat.`, "Which one would you back, and why?", `What if ${a.name} used ${b.name}'s go-to-market?`];
  return (
    <div className="starters">
      <p className="muted small">Try one of these</p>
      <ul>
        {prompts.map((p) => (
          <li key={p}>
            <button type="button" className="starter" onClick={() => onPick(p)}>
              {p}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Exchange({ turn, answer, streaming = false }: { turn: Turn; answer: Answer; streaming?: boolean }) {
  return (
    <article className="exchange">
      <div className="question">
        {(turn.added.length > 0 || turn.removed.length > 0) && (
          <p className="context-note">
            {turn.added.length > 0 && <>Added {turn.added.join(", ")}</>}
            {turn.added.length > 0 && turn.removed.length > 0 && " · "}
            {turn.removed.length > 0 && <>Removed {turn.removed.join(", ")}</>}
          </p>
        )}
        <p className="bubble">{turn.question}</p>
      </div>
      <div className="answer" aria-busy={streaming}>
        {answer.searches.length > 0 && (
          <p className="searches">
            <SearchIcon />
            <span>
              Searched {answer.searches.map((s, i) => (
                <span key={i}>
                  {i > 0 && " · "}“{s}”
                </span>
              ))}
            </span>
          </p>
        )}
        {answer.text ? (
          <div className="markdown">
            <Markdown remarkPlugins={[remarkGfm]} components={{ a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer">{children}</a> }}>
              {answer.text}
            </Markdown>
          </div>
        ) : (
          streaming && <p className="thinking">{answer.searches.length ? "Reading results…" : "Thinking…"}</p>
        )}
        {answer.sources.length > 0 && (
          <details className="sources">
            <summary>{answer.sources.length === 1 ? "1 source" : `${answer.sources.length} sources`}</summary>
            <ol>
              {answer.sources.map((s) => (
                <li key={s.url}>
                  <a href={s.url} target="_blank" rel="noreferrer">
                    {s.title}
                  </a>
                  {s.title !== hostOf(s.url) && <span className="muted"> {hostOf(s.url)}</span>}
                </li>
              ))}
            </ol>
          </details>
        )}
      </div>
    </article>
  );
}

function Composer({ value, onChange, onSend, onStop, busy }: { value: string; onChange: (v: string) => void; onSend: () => void; onStop: () => void; busy: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [value]);
  return (
    <form
      className="composer"
      onSubmit={(e) => {
        e.preventDefault();
        onSend();
      }}
    >
      <textarea
        ref={ref}
        rows={1}
        aria-label="Question"
        placeholder="Ask about these companies…"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (!busy) onSend();
          }
        }}
      />
      {busy ? (
        <button type="button" className="send" aria-label="Stop" onClick={onStop}>
          <StopIcon />
        </button>
      ) : (
        <button type="submit" className="send" aria-label="Send" disabled={!value.trim()}>
          <SendIcon />
        </button>
      )}
    </form>
  );
}
