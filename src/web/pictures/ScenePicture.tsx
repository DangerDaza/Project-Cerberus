// The picture under a reply: on its way, there, or why it is not.

import { useState } from "react";
import { SCENE_SIZE, WORDS_MAX, type SceneDrawing, type ScenePicture } from "../../shared/pictures.ts";
import { Button, Field, Modal, Spinner, WordButton } from "../ui.tsx";
import { usePictureAt } from "../pictures.tsx";
import { usePictures, whereWords } from "./store.ts";

/** What can be done about a reply's picture. These keep the same identity between draws. */
export interface PictureActions {
  draw: (messageId: number, ask?: { words: string; way: string }) => void;
  stop: (messageId: number) => void;
  swap: (messageId: number) => void;
  remove: (messageId: number) => void;
}

export function ScenePictureView({
  address,
  messageId,
  picture,
  drawing,
  actions,
}: {
  /** Where the picture's bytes are. */
  address: string;
  messageId: number;
  picture: ScenePicture | undefined;
  drawing: SceneDrawing | undefined;
  actions: PictureActions;
}) {
  const src = usePictureAt(picture ? address : "");
  const [asking, setAsking] = useState(false);
  if (!picture && !drawing) return null;
  const going = drawing && drawing.state !== "failed";
  const size = picture ?? SCENE_SIZE;
  return (
    <figure className="scene-picture" data-picture={going ? "drawing" : picture ? "shown" : "failed"}>
      {(picture || going) && (
        <div className="scene-picture-room" style={{ aspectRatio: `${size.width} / ${size.height}` }}>
          {src && <img src={src} alt={picture?.words ?? ""} draggable={false} />}
        </div>
      )}
      <figcaption>
        {going && (
          <>
            <span className="row" role="status">
              <Spinner label="A picture is being drawn" /> {whereWords(drawing.state, drawing.ahead)}
            </span>
            <WordButton word="Stop" label="Stop drawing this picture" onClick={() => actions.stop(messageId)} />
          </>
        )}
        {drawing?.state === "failed" && (
          <>
            <span role="status">{picture ? "It was not drawn again." : "No picture."} {drawing.error}</span>
            <WordButton word="Try again" label="Try again to draw this" onClick={() => setAsking(true)} />
            <WordButton word="Dismiss" label="Dismiss this line" onClick={() => actions.stop(messageId)} />
          </>
        )}
        {picture && !drawing && (
          <>
            <WordButton word="Draw again" label="Draw again, with other words or another way" onClick={() => setAsking(true)} />
            {picture.before && <WordButton word="The one before" label="Put the one before back" onClick={() => actions.swap(messageId)} />}
          </>
        )}
      </figcaption>
      {asking && (
        <DrawAgain
          words={drawing?.words || picture?.words || ""}
          canRemove={picture !== undefined}
          onClose={() => setAsking(false)}
          onDraw={(ask) => {
            setAsking(false);
            actions.draw(messageId, ask);
          }}
          onRemove={() => {
            setAsking(false);
            actions.remove(messageId);
          }}
        />
      )}
    </figure>
  );
}

function DrawAgain({
  words: first,
  canRemove,
  onClose,
  onDraw,
  onRemove,
}: {
  words: string;
  canRemove: boolean;
  onClose: () => void;
  onDraw: (ask: { words: string; way: string }) => void;
  onRemove: () => void;
}) {
  const pictures = usePictures();
  const [words, setWords] = useState(first);
  const [way, setWay] = useState("");
  const [sure, setSure] = useState(false);
  return (
    <Modal
      title="Draw this moment"
      onClose={onClose}
      footer={
        <>
          <Button look="primary" onClick={() => onDraw({ words: words.trim(), way: way || (pictures?.job.scene ?? "") })}>
            Draw it
          </Button>
          <Button onClick={onClose}>Cancel</Button>
          {canRemove && (
            <Button look="danger" onClick={() => (sure ? onRemove() : setSure(true))}>
              {sure ? "Press again to take it away for good" : "Take the picture away"}
            </Button>
          )}
        </>
      }
    >
      <div className="form">
        <Field label="What to draw" hint="Leave it empty and the AI describes the moment afresh.">
          <textarea value={words} onChange={(e) => setWords(e.target.value)} rows={7} maxLength={WORDS_MAX} />
        </Field>
        {pictures && pictures.ways.length > 1 && (
          <Field label="Draw it with">
            <select value={way || pictures.job.scene} onChange={(e) => setWay(e.target.value)}>
              {pictures.ways.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        {canRemove && <p className="fine">The new picture takes this one's place. This one is kept, and "The one before" brings it back.</p>}
      </div>
    </Modal>
  );
}
