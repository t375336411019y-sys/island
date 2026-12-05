import React, { lazy, Suspense } from "react";
import ReactDOM from "react-dom/client";
import "./styles/tailwind.css";
import "./styles/island.css";

const view = new URLSearchParams(location.search).get("view");
const Root = view === "capture"
  ? lazy(() => import("./capture/Capture"))
  : lazy(() => import("./island/Island").then((m) => ({ default: m.Island })));

ReactDOM.createRoot(document.getElementById("root")!).render(<Suspense fallback={null}><Root /></Suspense>);
