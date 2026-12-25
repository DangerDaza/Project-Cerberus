// The list of everything Cerberus runs in the background.
//
// Cerberus shows one window. The story server, the door for other devices,
// the tunnel and whatever comes later have none, so this list is the one
// place to see that they are there and how they are doing. A part joins the
// list by saying what it is called and how to ask it where it stands.

import type { ServiceInfo, ServiceState } from "../shared/services.ts";

export interface ServiceSource {
  id: string;
  name: string;
  what: string;
  /** Asked every time the list is read, so it must be quick and must not wait for anything. */
  status(): { state: ServiceState; detail: string };
}

export class Services {
  private readonly sources: ServiceSource[] = [];
  readonly since = new Date();

  /** Adds a part to the list. A part added twice replaces the earlier one. */
  add(source: ServiceSource): void {
    const at = this.sources.findIndex((s) => s.id === source.id);
    if (at >= 0) this.sources[at] = source;
    else this.sources.push(source);
  }

  list(): ServiceInfo[] {
    return this.sources.map((source) => {
      try {
        const { state, detail } = source.status();
        return { id: source.id, name: source.name, what: source.what, state, detail };
      } catch (err) {
        // One part that cannot answer must not take the whole list with it.
        const why = err instanceof Error ? err.message : String(err);
        return { id: source.id, name: source.name, what: source.what, state: "failed", detail: `It could not say how it is doing: ${why}` };
      }
    });
  }

  /** Where one part stands, or undefined when there is no such part. */
  get(id: string): ServiceInfo | undefined {
    return this.list().find((s) => s.id === id);
  }
}
