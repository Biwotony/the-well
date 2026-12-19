import { readFile } from 'node:fs/promises'
import { stripTypeScriptTypes } from 'node:module'
import assert from 'node:assert/strict'
import test from 'node:test'

test('private raw capture precedes validation, replay cannot issue a paid call', async () => {
  const root = new URL('../supabase/functions/', import.meta.url)
  const source = (await readFile(new URL('agent-runner/index.ts', root), 'utf8'))
    .replace(/^import 'jsr:.*$/m, '')
    .replace(/^import .*npm:.*$/m, '')
    .replaceAll('../_shared/', new URL('_shared/', root).href)
  const setup = 'const {Deno,createClient,fetch} = globalThis.__agentHarness; const Supabase = Deno;\n'
  const id = '12345678-1234-1234-1234-123456789012'
  let handler, row, calls = 0, role = 'editor', reason = 'stop'
  const events = []
  const admin = {
    auth: { getUser: async () => ({ data:{ user:{id} } }) },
    from: name => ({select:()=>({eq:()=>({single:async()=>({data:name === 'user_roles' ? {role} :
      {enabled:true,max_input_tokens:6000,max_output_tokens:6000,max_model_calls:1}})})})}),
    rpc: async (name, args) => {
      events.push(args.p_action ?? name)
      if (name==='reserve_agent_run') return {data:[{run_id:id}]}
      if (name==='agent_response_io') {
        if(args.p_action==='save') row={...args.p_data, agent:'content_factory',status:'running'}
        if(args.p_action==='error') row.error=args.p_data.error
        if(args.p_action==='read') return {data:row}
        if(args.p_action==='recover') row.draft=args.p_data.draft
      }
      if(name==='fail_agent_run') row.status='failed'
      if(name==='editorial_context') return {data:{published_story_inventory:{complete:true,total:1,checksum:'a'.repeat(32),items:[{id,slug:'fixture',title:'Fixture'}]}}}
      if(name==='scheduled_agent_owner') return {data:id}
      return {data:[]}
    },
  }
  const raw='{"episode":{"body":"I said "wait" — don’t go."}}'
  globalThis.__agentHarness={
    Deno:{serve:f=>{handler=f},env:{get:key=>key==='AGENT_SCHEDULER_SECRET'?'s'.repeat(40):'mock'},ai:{Session:class {async run(){return []}}}},
    createClient:()=>admin,
    fetch:async(_,init)=>{
      calls++
      assert.equal(JSON.parse(init.body).response_format.json_schema.strict,true)
      return Response.json({usage:{prompt_tokens:120,completion_tokens:400,cost:0.002},
        choices:[{finish_reason:reason,message:{content:raw}}]})
    }
  }
  try {
    const compiled=stripTypeScriptTypes(source,{mode:'transform'})
    await import('data:text/javascript;base64,'+Buffer.from(setup+compiled).toString('base64'))
  } finally {delete globalThis.__agentHarness}
  const invoke=async payload=>handler(new Request('https://test.invalid/',{method:'POST',
    headers:{authorization:'Bearer fixture','idempotency-key':'test-fixture'},body:JSON.stringify(payload)}))
  const scheduled=await handler(new Request('https://test.invalid/',{method:'POST',
    headers:{'x-agent-scheduler-secret':'s'.repeat(40)},
    body:JSON.stringify({scheduled:true,agent:'content_factory',slot:'2026-12-21'})}))
  assert.equal(scheduled.status,400)
  const request={agent:'content_factory',input:{brief:'A private test brief with dialogue and a night at the garage.'}}
  assert.equal((await (await invoke(request)).json()).error,'gateway_response_invalid_json')
  assert.deepEqual(events.slice(-3),['save','error','fail_agent_run'])
  assert.equal(row.raw_text,raw)
  assert.equal(row.actual_cost_usd,0.002)
  assert.match(row.error,/invalid_json/)
  const replay={action:'reparse',run_id:id}
  role='member'
  assert.equal((await invoke({action:'read',run_id:id})).status,403)
  assert.equal((await invoke(replay)).status,403)
  role='editor'
  assert.equal((await invoke({...replay,raw_text:'override'})).status,422)
  assert.equal(calls,1)
  row.raw_text=JSON.stringify({
    title: 'A truthful conversation',
    summary: 'A mature couple learns to speak honestly while keeping safety, respect, and faith in view.',
    featured_quote: 'Honesty became gentler when neither person had to disappear.',
    sensitive_topics: ['marital conflict'],
    episode: { title: 'What they were trying to protect', excerpt: 'After years of avoiding one subject, they begin with a smaller and more honest question.', body: 'One day '.repeat(1000), reading_minutes: 10 },
    reflection_questions: ['What would help this conversation feel safer?', 'What truth can be spoken without accusation?'],
    scripture_references: [{ reference: 'James 1:19', rationale: 'The passage frames listening and restraint without demanding silence.' }],
    editorial_notes: ['Confirm the Scripture context during human review.'],
    safety_notes: ['This draft does not recommend confrontation where coercion or danger is present.'],
    limitations: ['This is an original editorial draft, not testimony or professional advice.'],
  })
  assert.equal((await invoke(replay)).status,200)
  assert.equal(row.draft.readingMinutes,10)
  assert.equal(calls,1)
  reason='length'
  assert.equal((await (await invoke(request)).json()).error,'gateway_response_truncated')
  assert.equal(row.finish_reason,'length')
  assert.equal(row.raw_text,raw)
})
