// Evil and Chaos talking beside the story: a column on a wide screen, and on
// a narrower one their newest line in a strip that never changes its height,
// over the box you write in. A press on the strip opens the whole of it.
//
// It only shows and asks. When they speak and what they are told is the
// server's (server/rules/headschat.ts).

import { memo, useEffect, useLayoutEffect, useRef } from "react";
import type { HeadsChatLine, HeadsChatView } from "../../shared/headschat.ts";
import { HEAD_LABEL } from "../../shared/rules.ts";
import { Button, Modal } from "../ui.tsx";

const everyWords = (every: number): string => (every === 1 ? "They speak after every reply." : `They speak after every ${every} replies.`);

function Lines({ lines }: { lines: HeadsChatLine[] }) {
  return (
    <ol className="heads-said">
      {lines.map((l, i) => (
        <li key={l.id} data-head={l.head} data-round={i > 0 && lines[i - 1]!.id.split(".")[0] !== l.id.split(".")[0] ? "" : undefined}>
          <b>{HEAD_LABEL[l.head]}</b> {l.text}
          {l.came && <small>The story took this up: “{l.came}”</small>}
        </li>
      ))}
    </ol>
  );
}

/** The lines, kept at the newest unless you have scrolled up to read, and what stands under them. */
function Talk({ chat, every, onAsk }: { chat: HeadsChatView; every: number; onAsk: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const atEnd = useRef(true);
  useLayoutEffect(() => {
    const el = box.current;
    if (el && atEnd.current) el.scrollTop = el.scrollHeight;
  }, [chat]);
  // Over the story it is laid out only once its dialog is open, and a window may change its size.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const watch = new ResizeObserver(() => {
      if (atEnd.current) el.scrollTop = el.scrollHeight;
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return (
    <>
      <div
        className="heads-lines"
        ref={box}
        tabIndex={0}
        role="log"
        aria-label="What Evil and Chaos have said"
        onScroll={(e) => {
          const el = e.currentTarget;
          atEnd.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
      >
        {chat.lines.length > 0 ? <Lines lines={chat.lines} /> : <p className="muted">They have said nothing yet. {everyWords(every)}</p>}
      </div>
      <div className="heads-foot">
        <span className="heads-state">{chat.working ? "They are talking…" : chat.problem}</span>
        <Button small look="quiet" disabled={chat.working} onClick={onAsk}>
          Say something now
        </Button>
      </div>
    </>
  );
}

export interface HeadsTalkProps {
  chat: HeadsChatView;
  every: number;
  onAsk: () => void;
}

/** The column on a wide screen. */
export const HeadsColumn = memo(function HeadsColumn(props: HeadsTalkProps) {
  return (
    <aside className="heads-col" aria-label="Evil and Chaos">
      <strong className="heads-col-head">Evil and Chaos</strong>
      <Talk {...props} />
    </aside>
  );
});

/** Their newest line, on a screen with no room for the column. */
export const HeadsStrip = memo(function HeadsStrip({ chat, onOpen }: { chat: HeadsChatView; onOpen: () => void }) {
  const last = chat.lines.at(-1);
  return (
    <button type="button" className="heads-strip" aria-haspopup="dialog" data-head={last?.head} onClick={onOpen}>
      <span>
        {last ? (
          <>
            <b>{HEAD_LABEL[last.head]}</b> {last.text}
          </>
        ) : (
          "Evil and Chaos are watching."
        )}
      </span>
    </button>
  );
});

/** All of it, over the story. */
export function HeadsSheet({ onClose, ...props }: HeadsTalkProps & { onClose: () => void }) {
  return (
    <Modal title="Evil and Chaos" onClose={onClose} unsaved={false}>
      <div className="heads-sheet">
        <Talk {...props} />
      </div>
    </Modal>
  );
}
