import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
// The typefaces are part of the app. Nothing is fetched from anywhere while you play.
import "./faces.ts";
import "./styles.css";
import { applyComfort } from "./comfort.ts";
import { watchFull } from "./full.tsx";
import { watchLeaving } from "./leaving.tsx";

// What this device keeps for comfort (larger letters, less motion) is on the page before anything is drawn.
applyComfort();
watchFull();
watchLeaving();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
