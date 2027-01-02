// Playing from other devices: everything about the door. The PC sets it up,
// and a device that has signed in can change it too. Two presses there cut
// that very device off, so they ask first.
//
// One page, Settings' "Phone link": the switch and the code to scan at the
// top, and under them who is signed in, what happened at the door, a new
// password and how it is kept safe. (It was two pages once, a quick one and
// this, each with a form for the password.)

import { useCallback, useEffect, useState } from "react";
import type { RemoteEvent, RemoteStatus } from "../../shared/remote.ts";
import { useApp } from "../App.tsx";
import { api, isAway, messageOf, thePc } from "../api.ts";
import { ago } from "../lib.ts";
import { QrCode } from "../qr.tsx";
import { Button, Field, Notice, Spinner } from "../ui.tsx";

function eventWords(e: RemoteEvent): string {
  const who = e.device || "A device";
  switch (e.kind) {
    case "signed_in":
      return `${who} signed in`;
    case "signed_out":
      return `${who} was signed out`;
    case "wrong":
      return `Wrong password from ${who.replace(/^A /, "a ")}`;
    case "locked":
      return `Wrong password from ${who.replace(/^A /, "a ")}: a wait began`;
    case "shut":
      return "Too many wrong passwords: the door shut";
    case "reopened":
      return "The door was opened again here";
    case "password":
      return "A new password was set";
    case "on":
      return "Switched on";
    case "off":
      return "Switched off";
  }
}

function waitWords(seconds: number): string {
  if (seconds >= 3600) return "about an hour";
  if (seconds >= 120) return `about ${Math.ceil(seconds / 60)} minutes`;
  if (seconds >= 60) return "about a minute";
  return `${Math.max(1, Math.ceil(seconds))} seconds`;
}

/** "12 MB", for a download on its way. */
function megabytes(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / (1024 * 1024)))} MB`;
}

// ---- what both pages know ----------------------------------------------------------

export interface RemoteHold {
  status: RemoteStatus | null;
  error: string | null;
  setError: (error: string | null) => void;
  /** True while something that was pressed has not been answered yet. */
  busy: boolean;
  /** Ask the PC to do something, and show how the door stands afterwards. */
  run: (request: () => Promise<RemoteStatus>, after?: () => void) => void;
}

/** How the door stands, kept up to date while anything about it can change by itself. */
export function useRemote(): RemoteHold {
  const { refreshApp } = useApp();
  const [status, setStatus] = useState<RemoteStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api
      .remote()
      .then(setStatus)
      .catch((err: unknown) => setError(messageOf(err)));
  }, []);

  useEffect(load, [load]);

  // While the door is open, things change without anyone pressing anything here:
  // the tunnel gets its address, a device signs in, someone guesses wrong.
  // While an address or the tunnel's program is on its way, it is asked more often.
  const on = status?.on ?? false;
  const soon = status?.program.state === "fetching" || (on && status?.tunnel.state === "starting");
  useEffect(() => {
    if (!on && !soon) return;
    const timer = window.setInterval(
      () => {
        if (!document.hidden) load();
      },
      soon ? 1000 : 3000,
    );
    return () => window.clearInterval(timer);
  }, [on, soon, load]);

  // The word that leads to the Phone link page says whether it is on.
  useEffect(() => {
    void refreshApp();
  }, [on, refreshApp]);

  const run = (request: () => Promise<RemoteStatus>, after?: () => void): void => {
    setBusy(true);
    setError(null);
    request()
      .then((next) => {
        setStatus(next);
        after?.();
      })
      .catch((err: unknown) => setError(messageOf(err)))
      .finally(() => setBusy(false));
  };

  return { status, error, setError, busy, run };
}

// ---- the password ------------------------------------------------------------------

/** Set the password, or a new one. Cerberus never shows it again, so it is typed in the open. */
export function PasswordForm({ hold, status, onKeep, onSet }: { hold: RemoteHold; status: RemoteStatus; onKeep?: () => void; onSet?: () => void }) {
  const [password, setPassword] = useState("");
  // From another device the password in use is asked for as well.
  const [current, setCurrent] = useState("");
  const asks = isAway() && status.hasPassword;
  return (
    <form
      className="remote-form"
      onSubmit={(e) => {
        e.preventDefault();
        hold.run(
          () => api.setRemotePassword(password, current),
          () => {
            setPassword("");
            setCurrent("");
            onSet?.();
          },
        );
      }}
    >
      {asks && (
        <Field label="The password in use now" hint="Asked for because this is not the PC. A wrong one counts as a wrong try at the door.">
          <input type="password" name="remote-current" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        </Field>
      )}
      <Field
        label={status.hasPassword ? "New password" : "Password for other devices"}
        hint={`At least ${status.passwordMin} characters. Any characters will do; length is what counts. Keep it somewhere safe now: Cerberus cannot show it again.${
          !status.hasPassword ? "" : asks ? " Every other device that is signed in will have to sign in again." : " Every device that is signed in will have to sign in again."
        }`}
      >
        <input
          type="text"
          name="remote-password"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={128}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </Field>
      <div className="row">
        <Button look="primary" type="submit" disabled={hold.busy || password.length === 0 || (asks && current.length === 0)}>
          Set this password
        </Button>
        <Button
          disabled={hold.busy}
          onClick={() => {
            api
              .suggestPassword()
              .then((made) => setPassword(made.password))
              .catch((err: unknown) => hold.setError(messageOf(err)));
          }}
        >
          Make one for me
        </Button>
        {onKeep && (
          <Button
            onClick={() => {
              setPassword("");
              onKeep();
            }}
          >
            Keep the old one
          </Button>
        )}
      </div>
    </form>
  );
}

// ---- the switch --------------------------------------------------------------------

export function OnOff({ hold, status }: { hold: RemoteHold; status: RemoteStatus }) {
  const [sure, setSure] = useState(false);
  if (status.on && sure) {
    return (
      <span data-remote="sure-off">
        This device is cut off at once, and the link can only be switched on again at the PC.{" "}
        <Button small look="danger" disabled={hold.busy} onClick={() => hold.run(api.remoteOff, () => setSure(false))}>
          Yes, switch off
        </Button>{" "}
        <Button small look="quiet" onClick={() => setSure(false)}>
          No
        </Button>
      </span>
    );
  }
  return status.on ? (
    <Button small look="danger" disabled={hold.busy} onClick={() => (isAway() ? setSure(true) : hold.run(api.remoteOff))}>
      Switch off
    </Button>
  ) : (
    <Button small look="primary" disabled={hold.busy} onClick={() => hold.run(api.remoteOn)}>
      Switch on
    </Button>
  );
}

// ---- Cloudflare's tunnel program -----------------------------------------------------

/**
 * The tunnel's program is not on this PC. Cerberus can fetch it on a press,
 * and says where from and what it does with it before anything is pressed.
 * The way to get it by hand stays beside it.
 */
function GetTheProgram({ hold, status }: { hold: RemoteHold; status: RemoteStatus }) {
  const program = status.program;
  if (program.state === "fetching") return <Fetching status={status} />;
  return (
    <>
      <Notice kind="info">
        <p>{status.tunnel.problem || "Cloudflare's tunnel program (cloudflared) is not on the PC yet."}</p>
        {program.canFetch ? (
          <p className="fine">
            Cerberus can fetch it for you: the file <code>{program.file}</code>, about 60 MB, from{" "}
            <a href="https://github.com/cloudflare/cloudflared/releases/latest" target="_blank" rel="noreferrer">
              Cloudflare's own releases page
            </a>{" "}
            on GitHub. It is checked against the checksum Cloudflare publishes, kept in the Cerberus data folder, and nothing is installed.
          </p>
        ) : (
          <p className="fine">Cerberus cannot fetch it for this kind of computer. The steps below get it by hand.</p>
        )}
      </Notice>
      {program.state === "failed" && <Notice>{program.problem}</Notice>}
      <div className="row">
        {program.canFetch && (
          <Button small look="primary" disabled={hold.busy} onClick={() => hold.run(api.remoteProgram)}>
            {program.state === "failed" ? "Try fetching it again" : "Get it for me"}
          </Button>
        )}
        <Button small disabled={hold.busy} onClick={() => hold.run(api.remoteTunnel)}>
          Try the tunnel again
        </Button>
      </div>
      <details className="remote-list">
        <summary>Or get it yourself</summary>
        <ol className="remote-steps">
          <li>
            Open Cloudflare's downloads page for cloudflared:{" "}
            <a href="https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/" target="_blank" rel="noreferrer">
              developers.cloudflare.com
            </a>
            .
          </li>
          <li>Under Windows, get the 64-bit installer (the .msi file) and run it.</li>
          <li>Come back here and press Try the tunnel again. If it is still not found, close Cerberus and start it again.</li>
        </ol>
      </details>
    </>
  );
}

function Fetching({ status }: { status: RemoteStatus }) {
  const { received, total } = status.program;
  return (
    <div className="remote-fetching" role="status">
      <div className="row muted">
        <Spinner label="Fetching" /> Fetching Cloudflare's tunnel program{total > 0 ? `: ${megabytes(received)} of ${megabytes(total)}` : received > 0 ? `: ${megabytes(received)}` : "…"}
      </div>
      {total > 0 && <progress value={received} max={total} aria-label="How much has arrived" />}
    </div>
  );
}

/**
 * The copy of the program Cerberus fetched earlier, and a way to get the
 * newest. Only shown where Cerberus fetched one: a program the player
 * installed is theirs to keep up to date.
 */
export function ProgramLine({ hold, status }: { hold: RemoteHold; status: RemoteStatus }) {
  const [sure, setSure] = useState(false);
  const program = status.program;
  if (!program.have || !program.canFetch) return null;
  if (program.state === "fetching") return <Fetching status={status} />;
  return (
    <>
      <div className="remote-line">
        <div>
          <b>Cloudflare's tunnel program:</b> version {program.have.version},{" "}
          <span className="muted">fetched by Cerberus {ago(program.have.fetched)}</span>
        </div>
        <Button
          small
          disabled={hold.busy}
          title={status.on ? "The tunnel starts again with the new program, so the address changes." : undefined}
          onClick={() => (isAway() && status.on ? setSure(true) : hold.run(api.remoteProgram))}
        >
          Fetch the newest
        </Button>
      </div>
      {sure && (
        <p data-remote="sure-program">
          The tunnel then starts again with a new address, which only the PC can show, so this device is cut off until you scan it there.{" "}
          <Button small look="danger" disabled={hold.busy} onClick={() => hold.run(api.remoteProgram, () => setSure(false))}>
            Yes, fetch it
          </Button>{" "}
          <Button small look="quiet" onClick={() => setSure(false)}>
            No
          </Button>
        </p>
      )}
      {program.state === "failed" && <Notice>{program.problem}</Notice>}
    </>
  );
}

// ---- the address, and the code to scan ----------------------------------------------

/** What is shown under the switch while it is on: the address and its code, or why there is none yet. */
export function TheAddress({ hold, status, big = false }: { hold: RemoteHold; status: RemoteStatus; big?: boolean }) {
  const [copied, setCopied] = useState(false);
  const tunnel = status.tunnel;
  return (
    <div className="remote-address">
      {tunnel.state === "on" && (
        <>
          <div className={big ? "remote-scan remote-scan-big" : "remote-scan"}>
            <QrCode text={tunnel.address} big={big} label="A QR code of the address below, to scan with a phone's camera" />
            <div className="remote-scan-words">
              <div className="field-label">Scan this with the phone's camera, or open the address on the other device</div>
              <div className="remote-address-line">
                <code data-testid="remote-address">{tunnel.address}</code>
                <Button
                  small
                  onClick={() => {
                    void navigator.clipboard.writeText(tunnel.address).then(() => {
                      setCopied(true);
                      window.setTimeout(() => setCopied(false), 2000);
                    });
                  }}
                >
                  {copied ? "Copied" : "Copy"}
                </Button>
              </div>
              <p className="fine">The code holds the address and nothing else. The phone is still asked for the password.</p>
              <p className="fine">
                On an Android phone, press <b>Full screen</b> at the top of a page to take the browser's own bars away.
              </p>
              <p className="fine">
                It is a new address every time the tunnel starts, so scan it or send it to your phone before you leave the PC. It stops working when Cerberus is closed or switched off here.
              </p>
            </div>
          </div>
        </>
      )}
      {tunnel.state === "starting" && (
        <div className="row muted">
          <Spinner label="Starting the tunnel" /> Asking Cloudflare for an address…
        </div>
      )}
      {tunnel.state === "missing" && <GetTheProgram hold={hold} status={status} />}
      {(tunnel.state === "failed" || tunnel.state === "off") &&
        (status.program.state === "fetching" ? (
          <Fetching status={status} />
        ) : (
          <>
            <Notice>
              <p>{tunnel.problem || "The tunnel is not running."}</p>
            </Notice>
            <div className="row">
              <Button small disabled={hold.busy} onClick={() => hold.run(api.remoteTunnel)}>
                Try the tunnel again
              </Button>
            </div>
          </>
        ))}
    </div>
  );
}

// ---- wrong passwords ------------------------------------------------------------------

/** Said while wrong passwords have been tried: how many, what follows, and the way to forget them. */
export function WrongTries({ hold, status }: { hold: RemoteHold; status: RemoteStatus }) {
  if (!status.hasPassword || !(status.shut || status.waitSeconds > 0 || status.wrong > 0)) return null;
  return (
    <Notice kind={status.shut || status.waitSeconds > 0 ? "error" : "info"}>
      <p>
        {status.shut
          ? `${status.wrong} wrong passwords in a row. The door has shut: nobody can sign in, even with the right password, until you open it again here.`
          : status.waitSeconds > 0
            ? `${status.wrong} wrong passwords in a row. Nobody can try again for ${waitWords(status.waitSeconds)}. At ${status.shutAt} the door shuts.`
            : `${status.wrong} wrong ${status.wrong === 1 ? "password" : "passwords"} in a row. At ${status.freeTries} a wait begins.`}
      </p>
      <p>
        <Button small disabled={hold.busy} onClick={() => hold.run(api.remoteReopen)}>
          {status.shut ? "Open the door again" : "Forget the wrong tries"}
        </Button>
      </p>
    </Notice>
  );
}

// ---- the page in Settings -------------------------------------------------------------

export function RemoteSection() {
  const { app, refreshApp } = useApp();
  const hold = useRemote();
  const { status, error } = hold;
  const [changing, setChanging] = useState(false);
  // True on a phone or any other device than the PC Cerberus runs on.
  const away = app.door === "outside";

  if (!status) {
    return error ? <Notice>{error}</Notice> : <Spinner label="Loading" />;
  }

  return (
    <div className="remote">
      <p className="muted">
        Cerberus stays on {thePc()}, and so do your keys and your worlds. Switched on, it can also be opened from a phone or another computer through a tunnel from Cloudflare. Anyone who finds
        the address is asked for the password before they see anything.
      </p>
      {error && <Notice onDismiss={() => hold.setError(null)}>{error}</Notice>}

      {away && (
        <div className="card">
          <p>You are playing from another device than the PC Cerberus runs on. What you change here is changed there.</p>
          <p>
            <Button
              onClick={() => {
                api
                  .logout()
                  .then(() => refreshApp())
                  .catch((err: unknown) => hold.setError(messageOf(err)));
              }}
            >
              Sign out on this device
            </Button>
          </p>
        </div>
      )}

      {!status.hasPassword ? (
        <section className="section" data-remote="first">
          <h3>First, a password</h3>
          <p className="muted">Anyone who opens the link is asked for this password before they see anything. You type it once on each device.</p>
          <PasswordForm hold={hold} status={status} />
        </section>
      ) : (
        <>
          <div className="remote-line">
            <div data-testid="phone-link-state">
              <b>The phone link is {status.on ? "on" : "off"}.</b>{" "}
              <span className="muted">
                {status.on
                  ? status.devices.length === 0
                    ? "No device is signed in yet."
                    : status.devices.length === 1
                      ? "1 device is signed in."
                      : `${status.devices.length} devices are signed in.`
                  : `Nothing outside ${thePc()} can reach Cerberus.`}
              </span>
            </div>
            <OnOff hold={hold} status={status} />
          </div>

          {status.on && status.doorProblem && <Notice>{status.doorProblem}</Notice>}

          {status.on && !status.doorProblem && (
            <>
              <TheAddress hold={hold} status={status} big />
              <p className="fine">
                On the PC itself, the same door answers at <code>http://localhost:{status.port}</code>, which is a way to see what another device sees.
              </p>
            </>
          )}

          <WrongTries hold={hold} status={status} />

          {changing ? (
            <PasswordForm hold={hold} status={status} onSet={() => setChanging(false)} onKeep={() => setChanging(false)} />
          ) : (
            <div className="remote-line">
              <div>
                <b>Password:</b> set <span className="muted">(saved in a form it cannot be read back from)</span>
              </div>
              <Button small onClick={() => setChanging(true)}>
                Change the password
              </Button>
            </div>
          )}
        </>
      )}

      <ProgramLine hold={hold} status={status} />

      {status.devices.length > 0 && (
        <div className="remote-list">
          <div className="field-label">Signed in now</div>
          <ul>
            {status.devices.map((d) => (
              <li key={d.id}>
                <span>
                  <b>{d.device}</b> <span className="muted">{d.you ? "this device, " : ""}since {ago(d.since)}, last here {ago(d.seen)}</span>
                </span>
                <Button small disabled={hold.busy} onClick={() => hold.run(() => api.remoteSignOut(d.id))}>
                  Sign out
                </Button>
              </li>
            ))}
          </ul>
          {status.devices.length > 1 && (
            <Button small disabled={hold.busy} onClick={() => hold.run(() => api.remoteSignOut())}>
              Sign out every device
            </Button>
          )}
        </div>
      )}

      {status.events.length > 0 && (
        <details className="remote-list">
          <summary>What has happened at the door</summary>
          <ul>
            {status.events.slice(0, 12).map((e, i) => (
              <li key={`${e.at}:${i}`}>
                <span>{eventWords(e)}</span>
                <span className="muted">{ago(e.at)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <details className="remote-list">
        <summary>How it is kept safe, and what it cannot do</summary>
        <ul className="remote-notes">
          <li>
            A saved key is never shown again on any device, only its last letters. A device that has signed in can add, change and try AI connections like the PC can, but a key that is saved is never
            sent to a new address from there: it has to be typed again.
          </li>
          <li>Whoever is signed in can change and delete everything the PC can. Sign out a device you no longer have, here. A new password asks for the old one on any device but the PC.</li>
          <li>
            {status.freeTries} wrong passwords in a row start a wait of a minute. Each one after that doubles the wait, up to an hour. At {status.shutAt} the door shuts until it is opened again at the PC, or on a device that is still signed in.
          </li>
          <li>A device stays signed in for a week without use, and a month at most.</li>
          <li>A reply is written on the PC, so it finishes even if the phone locks or loses its signal. The phone shows it when it comes back.</li>
          <li>The code to scan is drawn by Cerberus itself. The address is never sent anywhere to be made into a picture.</li>
          <li>Cloudflare's free tunnel has no promise of staying up and gives a new address at every start. Cloudflare means it for trying things out, not for a public site.</li>
        </ul>
      </details>
    </div>
  );
}
