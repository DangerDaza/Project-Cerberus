// Drawing a person's portrait, on their own page. The picture is shown first
// and is theirs only once "Use this picture" and then Save are pressed.

import { useEffect, useRef, useState } from "react";
import { portraitWords, WORDS_MAX, type PortraitJob } from "../../shared/pictures.ts";
import { messageOf } from "../api.ts";
import { Button, Field, Notice, Spinner } from "../ui.tsx";
import { pictureApi } from "./api.ts";
import { usePictures, whereWords } from "./store.ts";

const LOOK_EVERY_MS = 900;

export function PortraitMaker({ look, summary, name, onUse }: { look: string; summary: string; name: string; onUse: (picture: Blob) => Promise<void> }) {
  const pictures = usePictures();
  const [open, setOpen] = useState(false);
  const [words, setWords] = useState("");
  const [way, setWay] = useState("");
  const [writing, setWriting] = useState(false);
  const [job, setJob] = useState<PortraitJob | null>(null);
  const [drawn, setDrawn] = useState<{ file: Blob; shown: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const jobId = job && job.state !== "failed" && job.state !== "done" ? job.id : null;
  // The page may be left while a picture is on its way. Then nobody is waiting for it.
  const going = useRef<string | null>(null);
  going.current = jobId;
  useEffect(
    () => () => {
      if (going.current) void pictureApi.dropPortrait(going.current).catch(() => {});
    },
    [],
  );

  useEffect(() => {
    if (!jobId) return;
    let gone = false;
    let timer: number | undefined;
    const look = async (): Promise<void> => {
      try {
        const now = await pictureApi.portrait(jobId);
        if (gone) return;
        if (now.state === "done") {
          const res = await fetch(pictureApi.portraitUrl(jobId));
          if (!res.ok) throw new Error("The picture could not be fetched. Draw it again.");
          const file = await res.blob();
          if (gone) return;
          setDrawn({ file, shown: URL.createObjectURL(file) });
          void pictureApi.dropPortrait(jobId).catch(() => {});
        }
        setJob(now);
        if (now.state === "failed") setError(now.error);
        else if (now.state !== "done") timer = window.setTimeout(() => void look(), LOOK_EVERY_MS);
      } catch (err) {
        if (gone) return;
        setError(messageOf(err));
        setJob(null);
      }
    };
    timer = window.setTimeout(() => void look(), LOOK_EVERY_MS / 2);
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
  }, [jobId]);

  const shown = drawn?.shown;
  useEffect(() => {
    if (!shown) return;
    return () => URL.revokeObjectURL(shown);
  }, [shown]);

  if (!pictures?.on) return null;
  if (!open) {
    return (
      <div className="row">
        <Button
          onClick={() => {
            setWords((old) => old || portraitWords(look));
            setOpen(true);
          }}
        >
          Draw a picture
        </Button>
      </div>
    );
  }

  async function write(): Promise<void> {
    setWriting(true);
    setError(null);
    try {
      setWords((await pictureApi.portraitWords({ look, summary })).words);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setWriting(false);
    }
  }

  async function draw(): Promise<void> {
    setError(null);
    try {
      setJob(await pictureApi.drawPortrait(words, way || pictures!.job.portrait));
    } catch (err) {
      setError(messageOf(err));
    }
  }

  return (
    <div className="maker" data-maker={jobId ? "drawing" : drawn ? "drawn" : "ready"}>
      <Field label="What to draw" hint="Change it as you like. It is used for this picture only.">
        <textarea value={words} onChange={(e) => setWords(e.target.value)} rows={5} maxLength={WORDS_MAX} />
      </Field>
      <div className="row">
        <Button onClick={() => void write()} disabled={writing || jobId !== null}>
          {writing ? "Writing…" : "Have the AI describe them"}
        </Button>
        {pictures.ways.length > 1 && (
          <select aria-label="Draw it with" value={way || pictures.job.portrait} onChange={(e) => setWay(e.target.value)}>
            {pictures.ways.map((w) => (
              <option key={w.id} value={w.id}>
                With {w.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="row">
        {jobId ? (
          <>
            <span className="row muted" role="status">
              <Spinner label="The picture is being drawn" /> {whereWords(job!.state, job!.ahead)}
            </span>
            <Button
              onClick={() => {
                void pictureApi.dropPortrait(jobId).catch(() => {});
                setJob(null);
              }}
            >
              Stop
            </Button>
          </>
        ) : (
          <Button onClick={() => void draw()} disabled={writing || !words.trim()}>
            {drawn ? "Draw another" : "Draw it"}
          </Button>
        )}
      </div>
      {error && <Notice>{error}</Notice>}
      {drawn && (
        <figure className="maker-drawn">
          <img src={drawn.shown} alt={`A drawn portrait of ${name || "this person"}`} />
          <Button
            onClick={() => {
              void onUse(drawn.file);
              setOpen(false);
              setDrawn(null);
              setJob(null);
            }}
            disabled={jobId !== null}
          >
            Use this picture
          </Button>
        </figure>
      )}
    </div>
  );
}
