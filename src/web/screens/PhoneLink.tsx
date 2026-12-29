// The Phone link page: the quick way to play from a phone.
//
// One switch, and a code to scan. Switched on, Cerberus opens the door for
// other devices, starts the tunnel, and draws the address as a QR code for
// the phone's camera. Everything else about the door (who is signed in, what
// happened at it, a new password) stays in Settings, and this page leads
// there.

import { href } from "../App.tsx";
import { thePc } from "../api.ts";
import { Notice, Spinner } from "../ui.tsx";
import { OnOff, PasswordForm, TheAddress, useRemote, WrongTries } from "./Remote.tsx";

export function PhoneLink() {
  const hold = useRemote();
  const { status, error } = hold;

  return (
    <main className="page pressable">
      <div className="page-head">
        <h1>Phone link</h1>
        <p>Play from your phone, or from another computer. Cerberus stays on {thePc()}, and so do your keys and your worlds.</p>
      </div>
      {error && <Notice onDismiss={() => hold.setError(null)}>{error}</Notice>}
      {!status && !error && <Spinner label="Loading" />}

      {status && !status.hasPassword && (
        <section className="section">
          <h3>First, a password</h3>
          <div className="card remote">
            <p className="muted">Anyone who opens the link is asked for this password before they see anything. You type it once on each device.</p>
            <PasswordForm hold={hold} status={status} />
          </div>
        </section>
      )}

      {status && status.hasPassword && (
        <section className="section">
          <div className="card remote">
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
            {status.on && !status.doorProblem && <TheAddress hold={hold} status={status} big />}
            <WrongTries hold={hold} status={status} />
          </div>
        </section>
      )}

      {status && (
        <p className="fine">
          <a href={href.settings("devices")}>Everything about other devices</a> is in Settings: who is signed in, what has happened at the door, a new password, and how it is kept safe.
        </p>
      )}
    </main>
  );
}
