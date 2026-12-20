import { OwnerInbox } from "./OwnerInbox";
import { useEffect, useState, type FormEvent } from "react";
import { ArrowRightIcon, Cross2Icon, LockClosedIcon, PersonIcon } from "@radix-ui/react-icons";
import { type EditorialAuthState } from "../lib/supabase";
import {
  loadEditorialEpisode,
  loadEditorialWorkspace,
  inspectAgentRun,
  runManualAgent,
  type EditorialAgentRun,
  type SavedResponse,
  saveChallenge,
  saveEpisode,
  saveJourney,
  saveJourneyStep,
  saveSeries,
  transitionEditorialItem,
  type ContentStatus,
  type EditorialChallenge,
  type EditorialEntity,
  type EditorialEpisode,
  type EditorialJourney,
  type EditorialJourneyStep,
  type EditorialQueueItem,
  type EditorialSeries,
  type EditorialWorkspace,
} from "../lib/editorial";

export function WebsiteStudio({
  auth,
  queue,
  queueError,
  queueLoading,
  onReview,
  onSignIn,
  onSignOut,
}: {
  auth: EditorialAuthState;
  queue: EditorialQueueItem[];
  queueError: string;
  queueLoading: boolean;
  onReview: (item: EditorialQueueItem) => void;
  onSignIn: () => void;
  onSignOut: () => void;
}) {
  if (auth.status !== "authorized") {
    const message = auth.status === "loading"
      ? "Checking your editorial session…"
      : auth.status === "unauthorized"
        ? `This signed-in account has the ${auth.role} role, which does not include editorial access.`
        : auth.status === "error"
          ? auth.message
          : auth.message ?? "Sign in with an approved editor or administrator account to continue.";

    return (
      <main className="web-page web-container" data-testid="studio-screen">
        <div className="web-page-intro"><p className="kicker mineral">Editorial studio</p><h1>Editorial access is protected.</h1><p>{message}</p></div>
        <section className="web-studio-access" aria-live="polite">
          <LockClosedIcon />
          <div><h2>Sign in to your workspace.</h2><p>This space is for the Our Honest Days editorial team.</p></div>
          {auth.status === "loading" ? <p role="status">Checking access…</p> : null}
          {auth.status === "unauthorized" ? <button className="secondary-button" onClick={onSignOut}>Sign out</button> : null}
          {auth.status === "signed_out" || auth.status === "error" ? <button className="primary-button clay" onClick={onSignIn}><PersonIcon /> Sign in as an editor</button> : null}
        </section>
      </main>
    );
  }

  return (
    <main className="web-page web-container" data-testid="studio-screen">
      <div className="studio-mast"><div><p className="kicker mineral">Our Honest Days</p><h1>Editorial Studio</h1></div>
        <button type="button" className="secondary-button" onClick={onSignOut}>Sign out</button></div>
      <EditorialWorkspaceManager key={auth.userId} userId={auth.userId} owner={auth.role==="admin"} />
    </main>
  );
}

type StudioTab = "overview" | "inbox" | "agents" | "stories" | "journeys" | "practices" | "history";
type StudioForm =
  | { kind: "series"; item?: EditorialSeries }
  | { kind: "episode"; item?: EditorialEpisode; parentId?: string }
  | { kind: "journey"; item?: EditorialJourney }
  | { kind: "step"; item?: EditorialJourneyStep; parentId?: string }
  | { kind: "challenge"; item?: EditorialChallenge };

function EditorialWorkspaceManager({ userId, owner }: { userId: string; owner:boolean }) {
  const [workspace, setWorkspace] = useState<EditorialWorkspace | null>(null);
  const [tab, setTab] = useState<StudioTab>(owner?"overview":"stories");
  const [revision,setRevision]=useState(0);
  const reload=async()=>{await refresh();setRevision(n=>n+1);};
  const navigate=(next:StudioTab)=>{setTab(next);setMessage("");};
  const [form, setForm] = useState<StudioForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const refresh = async () => {
    setError("");
    try {
      setWorkspace(await loadEditorialWorkspace());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The editorial workspace could not be loaded.");
    }
  };

  useEffect(() => { void refresh(); }, []);

  const transition = async (entity: EditorialEntity, id: string, from: ContentStatus, to: ContentStatus) => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await transitionEditorialItem(entity, id, from, to);
      setMessage(to === "published" ? "Published after human approval." : `Moved to ${statusLabel(to).toLowerCase()}.`);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The lifecycle change failed.");
    } finally {
      setBusy(false);
    }
  };

  const openEpisodeEditor = async (episode: EditorialEpisode) => {
    setBusy(true);
    setError("");
    try {
      setForm({ kind: "episode", item: await loadEditorialEpisode(episode.id) });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The full episode draft could not be loaded.");
    } finally {
      setBusy(false);
    }
  };

  if (!workspace && !error) return <section className="web-studio-panel"><p role="status">Loading the protected editorial workspace…</p></section>;

  return (
    <section className="web-studio-workspace" aria-busy={busy}>
      <nav className="web-studio-tabs" aria-label="Studio sections">
        {([...(owner?["overview","inbox"]:[]),"stories","journeys","practices","agents","history"] as StudioTab[]).map(item=>
          <button type="button" key={item} aria-current={tab===item?"page":undefined} className={tab===item?"active":""} onClick={()=>navigate(item)}>{item[0].toUpperCase()+item.slice(1)}</button>)}
      </nav>
      <div className="studio-sync"><span>Publishing and sending require your approval.</span>
        <button type="button" className="web-text-button" disabled={busy} onClick={()=>void reload()}>Refresh data</button></div>
      {owner&&<div hidden={tab!=="overview"&&tab!=="inbox"}><OwnerInbox overview={tab==="overview"} openInbox={()=>navigate("inbox")} openAgents={()=>navigate("agents")} refreshWorkspace={refresh} revision={revision}/></div>}
      {workspace&&tab==="overview"&&<section aria-label="Agent activity" className="studio-activity">
        <h2>Latest agent activity</h2>
        {(Object.keys(agentNames) as EditorialAgentRun["agent"][]).map(agent=>{
          const run=workspace.agentRuns.find(r=>r.agent===agent);
          return <div key={agent} className="studio-run">
            <div><strong>{agentNames[agent]}</strong><small>{workspace.enabledAgents.includes(agent)?"Enabled":"Paused or unavailable"}</small></div>
            <div><span className={"studio-run-"+(run?.status??"idle")}>{run?.status==="succeeded"?"Completed":run?.status==="failed"?"Failed attempt":run?.status??"No recent run"}</span>
            {run&&<small>{new Date(run.createdAt).toLocaleString()}</small>}</div>
            <span>{run?.actualCostUsd!=null?"$"+run.actualCostUsd.toFixed(6):run?"Cost pending":"—"}</span>
          </div>
        })}
        <button type="button" className="web-text-button" onClick={()=>navigate("agents")}>View run details and controls →</button>
      </section>}
      {workspace&&<div hidden={tab!=="agents"}><AgentDesk workspace={workspace} refresh={reload} /></div>}
      {message ? <p className="studio-message" role="status">{message}</p> : null}
      {error ? <p className="form-message studio-error" role="alert">{error} <button type="button" className="web-text-button" onClick={() => void refresh()}>Try again</button></p> : null}

      {workspace && tab === "stories" ? <div className="web-studio-section">

        <StudioSectionHeading title="Stories and episodes" description="Draft privately, review carefully, and publish each series and episode through the database gate." action="New story" onAction={() => setForm({ kind: "series" })} />
        {workspace.series.length === 0 ? <StudioEmpty text="No stories have been created yet." /> : workspace.series.map((series) => <article className="studio-content-card" key={series.id}>
          <div className="studio-content-heading"><div><span className={`status ${series.status === "published" ? "published" : series.status === "in_review" ? "review" : "draft"}`}>{statusLabel(series.status)}</span><h3>{series.title}</h3><p>{series.summary}</p></div><LifecycleControls busy={busy} entity="story_series" id={series.id} status={series.status} onTransition={transition} /></div>
          <div className="studio-card-actions">{series.status === "draft" ? <button className="secondary-button" onClick={() => setForm({ kind: "series", item: series })}>Edit story</button> : null}<button className="secondary-button" onClick={() => setForm({ kind: "episode", parentId: series.id })}>Add episode</button>{series.status !== "published" ? <details className="studio-preview"><summary>Secure preview</summary><blockquote>{series.featuredQuote ?? series.summary}</blockquote></details> : null}</div>
          <div className="studio-subitems">{workspace.episodes.filter((episode) => episode.seriesId === series.id).map((episode) => <div className="studio-subitem" key={episode.id}><div><small>Episode {episode.episodeNumber} · {statusLabel(episode.status)}</small><strong>{episode.title}</strong><span>{episode.excerpt}</span></div><div>{episode.status === "draft" ? <button className="web-text-button" disabled={busy} onClick={() => void openEpisodeEditor(episode)}>Edit</button> : null}<LifecycleControls compact busy={busy} entity="story_episodes" id={episode.id} status={episode.status} onTransition={transition} /></div></div>)}</div>
        </article>)}
      </div> : null}

      {workspace && tab === "journeys" ? <div className="web-studio-section">
        <StudioSectionHeading title="Guided journeys" description="Journey steps stay editable only while their parent journey is a draft." action="New journey" onAction={() => setForm({ kind: "journey" })} />
        {workspace.journeys.length === 0 ? <StudioEmpty text="No journeys have been created yet." /> : workspace.journeys.map((journey) => <article className="studio-content-card" key={journey.id}><div className="studio-content-heading"><div><span className="status draft">{statusLabel(journey.status)}</span><h3>{journey.title}</h3><p>{journey.summary}</p></div><LifecycleControls busy={busy} entity="journeys" id={journey.id} status={journey.status} onTransition={transition} /></div><div className="studio-card-actions">{journey.status === "draft" ? <><button className="secondary-button" onClick={() => setForm({ kind: "journey", item: journey })}>Edit journey</button><button className="secondary-button" onClick={() => setForm({ kind: "step", parentId: journey.id })}>Add step</button></> : null}</div><div className="studio-subitems">{workspace.steps.filter((step) => step.journeyId === journey.id).map((step) => <div className="studio-subitem" key={step.id}><div><small>Step {step.stepNumber}</small><strong>{step.title}</strong><span>{step.description}</span></div>{journey.status === "draft" ? <button className="web-text-button" onClick={() => setForm({ kind: "step", item: step })}>Edit</button> : null}</div>)}</div></article>)}
      </div> : null}

      {workspace && tab === "practices" ? <div className="web-studio-section">
        <StudioSectionHeading title="Practices and challenges" description="Keep points and levels quiet while the reflection prompt remains the focus." action="New practice" onAction={() => setForm({ kind: "challenge" })} />
        {workspace.challenges.length === 0 ? <StudioEmpty text="No practices have been created yet." /> : workspace.challenges.map((challenge) => <article className="studio-content-card" key={challenge.id}><div className="studio-content-heading"><div><span className="status draft">{statusLabel(challenge.status)}</span><h3>{challenge.title}</h3><p>{challenge.prompt}</p><small>{challenge.estimatedMinutes} minutes · Level {challenge.levelRequired} · {challenge.pointsReward} points</small></div><LifecycleControls busy={busy} entity="challenges" id={challenge.id} status={challenge.status} onTransition={transition} /></div>{challenge.status === "draft" ? <button className="secondary-button" onClick={() => setForm({ kind: "challenge", item: challenge })}>Edit practice</button> : null}</article>)}
      </div> : null}

      {workspace && tab === "history" ? <div className="web-studio-section"><StudioSectionHeading title="Publication history" description="Recent status changes recorded by the database audit trail." />{workspace.audit.length === 0 ? <StudioEmpty text="No publication history has been recorded yet." /> : <ol className="studio-audit-list">{workspace.audit.map((item) => <li key={item.id}><span>{item.entityTable.replaceAll("_", " ")}</span><strong>{item.oldStatus ? statusLabel(item.oldStatus) : "Created"} → {item.newStatus ? statusLabel(item.newStatus) : item.action}</strong><time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString()}</time></li>)}</ol>}</div> : null}

      {workspace && form ? <StudioEditorForm form={form} userId={userId} workspace={workspace} onCancel={() => setForm(null)} onSaved={async () => { setForm(null); setMessage("Draft saved securely."); await refresh(); }} /> : null}
    </section>
  );
}

function StudioSectionHeading({ action, description, onAction, title }: { action?: string; description: string; onAction?: () => void; title: string }) {
  return <div className="studio-section-heading"><div><h2>{title}</h2><p>{description}</p></div>{action && onAction ? <button className="primary-button clay" onClick={onAction}>{action}</button> : null}</div>;
}

function StudioEmpty({ text }: { text: string }) {
  return <p className="studio-empty">{text}</p>;
}

function statusLabel(status: ContentStatus) {
  return status === "in_review" ? "In review" : status[0].toUpperCase() + status.slice(1);
}

function LifecycleControls({ busy, compact = false, entity, id, onTransition, status }: { busy: boolean; compact?: boolean; entity: EditorialEntity; id: string; onTransition: (entity: EditorialEntity, id: string, from: ContentStatus, to: ContentStatus) => Promise<void>; status: ContentStatus }) {
  const action = (to: ContentStatus, label: string) => <button disabled={busy} className={compact ? "web-text-button" : "secondary-button"} onClick={() => void onTransition(entity, id, status, to)}>{label}</button>;
  if (status === "draft") return <div className="studio-lifecycle">{action("in_review", "Submit for review")}</div>;
  if (status === "in_review") return <div className="studio-lifecycle">{action("draft", "Request changes")}{action("approved", "Approve")}</div>;
  if (status === "approved") return <div className="studio-lifecycle">{action("draft", "Return to draft")}<details className="studio-confirm"><summary>Publish</summary><p>This makes the item public immediately.</p><button disabled={busy} className="primary-button clay" onClick={() => void onTransition(entity, id, status, "published")}>Confirm publication</button></details></div>;
  if (status === "published") return <div className="studio-lifecycle"><details className="studio-confirm"><summary>Unpublish</summary><p>The public item will be archived.</p><button disabled={busy} className="secondary-button" onClick={() => void onTransition(entity, id, status, "archived")}>Confirm unpublish</button></details></div>;
  return <div className="studio-lifecycle">{action("draft", "Reopen as draft")}</div>;
}

function initialStudioValues(form: StudioForm): Record<string, string> {
  if (form.kind === "series") return { title: form.item?.title ?? "", slug: form.item?.slug ?? "", summary: form.item?.summary ?? "", featuredQuote: form.item?.featuredQuote ?? "", coverUrl: form.item?.coverUrl ?? "", sensitiveTopics: form.item?.sensitiveTopics.join(", ") ?? "" };
  if (form.kind === "episode") return { seriesId: form.item?.seriesId ?? form.parentId ?? "", episodeNumber: String(form.item?.episodeNumber ?? 1), title: form.item?.title ?? "", excerpt: form.item?.excerpt ?? "", body: form.item?.body ?? "", readingMinutes: String(form.item?.readingMinutes ?? 6) };
  if (form.kind === "journey") return { title: form.item?.title ?? "", slug: form.item?.slug ?? "", summary: form.item?.summary ?? "", durationDays: String(form.item?.durationDays ?? 7) };
  if (form.kind === "step") return { journeyId: form.item?.journeyId ?? form.parentId ?? "", stepNumber: String(form.item?.stepNumber ?? 1), title: form.item?.title ?? "", description: form.item?.description ?? "", challengeId: form.item?.challengeId ?? "" };
  return { title: form.item?.title ?? "", slug: form.item?.slug ?? "", prompt: form.item?.prompt ?? "", scriptureReference: form.item?.scriptureReference ?? "", estimatedMinutes: String(form.item?.estimatedMinutes ?? 6), levelRequired: String(form.item?.levelRequired ?? 1), pointsReward: String(form.item?.pointsReward ?? 20) };
}

function StudioEditorForm({ form, onCancel, onSaved, userId, workspace }: { form: StudioForm; onCancel: () => void; onSaved: () => Promise<void>; userId: string; workspace: EditorialWorkspace }) {
  const [values, setValues] = useState<Record<string, string>>(() => initialStudioValues(form));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const title = `${form.item ? "Edit" : "Create"} ${form.kind === "series" ? "story" : form.kind === "challenge" ? "practice" : form.kind}`;
  const field = (name: string, label: string, options: { min?: number; type?: string; placeholder?: string; required?: boolean } = {}) => <label>{label}<input required={options.required ?? true} min={options.min} minLength={options.type === "number" ? undefined : options.min} type={options.type ?? "text"} value={values[name] ?? ""} placeholder={options.placeholder} onChange={(event) => setValues((current) => ({ ...current, [name]: event.target.value }))} /></label>;
  const area = (name: string, label: string, minLength = 1, required = true) => <label>{label}<textarea className={name==="body"?"studio-story-text":undefined} required={required} minLength={minLength} value={values[name] ?? ""} onChange={(event) => setValues((current) => ({ ...current, [name]: event.target.value }))} /></label>;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (form.kind === "series") await saveSeries({ title: values.title, slug: values.slug, summary: values.summary, featuredQuote: values.featuredQuote || null, coverUrl: values.coverUrl || null, sensitiveTopics: values.sensitiveTopics.split(",").map((topic) => topic.trim()).filter(Boolean) }, userId, form.item?.id);
      if (form.kind === "episode") await saveEpisode({ seriesId: values.seriesId, episodeNumber: Number(values.episodeNumber), title: values.title, excerpt: values.excerpt, body: values.body, readingMinutes: Number(values.readingMinutes) }, userId, form.item?.id);
      if (form.kind === "journey") await saveJourney({ title: values.title, slug: values.slug, summary: values.summary, durationDays: Number(values.durationDays) }, userId, form.item?.id);
      if (form.kind === "step") await saveJourneyStep({ journeyId: values.journeyId, stepNumber: Number(values.stepNumber), title: values.title, description: values.description, challengeId: values.challengeId || null }, form.item?.id);
      if (form.kind === "challenge") await saveChallenge({ title: values.title, slug: values.slug, prompt: values.prompt, scriptureReference: values.scriptureReference || null, estimatedMinutes: Number(values.estimatedMinutes), levelRequired: Number(values.levelRequired), pointsReward: Number(values.pointsReward) }, userId, form.item?.id);
      await onSaved();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The draft could not be saved.");
    } finally {
      setBusy(false);
    }
  };

  const select = (name: string, label: string, options: { value: string; label: string }[], required = true) => <label>{label}<select required={required} value={values[name] ?? ""} onChange={(event) => setValues((current) => ({ ...current, [name]: event.target.value }))}><option value="">Choose one</option>{options.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}</select></label>;

  return <div className="studio-editor-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel(); }}><section className="studio-editor" role="dialog" aria-modal="true" aria-labelledby="studio-editor-title"><div className="studio-editor-header"><div><p className="kicker mineral">Protected draft workspace</p><h2 id="studio-editor-title">{title}</h2></div><button aria-label="Close editor" className="dialog-close" onClick={onCancel}><Cross2Icon /></button></div><form onSubmit={submit} className="studio-editor-form">
    {form.kind === "series" ? <>{field("title", "Story title", { min: 3 })}{field("slug", "URL slug", { min: 3, placeholder: "a-clear-short-slug" })}{area("summary", "Summary", 20)}{area("featuredQuote", "Featured quote", 1, false)}{field("coverUrl", "Approved cover image URL", { required: false })}{field("sensitiveTopics", "Sensitive topics, separated by commas", { required: false })}</> : null}
    {form.kind === "episode" ? <>{select("seriesId", "Story series", workspace.series.map((item) => ({ value: item.id, label: item.title })))}<div className="studio-field-row">{field("episodeNumber", "Episode order", { min: 1, type: "number" })}{field("readingMinutes", "Reading minutes", { min: 1, type: "number" })}</div>{field("title", "Episode title", { min: 3 })}{area("excerpt", "Short excerpt", 10)}{area("body", "Episode body", 20)}</> : null}
    {form.kind === "journey" ? <>{field("title", "Journey title", { min: 3 })}{field("slug", "URL slug", { min: 3 })}{area("summary", "Summary", 20)}{field("durationDays", "Duration in days", { min: 1, type: "number" })}</> : null}
    {form.kind === "step" ? <>{select("journeyId", "Journey", workspace.journeys.filter((item) => item.status === "draft").map((item) => ({ value: item.id, label: item.title })))}{field("stepNumber", "Step order", { min: 1, type: "number" })}{field("title", "Step title", { min: 3 })}{area("description", "Step description", 10)}{select("challengeId", "Linked practice (optional)", workspace.challenges.map((item) => ({ value: item.id, label: item.title })), false)}</> : null}
    {form.kind === "challenge" ? <>{field("title", "Practice title", { min: 3 })}{field("slug", "URL slug", { min: 3 })}{area("prompt", "Reflection prompt", 10)}{field("scriptureReference", "Scripture reference", { required: false })}
      <div className="studio-field-row">{field("estimatedMinutes", "Minutes", { min: 1, type: "number" })}{field("levelRequired", "Level", { min: 1, type: "number" })}{field("pointsReward", "Points", { min: 0, type: "number" })}</div></> : null}
    {error ? <p className="form-message" role="alert">{error}</p> : null}<div className="studio-form-actions"><button type="button" className="secondary-button" onClick={onCancel}>Cancel</button><button type="submit" className="primary-button clay" disabled={busy}>{busy ? "Saving…" : "Save draft"}</button></div>
  </form></section></div>;
}

export function EditorialQueueCard({ item, onReview }: { item: EditorialQueueItem; onReview: (item: EditorialQueueItem) => void }) {
  return (
    <article className={`review-item${item.status === "draft" ? " compact" : ""}`}>
      <div className="review-topline"><span className={item.status === "in_review" ? "status review" : "status draft"}>{item.status === "in_review" ? "In review" : "Draft"}</span><span>{item.origin === "agent" ? "Agent draft" : "Human draft"}</span></div>
      <h3>{item.title}</h3>
      <p>{item.summary}</p>
      {item.status === "in_review" ? <button className="primary-button clay" onClick={() => onReview(item)}>Review and approve <ArrowRightIcon /></button> : <p className="web-session-note">Move this draft into review only after consent, safety, and editorial checks are recorded.</p>}
    </article>
  );
}

const agentNames = {
  story_intelligence: "Story Intelligence",
  content_factory: "Content Factory",
  growth_retention: "Growth & Retention",
  chief_operator: "Chief Operator",
} as const;

function AgentDesk({workspace, refresh}: {workspace: EditorialWorkspace; refresh: () => Promise<void>}) {
  type Agent = EditorialAgentRun["agent"];
  const [agent, select] = useState<Agent>("content_factory");
  const [briefs, setBriefs] = useState<Partial<Record<Agent,string>>>({});
  const [facts, setFacts] = useState<Partial<Record<Agent,string>>>({});
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const brief = briefs[agent] ?? "";
  const needsData = agent === "growth_retention" || agent === "chief_operator";
  const label = agentNames[agent];
  async function run() {
    if (busy) return;
    setBusy(true); setNote("");
    try {
      const result = await runManualAgent(agent, brief, facts[agent] ?? "");
      setNote(result.status === "succeeded" ? (agent === "content_factory" ? "Private draft created for review." : "Private report ready in Recent agent runs.") : "Check the run status below.");
    } catch (e) { setNote(e instanceof Error ? e.message : "Check recent runs before retrying."); }
    finally { await refresh(); setBusy(false); }
  }
  return <section className="studio-agent-control" aria-busy={busy}>
    <details className="studio-agent-launch"><summary>Start a private run · paid</summary>
    <div><p className="kicker mineral">Human-supervised assistance</p><h2>{label}</h2></div>
    <div className="studio-agent-actions" role="group" aria-label="Select an agent" style={{flexWrap:"wrap"}}>
      {(Object.keys(agentNames) as Agent[]).map(key =>
        <button key={key} type="button" aria-pressed={key === agent} disabled={busy}
          className={key === agent ? "primary-button clay" : "secondary-button"}
          onClick={() => {select(key); setNote("");}}>{agentNames[key]}</button>)}
    </div>
    <p>{agent === "content_factory" ? "Create a private draft with at least 2,000 words before reflection questions." :
      agent === "story_intelligence" ? "Explore angles and gaps using approved sources." :
      "Provide verified aggregate data only. Leave out personal information and credentials."}</p>
    <label>{needsData ? "Objective" : "Editorial brief"}<textarea value={brief} maxLength={4000} rows={5}
      onChange={event => setBriefs({...briefs, [agent]:event.target.value})} /></label>
    {needsData && <label>{agent === "chief_operator" ? "System snapshot (JSON)" : "Verified metrics (JSON)"}
      <textarea value={facts[agent] ?? ""} rows={3} maxLength={8000} onChange={event => setFacts({...facts,[agent]:event.target.value})}/></label>}
    <div className="studio-agent-actions">
      <button type="button" className="primary-button clay" disabled={busy || !workspace.enabledAgents.includes(agent) ||
        brief.trim().length < 40 || (needsData && !facts[agent]?.trim())} onClick={run}>
        {busy ? "Running…" : agent === "content_factory" ? "Create private draft" : "Run " + label}</button>
      <span>{workspace.enabledAgents.includes(agent) ? "Each new run uses budget. Enter at least 40 characters. Nothing publishes automatically." : "Manual generation is paused."}</span>
    </div>
    {note && <p role="status">{note}</p>}</details>
    <details open className="studio-agent-runs"><summary>Recent agent runs</summary>
      <ol>{workspace.agentRuns.map(run => <ResponseRow key={run.id} run={run} refresh={refresh} />)}</ol>
    </details>
  </section>;
}

function ResponseRow({run,refresh}:{run: EditorialAgentRun;refresh:()=>Promise<void>}) {
  const [saved,setSaved] = useState<SavedResponse | null>(null);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  async function inspect(replay = false) {
    setBusy(true); setMessage("");
    try {
      if (replay) {
        try { await inspectAgentRun(run.id,"reparse"); setMessage("Recovered privately with no new model call."); }
        catch (e) { setMessage(e instanceof Error ? e.message : "Unable to recover."); }
        await refresh();
      }
      setSaved(await inspectAgentRun(run.id,"read"));
    } catch (e) { setMessage(e instanceof Error ? e.message : "Response unavailable."); }
    finally { setBusy(false); }
  }
  return <li style={{display:"block",overflowWrap:"anywhere"}}>
    <strong>{agentNames[run.agent]} · {run.status}</strong>
    <p>{new Date(run.createdAt).toLocaleString()} · {run.model} · {run.actualCostUsd === null ? "Cost pending" : "$"+run.actualCostUsd.toFixed(6)}</p>
    <p>{run.inputTokens ?? "—"} input / {run.outputTokens ?? "—"} output tokens · {run.knowledgeCitations.length} sources</p>
    {run.errorMessage && <p>{run.errorMessage}</p>}
    <details onToggle={event=>{if(event.currentTarget.open && !busy && !saved) void inspect();}}>
      <summary>Raw Response</summary>
      {busy && <p role="status">Loading…</p>}
      {message && <p role="status">{message}</p>}
      {saved && <>
        <p>Finish reason · {saved.finish_reason ?? "unknown"} · {saved.parse_state}</p>
        {saved.parse_error && <p>{saved.parse_error}</p>}
        <pre className="studio-story-text" style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxHeight:"24rem",overflow:"auto"}}>{saved.raw_text}</pre>
        {(run.status === "failed" || saved.stale) && saved.finish_reason === "stop" &&
          <button type="button" className="secondary-button" disabled={busy} onClick={()=>void inspect(true)}>Re-parse · $0</button>}
      </>}
    </details>
  </li>;
}
