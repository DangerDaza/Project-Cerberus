// Evil's offer on the story page: when the smoke comes, and when it is gone.
// The offer is held here from the moment it opens, so that news from the
// server cannot take the screen away while its price is being read.

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { BargainNow } from "../../shared/rules.ts";
import type { PlayState } from "../../shared/types.ts";
import { api } from "../api.ts";
import { lessMotionNow } from "../comfort.ts";
import { BargainScreen } from "./Bargain.tsx";

type Offer = NonNullable<BargainNow["offer"]>;

export function useBargain({
  worldId,
  storyId,
  offer,
  ready,
  act,
}: {
  worldId: string;
  storyId: number;
  offer: Offer | null;
  /** The story is on the screen and waits for its player. */
  ready: boolean;
  act: (request: () => Promise<PlayState>) => Promise<boolean>;
}): { screen: ReactNode; /** An offer that was looked away from: brings it back. */ recall: (() => void) | null } {
  const [open, setOpen] = useState<Offer | null>(null);
  const [aside, setAside] = useState(0);
  const after = useRef<PlayState | null>(null);
  const id = offer?.id ?? 0;
  const offered = useRef(offer);
  offered.current = offer;

  useEffect(() => {
    if (ready && id !== 0 && id !== aside) setOpen((was) => was ?? offered.current);
  }, [ready, id, aside]);

  async function answer(take: 0 | 1 | null): Promise<string> {
    const { price, state } = await api.answerBargain(worldId, storyId, open!.id, take);
    after.current = state;
    return price;
  }

  function shut(): void {
    if (open) setAside(open.id);
    setOpen(null);
    const now = after.current;
    after.current = null;
    if (now) void act(() => Promise.resolve(now));
  }

  return {
    screen: open && (
      <BargainScreen key={open.id} shown={open} still={lessMotionNow()} onTake={answer} onRefuse={async () => void (await answer(null))} onAside={shut} onDone={shut} />
    ),
    recall: ready && !open && id !== 0 && id === aside ? () => setAside(0) : null,
  };
}
