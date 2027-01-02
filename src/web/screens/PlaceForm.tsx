// The form for one place: what it is called, what it is like, and where it
// lies. The Places page opens it, and so does the web.

import { useState, type FormEvent } from "react";
import { PLACE_SIZES, type Place, type PlaceSize, type WorldDetail } from "../../shared/types.ts";
import { api, messageOf } from "../api.ts";
import { Button, Field, Modal, Notice } from "../ui.tsx";

const SIZE_WORD: Record<PlaceSize, string> = {
  "": "A room, a street or a building",
  site: "A building or a quarter with places in it",
  city: "A town or a city",
  region: "A region",
  continent: "A continent",
};

/** Whether a place is this one, or lies somewhere inside it. */
function isWithin(places: readonly Place[], p: Place, id: number): boolean {
  const seen = new Set<number>();
  for (let at: Place | undefined = p; at && !seen.has(at.id); at = places.find((x) => x.id === at!.inside)) {
    if (at.id === id) return true;
    seen.add(at.id);
  }
  return false;
}

/** Where it lies, in a word or two: the place around it, or the part of the world written on it. */
export const inWords = (places: readonly Place[], p: Place): string => places.find((x) => x.id === p.inside)?.name ?? p.area;

export function PlaceForm({
  worldId,
  places,
  existing,
  onSaved,
  onClose,
  onDelete,
}: {
  worldId: string;
  /** Every place of the world, to be put inside one of them. */
  places: readonly Place[];
  existing?: Place;
  onSaved: (w: WorldDetail) => void;
  onClose: () => void;
  /** Asks first: nothing is deleted by pressing it. */
  onDelete?: () => void;
}) {
  const [name, setName] = useState(existing?.name ?? "");
  const [description, setDescription] = useState(existing?.description ?? "");
  const [area, setArea] = useState(existing?.area ?? "");
  const [size, setSize] = useState<PlaceSize>(existing?.size ?? "");
  const [inside, setInside] = useState<number | null>(existing?.inside ?? null);
  const areas = [...new Set(places.map((p) => p.area).filter(Boolean))];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: FormEvent): Promise<void> {
    e.preventDefault();
    setBusy(true);
    try {
      const input = { name, description, area, size, inside };
      onSaved(existing ? await api.updatePlace(worldId, existing.id, input) : await api.createPlace(worldId, input));
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  }

  return (
    <Modal
      title={existing ? existing.name : "A new place"}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="primary" type="submit" form="place-form" disabled={busy || !name.trim()}>
            Save
          </Button>
          {existing && onDelete && <Button onClick={onDelete}>Delete this place</Button>}
        </>
      }
    >
      <form id="place-form" className="form" onSubmit={(e) => void save(e)}>
        <Field label="Name">
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required autoFocus={!existing} />
        </Field>
        <Field label="What it is like" hint="What someone standing there would notice. The narrator reads this before every reply.">
          <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={4} />
        </Field>
        <Field label="It is inside" hint="The next bigger place around it: a room is in a building, a building in a city. What happens in a city is the talk of the whole city within hours.">
          <select value={inside ?? ""} onChange={(e) => setInside(e.target.value ? Number(e.target.value) : null)}>
            <option value="">The world itself</option>
            {places
              .filter((p) => !existing || !isWithin(places, p, existing.id))
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        </Field>
        <Field label="How big it is">
          <select value={size} onChange={(e) => setSize(e.target.value as PlaceSize)}>
            {PLACE_SIZES.map((s) => (
              <option key={s} value={s}>
                {SIZE_WORD[s]}
              </option>
            ))}
          </select>
        </Field>
        {inside === null && (
          <>
            <Field
              label="The part of the world it is in"
              hint="A town, a district, a country. Places that share one are close: what happens in one is the talk of the others within hours. Leave it empty and the place counts as part of one neighbourhood with every other place left empty."
            >
              <input type="text" list="place-areas" value={area} onChange={(e) => setArea(e.target.value)} maxLength={120} />
            </Field>
            <datalist id="place-areas">
              {areas.map((a) => (
                <option key={a} value={a} />
              ))}
            </datalist>
          </>
        )}
        {error && <Notice>{error}</Notice>}
      </form>
    </Modal>
  );
}
