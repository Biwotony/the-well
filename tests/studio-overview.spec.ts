import { test, expect } from '@playwright/test';

test('Owner overview opens the right private story, preserves prose style and separates paid controls', async ({page})=>{
  await page.setViewportSize({width:390,height:844});
  const js = 'application/javascript';
  await page.route('**/src/lib/supabase.ts*',route=>route.fulfill({contentType:js,body:`
    export const getSupabaseClient=async()=>({rpc:async()=>({data:{
      items:[{id:"sample",kind:"stories",title:"A private story",payload:{episode:{body:"They walked home together."}},state:"pending",retries:0,version:1}],
      weekly:{runs:2,failed:1,cost_usd:0.03,pending_cost_holds_usd:0},memory:[]}})})
  `}));
  await page.route('**/src/lib/editorial.ts*',route=>route.fulfill({contentType:js,body:`
    export const loadEditorialWorkspace=async()=>({series:[],episodes:[],journeys:[],steps:[],challenges:[],audit:[],agentRuns:[],enabledAgents:[]})
    export const loadEditorialEpisode=null,inspectAgentRun=null,runManualAgent=null,saveChallenge=null,saveEpisode=null,saveJourney=null,saveJourneyStep=null,saveSeries=null,transitionEditorialItem=null
  `}));
  await page.route('**/tests/runtime-fixture.tsx*',route=>route.fulfill({contentType:js,body:`
    import { WebsiteStudio } from "/src/website/Studio.tsx";
    import "/src/app/our-honest-days.css";
    import "/tests/studio-mount.tsx";
  `}));
  await page.goto('/tests/runtime-fixture.html');
  await expect(page.getByText('$0.030000')).toBeVisible();
  await expect(page.getByText('Start a private run · paid')).toBeHidden();
  await expect(page.getByText('A private story',{exact:true}).filter({visible:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole('button',{name:/Review in inbox/}).click();
  const copy=page.getByText('They walked home together.',{exact:true});
  await expect(copy).toBeVisible();
  await expect(copy).toHaveCSS('font-family',/Inter/i);
  await page.getByRole('button',{name:'Agents',exact:true}).click();
  await expect(page.getByText('Recent agent runs')).toBeVisible();
  await expect(page.getByText('Start a private run · paid')).toBeVisible();
  await page.getByRole('button',{name:'Stories',exact:true}).click();
  await expect(page.getByRole('button',{name:'New story'})).toBeVisible();
});
