// A QR code on the page, for a phone's camera.
//
// The squares are worked out in the browser from the text (shared/qr.ts) and
// drawn as one small picture. Nothing is asked of any service, so what the
// code says never leaves this PC.
//
// A camera wants dark squares on a light field with an empty rim around
// them, whatever the theme of the page is, so the code is always drawn that
// way: on a black page it is a white tile.

import { useMemo } from "react";
import { QR_RIM, qrCode, qrPath } from "../shared/qr.ts";

export function QrCode({
  text,
  label,
  big = false,
}: {
  /** What the code says, letter for letter. */
  text: string;
  /** What it is, for someone who cannot see it. */
  label: string;
  big?: boolean;
}) {
  const drawn = useMemo(() => {
    const code = qrCode(text);
    return code ? { side: code.size + QR_RIM * 2, path: qrPath(code) } : null;
  }, [text]);
  // Too long for any QR code. An address never is; the words beside it still say it.
  if (!drawn) return null;
  return (
    <svg
      className={big ? "qr qr-big" : "qr"}
      role="img"
      aria-label={label}
      data-testid="qr"
      viewBox={`0 0 ${drawn.side} ${drawn.side}`}
      shapeRendering="crispEdges"
    >
      <rect className="qr-light" width={drawn.side} height={drawn.side} />
      <path className="qr-dark" d={drawn.path} />
    </svg>
  );
}
