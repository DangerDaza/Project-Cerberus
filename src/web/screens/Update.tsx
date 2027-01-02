// The part of Settings that updates Cerberus itself.
//
// It shows which version is in use, looks whether there is a newer one,
// fetches it, and switches to another branch. Afterwards Cerberus has to
// start over: its own window does that by itself, a console has to be closed
// and started again.
//
// A device that signed in from outside can do all of it too. It is told
// that starting over cuts it off for a moment, waits out of sight until
// Cerberus answers again, and comes back by itself. Before it switches, it
// asks whether the other branch could be left again from a device like it,
// and says so plainly when it could not.

import { useEffect, useState } from "react";
import { branchesOffered, branchLabel, type UpdateView } from "../../shared/update.ts";
import { api, messageOf } from "../api.ts";
import { ago } from "../lib.ts";
import { Button, Notice, Spinner } from "../ui.tsx";

type Doing = "" | "look" | "update" | "switch" | "restart";

/** How long a device waits for Cerberus to come back before it says where to look. */
const BACK_WITHIN_MS = 6 * 60_000;

export function UpdateSection({ away = false }: { away?: boolean }) {
  const [view, setView] = useState<UpdateView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [doing, setDoing] = useState<Doing>("");
  const [picked, setPicked] = useState("");
  /** The branch "Switch" was pressed for, while it asks whether that is meant. */
  const [asking, setAsking] = useState("");
  /** Away from the PC: true when the branch asked about could not be left again from this device. */
  const [noWayBack, setNoWayBack] = useState(false);
  const [checking, setChecking] = useState(false);
  /** Ticked: the list holds every branch there is, not only the ones in use. */
  const [everything, setEverything] = useState(false);
  /** Whether "For builders", which holds the other branches, is unfolded. */
  const [builders, setBuilders] = useState(false);
  const [said, setSaid] = useState("");
  /** Away from the PC, Update asks first: it ends in a new start, which cuts this device off for a moment. */
  const [sure, setSure] = useState(false);
  const [lost, setLost] = useState(false);

  useEffect(() => {
    api
      .update()
      .then(setView)
      .catch((err: unknown) => setError(messageOf(err)));
  }, []);

  if (!view) return error ? <Notice>{error}</Notice> : <Spinner label="Loading" />;
  if (!view.can) {
    return (
      <div className="card update">
        <p className="muted">{view.why}</p>
      </div>
    );
  }

  /** Waits until Cerberus answers again, then loads the page afresh, since the page itself may be a new one. */
  const comeBack = (): void => {
    const until = Date.now() + BACK_WITHIN_MS;
    const ask = (): void => {
      api
        .door()
        .then(() => window.location.reload())
        .catch(() => {
          if (Date.now() > until) setLost(true);
          else window.setTimeout(ask, 2500);
        });
    };
    // It answered a moment ago and is only now going down: asking at once would find the old one.
    window.setTimeout(ask, 6000);
  };

  const restart = (): void => {
    setDoing("restart");
    api
      .updateRestart()
      .then(() => {
        if (away) comeBack();
      })
      .catch((err: unknown) => {
        setDoing("");
        setError(messageOf(err));
      });
  };

  /** Runs one of the jobs, shows where things stand after it, and starts over when a new version came in. */
  const run = (what: Exclude<Doing, "" | "restart">, job: () => Promise<UpdateView>, done: (next: UpdateView) => string): void => {
    setDoing(what);
    setError(null);
    setSaid("");
    job()
      .then((next) => {
        setView(next);
        setSaid(done(next));
        setDoing("");
        if (what !== "look" && next.waiting && next.canRestart) restart();
      })
      .catch((err: unknown) => {
        setDoing("");
        setError(messageOf(err));
      });
  };

  const allOthers = view.branches.filter((b) => b !== view.branch);
  const others = branchesOffered(view.branches, view.branch, everything);
  const hidden = allOthers.length - branchesOffered(view.branches, view.branch, false).length;
  const choice = others.includes(picked) ? picked : (others[0] ?? "");
  const waits = view.behind ?? 0;
  const afterwards = view.canRestart
    ? away
      ? "Cerberus then starts over by itself, which cuts this device off for about a minute. It comes back by itself."
      : "Cerberus then starts over by itself."
    : away
      ? "The new version is used once Cerberus has been closed and started again at the PC."
      : "Afterwards, close Cerberus and start it again.";
  const thePc = away ? "the PC" : "this PC";

  return (
    <div className="card update">
      <p data-update="in-use">
        {view.branch ? (
          <>
            Cerberus is on <b>{branchLabel(view.branch)}</b>
            {branchLabel(view.branch) !== view.branch && <span className="muted"> ({view.branch})</span>}, version <b>{view.commit}</b>
          </>
        ) : (
          <>
            Cerberus stands on one fixed version, <b>{view.commit}</b>, and follows no branch
          </>
        )}
        <span className="muted">{view.when ? `, made ${ago(view.when)}.` : "."}</span>
        {view.subject && <span className="fine update-line">{view.subject}</span>}
      </p>

      {error && <Notice onDismiss={() => setError(null)}>{error}</Notice>}

      {view.waiting && doing !== "restart" && (
        <p data-update="waiting" role="status">
          <b>A newer version is on {thePc} than the one that is running.</b>{" "}
          {view.canRestart ? (
            <>
              <Button look="primary" onClick={restart}>
                Start over now
              </Button>
              {away && <span className="fine update-line">This device is cut off for about a minute and comes back by itself.</span>}
            </>
          ) : away ? (
            "It is used once Cerberus has been closed and started again at the PC."
          ) : (
            "Close Cerberus and start it again to use it."
          )}
        </p>
      )}
      {doing === "restart" && (
        <p role="status">
          {lost ? (
            <span data-update="lost">
              Cerberus has not come back at this address. If it started with a new address, the PC shows it under Other devices.
            </span>
          ) : (
            <>
              <Spinner label="Starting over with the new version" />
              {away && <span className="fine update-line">This device is cut off for about a minute. This page comes back by itself.</span>}
            </>
          )}
        </p>
      )}

      {view.changed.length > 0 && (
        <p className="fine" data-update="changed">
          Changed on {thePc}: {view.changed.slice(0, 5).join(", ")}
          {view.changed.length > 5 ? ` and ${view.changed.length - 5} more` : ""}. An update will not write over them, so it refuses until they are put back.
        </p>
      )}

      <div className="update-row">
        <Button disabled={doing !== ""} onClick={() => run("look", api.updateLook, (next) => (next.branch ? "" : "Looked. Pick a branch below to move to its newest version."))}>
          {doing === "look" ? "Looking" : "Look for updates"}
        </Button>
        {view.branch && (
          <Button
            look={waits > 0 ? "primary" : "default"}
            disabled={doing !== "" || sure}
            onClick={() => {
              if (away && view.canRestart) setSure(true);
              else run("update", api.updateNow, (next) => (next.waiting ? "Updated." : "This was already the newest version."));
            }}
          >
            {doing === "update" ? "Updating" : "Update"}
          </Button>
        )}
        <span className="muted" role="status" data-update="status">
          {said ||
            (view.behind === null
              ? view.looked
                ? ""
                : "Not looked yet since Cerberus started."
              : waits === 0
                ? "This is the newest version."
                : waits === 1
                  ? "1 change is waiting."
                  : `${waits} changes are waiting.`)}
        </span>
      </div>

      {sure && (
        <p data-update="sure">
          Update Cerberus now? {afterwards}{" "}
          <Button
            look="primary"
            onClick={() => {
              setSure(false);
              run("update", api.updateNow, (next) => (next.waiting ? "Updated." : "This was already the newest version."));
            }}
          >
            Yes, update
          </Button>{" "}
          <Button look="quiet" onClick={() => setSure(false)}>
            No
          </Button>
        </p>
      )}

      {view.news.length > 0 && (
        <ul className="update-news" data-update="news">
          {view.news.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
          {waits > view.news.length && <li className="muted">and {waits - view.news.length} more</li>}
        </ul>
      )}

      {/* Folded away: nobody who only plays needs it. It stands open when Cerberus follows no branch, since picking one is then the way on. */}
      {(others.length > 0 || hidden > 0) && (
        <details className="set-fold" data-update="builders" open={builders || !view.branch} onToggle={(e) => setBuilders(e.currentTarget.open)}>
          <summary>For builders</summary>
          <p className="fine">A branch is another line of work on Cerberus, often unfinished. Switching is for trying one out, and the same list leads back.</p>
          {others.length > 0 && (
            <div className="update-row">
              <label className="update-pick">
                <span>Another branch</span>
                <select
                  value={choice}
                  disabled={doing !== ""}
                  onChange={(e) => {
                    setPicked(e.target.value);
                    setAsking("");
                  }}
                >
                  {others.map((b) => (
                    <option key={b} value={b}>
                      {branchLabel(b)}
                    </option>
                  ))}
                </select>
              </label>
              {asking === choice ? (
                <span data-update="asking">
                  Switch Cerberus to <b>{branchLabel(choice)}</b>? {afterwards}{" "}
                  {noWayBack && (
                    <b data-update="no-way-back">
                      The version on that branch cannot switch branches from another device: once there, the way back to {view.branch ? branchLabel(view.branch) : "this version"} is at the PC only.{" "}
                    </b>
                  )}
                  <Button
                    look="primary"
                    disabled={doing !== ""}
                    onClick={() => {
                      setAsking("");
                      run("switch", () => api.updateSwitch(choice, noWayBack), (next) => `Switched to ${branchLabel(next.branch)}.`);
                    }}
                  >
                    {noWayBack ? "Switch anyway" : "Yes, switch"}
                  </Button>{" "}
                  <Button look="quiet" onClick={() => setAsking("")}>
                    No
                  </Button>
                </span>
              ) : (
                <Button
                  disabled={doing !== "" || !choice || checking}
                  onClick={() => {
                    if (!away) {
                      setNoWayBack(false);
                      setAsking(choice);
                      return;
                    }
                    setChecking(true);
                    setError(null);
                    api
                      .updateBranch(choice)
                      .then((check) => {
                        setNoWayBack(!check.back);
                        setAsking(choice);
                      })
                      .catch((err: unknown) => setError(messageOf(err)))
                      .finally(() => setChecking(false));
                  }}
                >
                  {doing === "switch" ? "Switching" : "Switch"}
                </Button>
              )}
            </div>
          )}

          {hidden > 0 && (
            <label className="fine update-all" data-update="all">
              <input type="checkbox" checked={everything} onChange={(e) => setEverything(e.target.checked)} /> Show the {hidden} other {hidden === 1 ? "branch" : "branches"} too
            </label>
          )}
        </details>
      )}

      <p className="fine">
        Update fetches the newest version of the branch Cerberus is on. {afterwards} Your worlds are not part of this and are not changed by it. Before a new version opens them for the first time,
        a copy of them as they were is kept beside them, in the folder "kept-before-update" (the last three).
      </p>
    </div>
  );
}
