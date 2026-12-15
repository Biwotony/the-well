import { useEffect, useState } from "react";
import { type WebsiteScreen, type Navigate, RouteLink } from "./navigation";

export function CookieConsentModal({
  consent,
  onChoose,
  onNavigate,
  screen,
}: {
  consent: string | null | undefined;
  onChoose: (value: "allow" | "decline") => void;
  onNavigate: Navigate;
  screen: WebsiteScreen;
}) {
  const [manualOpen, setManualOpen] = useState(false);
  const hasChosen = consent === "allow" || consent === "decline";
  const open = manualOpen || (!hasChosen && screen !== "privacy");

  useEffect(() => {
    if (!open) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [open]);

  return (
    <>
      <div className="web-container analytics-choice">
        <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
          <button
            type="button"
            className="web-text-button"
            onClick={() => setManualOpen(true)}
          >
            Cookie preferences
          </button>
          <span role="status">
            {consent === "allow" ? "Analytics on" : "Analytics off"}
          </span>
        </div>
      </div>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ohd-cookie-heading"
          style={{
            position: "fixed",
            inset: 0,
            backgroundColor: "rgba(17, 24, 39, 0.48)",
            backdropFilter: "blur(2px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "16px",
            zIndex: 9999,
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: "520px",
              padding: "24px 26px",
              backgroundColor: "#fbf9f5",
              border: "1px solid #ddd6ca",
              borderRadius: "14px",
              boxShadow: "0 20px 40px rgba(28, 25, 23, 0.18)",
              color: "#1f2937",
            }}
          >
            <h2
              id="ohd-cookie-heading"
              style={{
                margin: "0 0 8px 0",
                fontSize: "18px",
                fontWeight: 600,
                lineHeight: 1.35,
                color: "#111827",
              }}
            >
              Respecting your quiet space
            </h2>
            <p
              style={{
                margin: "0 0 20px 0",
                fontSize: "14px",
                lineHeight: 1.6,
                color: "#374151",
              }}
            >
              We keep essential storage on so your account stays signed in and
              your preference is saved. If you don&rsquo;t mind, we also use
              Google Analytics to understand which stories connect with
              readers&mdash;we don&rsquo;t collect your search text or private
              reflections. Full details are in our{" "}
              <span style={{ color: "#1d4ed8" }}>
                <RouteLink
                  className="web-text-button"
                  to={{ screen: "privacy" }}
                  navigate={onNavigate}
                >
                  Privacy &amp; Cookie Policy
                </RouteLink>
              </span>
              .
            </p>
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={() => {
                  onChoose("decline");
                  setManualOpen(false);
                }}
                style={{
                  flex: "1 1 160px",
                  padding: "11px 16px",
                  fontSize: "14px",
                  fontWeight: 600,
                  lineHeight: 1.2,
                  borderRadius: "8px",
                  cursor: "pointer",
                  backgroundColor: "#e5e7eb",
                  color: "#111827",
                  border: "1px solid #9ca3af",
                }}
              >
                Decline optional
              </button>
              <button
                type="button"
                onClick={() => {
                  onChoose("allow");
                  setManualOpen(false);
                }}
                style={{
                  flex: "1 1 160px",
                  padding: "11px 16px",
                  fontSize: "14px",
                  fontWeight: 600,
                  lineHeight: 1.2,
                  borderRadius: "8px",
                  cursor: "pointer",
                  backgroundColor: "#1d4ed8",
                  color: "#ffffff",
                  border: "1px solid #1d4ed8",
                }}
              >
                Allow analytics
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
