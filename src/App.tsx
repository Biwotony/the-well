import { lazy, Suspense } from "react";

const WebsiteApp = lazy(() => import("./WebsiteApp"));
const DevicePreviewApp = lazy(() => import("./DevicePreviewApp"));

export default function App() {
  const devicePreview = new URLSearchParams(window.location.search).get("preview") === "device";

  return (
    <Suspense fallback={<main aria-busy="true" aria-live="polite" className="app-loading">Loading Our Honest Days…</main>}>
      {devicePreview ? <DevicePreviewApp /> : <WebsiteApp />}
    </Suspense>
  );
}
