import { useState, useEffect } from "react";
import { getSupabaseClient } from "./lib/supabase";

export function ReaderGate({ slug }: { slug: string }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [weekly, setWeekly] = useState(false);
  const [error, setError] = useState("");
  const [wait, setWait] = useState(0);
  useEffect(() => {
    if (!wait) return;
    const id = window.setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  async function submit(verify: boolean) {
    if (busy || (!verify && wait > 0)) return;
    setBusy(true);
    setError("");
    try {
      const client = await getSupabaseClient();
      if (!client) throw new Error();
      const address = email.trim();
      if (!verify) {
        const { error } = await client.auth.signInWithOtp({
          email: address, options: { shouldCreateUser: true, data: { source_story: slug } },
        });
        if (error) {
          setError(error.status === 429 ? "Please wait a minute before requesting another code." : "We couldn’t send a code. Check the address or try again later.");
          return;
        }
        setCode("");
        setWait(60);
        setSent(true);
        return;
      }
      const { data, error } = await client.auth.verifyOtp({ email: address, token: code, type: "email" });
      if (error || !data.session || !data.user) {
        setError("That code didn’t work. Check the latest email or request a new code.");
        return;
      }
      if (weekly) {
        const result = await client.from("subscribers").update({ weekly_opt_in: true })
          .eq("id", data.user.id).select("weekly_opt_in").maybeSingle();
        if (!result.data?.weekly_opt_in) {
          window.alert("You’re signed in. We couldn’t add you to the weekly list. You can try again on the About page.");
        }
      }
    } catch {
      setError("We couldn’t connect. Check your connection and try again.");
    } finally { setBusy(false); }
  }

  return <section className="reader-gate" aria-labelledby="gate-title">
    <h2 id="gate-title">{sent ? "Check your email" : "Continue reading for free"}</h2>
    <p>{sent ? "Enter the six-digit code we sent to " + email.trim() + " to keep reading here." : "Enter your email to unlock the full story. We’ll send you a six-digit code. No password needed."}</p>
    <form onSubmit={event => { event.preventDefault(); void submit(sent); }}>
      {sent ? <label>Verification code<input key="code" autoFocus autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={event => setCode(event.target.value.replace(/[^0-9]/g, ""))} /></label>
        : <label>Email address<input key="email" autoComplete="email" type="email" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} /></label>}
      <label className="weekly-choice"><input type="checkbox" checked={weekly} onChange={event => setWeekly(event.target.checked)} /> Send me one honest story a week. I can unsubscribe anytime.</label>
      {error && <p role="alert">{error}</p>}
      <button className="primary-button clay" type="submit" disabled={busy || (!sent && wait > 0)}>{busy ? "One moment…" : sent ? "Verify and continue" : wait ? "Try again in " + wait + "s" : "Unlock Story"}</button>
      {sent && <div><button type="button" className="web-text-button" disabled={busy || wait > 0} onClick={() => void submit(false)}>{wait ? "Resend in " + wait + "s" : "Resend code"}</button> <button type="button" className="web-text-button" disabled={busy} onClick={() => { setSent(false); setCode(""); setError(""); }}>Change email</button></div>}
    </form>
    <small>We save your email and the story you join from. <a href="/privacy" target="_blank" rel="noopener noreferrer">Privacy &amp; care</a></small>
  </section>;
}
