import { track } from "../lib/analytics";
import { useState } from "react";

export function CopyLink({ path, label }: { path: string; label: string }) {
  const [message, setMessage] = useState("");
  const link = "https://ourhonestdays.com" + path;
  return <div className="copy-link"><button type="button" className="web-text-button" onClick={async () => {
    try { await navigator.clipboard.writeText(link); track(path === "/feed.xml" ? "copy_feed_link" : "copy_story_link"); setMessage("Link copied"); }
    catch { setMessage(link); }
  }}>{label}</button>{message && <span role="status">{message}</span>}</div>;
}
