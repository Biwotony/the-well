import { useEffect, useState } from "react";
import { getSupabaseClient } from "../lib/supabase";
import "./OwnerInbox.css";

const tabs = ["Research","Stories","Assets","Campaigns","Reports"] as const;
type Item = { id:string; kind:string; title:string; state:string; payload:Record<string,unknown>; note:string; retries:number; version:number };
type Snapshot = { items:Item[]; weekly:Record<string,unknown>; memory:{bucket:string;decision:string;detail:string}[] };
const pretty = (value:unknown):string => typeof value==="string" ? value : Array.isArray(value)
  ? value.map(pretty).join("\n") : value && typeof value==="object"
  ? Object.entries(value).map(([label,v])=> label.replaceAll("_"," ")+" · "+pretty(v)).join("\n\n") : String(value??"—");

export function OwnerInbox({overview,openInbox,openAgents,refreshWorkspace,revision}:{
  overview:boolean; openInbox:()=>void; openAgents:()=>void; refreshWorkspace:()=>Promise<void>; revision:number
}){
  const [tab,setTab]=useState<typeof tabs[number]>("Stories");
  const [data,setData]=useState<Snapshot>();
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [notes,setNotes]=useState<Record<string,string>>({});
  const [focusId,setFocusId]=useState("");
  const [archive,setArchive]=useState(false);
  async function act(action="read",item?:Item,kind?:string){
    if(busy) return;
    const key=item?.id??kind??"";
    const note=(notes[key]??"").trim();
    if(["create","revise","reject","schedule","resubmit"].includes(action)&&!note){
      setMessage("Enter your reason, replacement text or schedule first.");return;
    }
    const paid=["desk","draft","rewrite","assets","weekly","growth"].includes(action);
    if(paid&&!window.confirm("Use the existing agent budget for one private run?")) return;
    if(action==="release"&&!window.confirm("Publish this approved story on Our Honest Days now?")) return;
    setBusy(true);setMessage("");
    try{
      const client=await getSupabaseClient();
      if(!client) throw new Error("Studio is offline.");
      if(paid){
        const agent=action==="desk"?"story_intelligence":action==="assets"||action==="growth"?"growth_retention":action==="weekly"?"chief_operator":"content_factory";
        const input=action==="weekly"?{objective:"Write the weekly owner report using the verified weekly context. Identify priorities for each team.",system_snapshot:data?.weekly}:
          action==="growth"?{objective:"Use verified weekly metrics to propose a low-pressure discovery campaign and reader insights.",verified_metrics:data?.weekly}:
          {workflow:action,item_id:item?.id,version:String(item?.version),...(action==="assets"?{objective:"Prepare the promotional bundle for this approved story."}:
          {brief:action==="desk"?"Review the submitted story in isolation against the editorial checks.":action==="rewrite"?"Revise the supplied draft following the review notes. Retain the story title and voice.":"Write an original story from the approved assignment and recommended angle.",knowledge_query:item?.title})};
        const idempotency_key=crypto.randomUUID();
        const result=await client.functions.invoke("agent-runner",{body:{agent,input,idempotency_key}});
        if(result.data?.status==="guardrail_fallback") throw new Error("Held for owner review. No message was sent and no model was called.");
        if(result.error||result.data?.status!=="succeeded") throw new Error("Run did not complete. Check the budget and recent runs before retrying.");
      }
      const result=await client.rpc("owner_inbox",{p_action:paid?"read":action,p_data:{kind,id:item?.id,version:item?.version,note}});
      if(result.error) throw new Error(result.error.message);
      setData(result.data);
      if(action!=="read") await refreshWorkspace();
      if(!paid&&action!=="read") setNotes(prev=>({...prev,[key]:""}));
      setMessage(paid?"Private result saved.":action==="schedule"?"Scheduled for manual release.":action==="read"?"":"Decision saved.");
    }catch(error){setMessage(error instanceof Error?error.message:"Refresh the inbox.");}
    finally{setBusy(false);}
  }
  useEffect(()=>{void act();},[revision]);
  const items=data?.items??[];
  const group=(name:string)=>items.filter(i=>(i.kind===name.toLowerCase()||(name==="Stories"&&i.kind==="briefs"))&&
    archive===["released","archived","superseded","used"].includes(i.state));
  const field=(key:string,label:string)=><label>{label}<textarea rows={3} value={notes[key]??""} maxLength={["preferences","performance"].includes(key)?500:6000}
    onChange={e=>setNotes({...notes,[key]:e.target.value})}/></label>;
  const button=(action:string,label:string,i?:Item,kind?:string)=><button type="button" className="secondary-button" disabled={busy} onClick={()=>void act(action,i,kind)}>{label}</button>;
  const create=(kind:string,label:string)=><details><summary>{label}</summary>{field(kind,"Use aggregate information only. Omit personal details.")}{button("create","Save",undefined,kind)}</details>;
  const waiting=items.filter(i=>["pending","human","owner_revision","approved","scheduled"].includes(i.state)
    &&!(i.kind==="research"&&i.state==="approved")&&!(i.state==="approved"&&["reports","campaigns","assets"].includes(i.kind)));
  const human=waiting.filter(i=>i.state==="human");
  const priority=human[0]??waiting.find(i=>i.kind==="stories")??waiting[0];
  const go=(item?:Item)=>{
    setArchive(false);setFocusId(item?.id??"");
    setTab(tabs.find(t=>t.toLowerCase()===item?.kind)??"Stories");
    openInbox();
  };
  const labels:Record<string,string>={pending:"Awaiting review",human:"Needs your judgment",desk:"At the editorial desk",ai_revision:"Being revised",owner_revision:"Revision requested",approved:"Approved",scheduled:"Scheduled for manual release"};
  const headline=(i:Item)=>i.kind==="briefs"?"Story brief":i.kind==="reports"&&i.payload.type!=="guardrail_hold"?"Owner report":i.kind==="campaigns"?"Campaign proposal":i.title;
  const money=(value:unknown)=>value==null?"—":"$"+Number(value).toFixed(6);
  return <>
    {overview&&<section className="studio-overview" aria-label="Owner overview" aria-busy={busy}>
      <div className="studio-focus">
        <div><p className="kicker">Your next decision</p>
        <h2>{!data?busy?"Loading your inbox…":"Inbox unavailable":priority?headline(priority):"You’re all caught up."}</h2>
        <p>{priority?(labels[priority.state]??priority.state)+" · "+priority.kind:"Stories stay private until you publish them."}</p></div>
        <button type="button" className="primary-button" onClick={()=>go(priority)}>{priority?"Review in inbox":"Open inbox"} →</button>
      </div>
      {message&&<p role="status">{message}</p>}
      <div className="studio-figures">
        <button onClick={()=>go(priority)}><span>Awaiting action</span><strong>{data?waiting.length:"—"}</strong><small>{data?human.length+" need human judgment":"Inbox"}</small></button>
        <button onClick={openAgents}><span>Runs · 7 days</span><strong>{String(data?.weekly.runs??"—")}</strong><small>{String(data?.weekly.failed??"—")} failed attempts</small></button>
        <button onClick={openAgents}><span>Agent cost · 7 days</span><strong>{money(data?.weekly.cost_usd)}</strong><small>{money(data?.weekly.pending_cost_holds_usd)} on hold</small></button>
      </div>
    </section>}
    <div hidden={overview}><section className="ohd-inbox" aria-busy={busy}>
    <p className="kicker mineral">Private · Owner approval</p>
    <h2>Editorial inbox</h2>
    <div className="ohd-actions">{tabs.map(name=><button type="button" key={name} aria-pressed={tab===name} onClick={()=>setTab(name)}>{name} · {group(name).length}</button>)}</div>
    <div className="ohd-actions">{button("read","Refresh")}<button type="button" onClick={()=>setArchive(!archive)}>{archive?"View active":"View history"}</button></div>
    <p role="status">{busy?"Working…":message}</p>
    {data&&!archive&&tab==="Reports"&&<>
      <h3>Last seven days and current queue</h3><details><summary>View all weekly figures</summary><div className="ohd-copy">{pretty(data.weekly)}</div></details>
      {button("weekly","Run Chief Operator · paid")}
      {create("performance","Record verified reader metrics or a lesson")}
      {create("preferences","Add a permanent editorial preference")}
      <details><summary>Editorial memory</summary>{data.memory.map((m,n)=><p key={n}><strong>{m.bucket} · {m.decision}</strong> {m.detail}</p>)}</details>
    </>}
    {data&&!archive&&["Research","Assets","Campaigns"].includes(tab)&&create(tab.toLowerCase(),"Add "+tab.toLowerCase())}
    {data&&!archive&&tab==="Campaigns"&&button("growth","Propose a campaign · paid")}
    {data&&!group(tab).length&&<p>No {archive?"past":"active"} items here.</p>}
    {group(tab).map(i=>{
      const approved=["approved","scheduled"].includes(i.state);
      const story=i.kind==="stories";
      return <details key={i.id} open={focusId===i.id} onToggle={e=>{if(e.currentTarget.open)setFocusId(i.id);else setFocusId(id=>id===i.id?"":id);}}><summary><small>{i.kind} · {labels[i.state]??i.state.replaceAll("_"," ")}{story?" · AI revisions "+i.retries+"/2":""}</small>{headline(i)}</summary>
        {story&&typeof (i.payload.episode as {body?:unknown})?.body==="string"?<>
          <div className="ohd-copy studio-story-text">{String((i.payload.episode as {body:string}).body)}</div>
          <details><summary>Reflection questions and editorial notes</summary><div className="ohd-copy">{pretty({...i.payload,episode:Object.fromEntries(Object.entries(i.payload.episode as Record<string,unknown>).filter(([key])=>key!=="body"))})}</div></details>
        </>:<div className="ohd-copy">{pretty(i.payload)}</div>}
        {i.note&&<p><strong>Last note</strong> {i.note}</p>}
        {!archive&&field(i.id,"Decision note, replacement text or future date with time zone")}
        <div className="ohd-actions">
        {i.state==="archived"&&button("restore","Return to owner",i)}
        {i.state==="desk"&&button("desk","Independent review · paid",i)}
        {story&&["owner_revision","ai_revision"].includes(i.state)&&button("rewrite","Revise draft · paid",i)}
        {i.state==="owner_revision"&&["research","assets","campaigns"].includes(i.kind)&&button("resubmit","Replace and resubmit",i)}
        {i.payload.type!=="guardrail_hold"&&["pending","human"].includes(i.state)&&button("approve","Approve",i)}
        {approved&&i.kind==="briefs"&&button("draft","Create draft · paid",i)}
        {story&&(approved||i.state==="released")&&button("assets","Prepare assets · paid",i)}
        {story&&approved&&button("release","Publish story",i)}
        {i.state==="approved"&&["stories","assets","campaigns"].includes(i.kind)&&button("schedule","Schedule manually",i)}
        {!archive&&["research","stories","campaigns","assets"].includes(i.kind)&&button("revise","Request revision",i)}
        {!archive&&button("reject","Reject",i)}
        </div>
        {approved&&["assets","campaigns"].includes(i.kind)&&<p>Ready for manual distribution. Send email only to confirmed weekly subscribers.</p>}
      </details>;
    })}
  </section></div></>;
}
