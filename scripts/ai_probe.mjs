// Runs paired deterministic measurements with the same seed, army policy and sampling interval.
import { readFileSync, writeFileSync } from 'node:fs';
import { CAMPAIGN_STAGES } from '../js/data/campaign.js';
import { BattleEngine } from '../js/sim/battleEngine.js';
import { CampaignEngine } from '../js/sim/campaignEngine.js';
import { buildScenario, createEngine } from '../js/sim/scenario.js';
import { StarterArmy } from '../js/ai/armyDraft.js';
import { FACTIONS, GRID_COLS, GRID_ROWS, TERRAIN, UNIT_STATS, UNIT_TYPES, getCounterMultiplier, SIM_TICK_RATE } from '../js/core/constants.js';

const arg=(key,fallback)=>process.argv.find(s=>s.startsWith('--'+key+'='))?.slice(key.length+3)??fallback;
const live=u=>u.alive&&!u.routed&&!u.fled&&!u.isSiegeTrain&&!u.dockedWall;
const empty=()=>({idleNearFightSeconds:0,squadSeconds:0,attacks:0,counters:0,switches:0,damage:0,ignoredDamage:0});
const totals=()=>({HAN:empty(),CHU:empty()});
const period=10;
function monitor(engine, limit=Infinity){
  const totalsBySide=totals(),lastHits=new Map(),lastTargets=new Map();
  const old=engine.listeners.hit;
  engine.listeners.hit=event=>{
    const {attacker,defender,dmg}=event;
    if(defender?.id!=null)lastHits.set(defender.id,engine.tick);
    if(attacker?.type&&defender?.type){
      const row=totalsBySide[attacker.faction];
      row.attacks++;
      if(getCounterMultiplier(attacker.type,defender.type)>=1.25)row.counters++;
      const target=totalsBySide[defender.faction];
      target.damage+=dmg;
      if(defender._aimId!==attacker.id)target.ignoredDamage+=dmg;
    }
    old?.(event);
  };
  while(!engine.finished&&engine.tick<limit){
    engine.stepTick();
    if(engine.tick%period)continue;
    const dt=period/SIM_TICK_RATE;
    for(const u of engine.units){
      if(!live(u))continue;
      const row=totalsBySide[u.faction];
      row.squadSeconds+=dt;
      const aim=u._aimId??null,previous=lastTargets.get(u.id);
      if(aim!=null&&previous!=null&&previous!==aim)row.switches++;
      if(aim!=null)lastTargets.set(u.id,aim);
      const fighting=engine.tick-(u.lastStrikeTick??-1000)<=60||engine.tick-(lastHits.get(u.id)??-1000)<=60;
      if(fighting||u.isMoving)continue;
      let nearFight=false;
      engine._forEachNearbyUnit(u.x,u.y,5,ally=>{
        if(nearFight||ally===u||!live(ally)||ally.faction!==u.faction||Math.hypot(ally.x-u.x,ally.y-u.y)>5)return;
        if(engine.tick-(ally.lastStrikeTick??-1000)<=60||engine.tick-(lastHits.get(ally.id)??-1000)<=60)nearFight=true;
      });
      if(nearFight)row.idleNearFightSeconds+=dt;
    }
  }
  return {winner:engine.finished?engine.getSummary().winner:null,ticks:engine.tick,totals:totalsBySide};
}
const grid=()=>Array.from({length:GRID_ROWS},()=>Array(GRID_COLS).fill(TERRAIN.PLAIN));
const placement=(id,faction,type,col,row)=>({id,faction,type,col,row});
function fixture(campaign,seed){
  const stage={id:'ai_probe',nameKey:'stage.procedural.name',grid:grid(),gates:[],flagPos:{col:22,row:7},playerGold:2000,playerProvisions:1000,enemyBudget:1000};
  if(campaign)stage.campaign={order:8,mechanics:[],aiProfile:{maxChaseGateGuard:1.8,sallyDelaySec:60},objective:{type:'TAKE_TENT'}};
  const H=FACTIONS.HAN,C=FACTIONS.CHU,T=UNIT_TYPES;
  const han=[placement('h1',H,T.HEAVY_SHIELD,9,3),placement('h2',H,T.SPEARMEN,7,6),placement('h3',H,T.ARCHER,7,2),placement('h4',H,T.CAVALRY,6,7),placement('h5',H,T.SHOCK_SWORDS,8,4),placement('h6',H,T.ARCHER,5,5)];
  const chu=[placement('c1',C,T.SHOCK_SWORDS,11,3),placement('c2',C,T.CAVALRY,10,4),placement('c3',C,T.ARCHER,12,3),placement('c4',C,T.SPEARMEN,12,7),placement('c5',C,T.HEAVY_SHIELD,13,7),placement('c6',C,T.INFANTRY,13,8)];
  const engine=campaign?new CampaignEngine({stage,seed,hanDeployments:han,chuDeployments:chu,doctrine:{id:'IRON_WALL'}}):new BattleEngine({stage,seed,hanDeployments:han,chuDeployments:chu,doctrine:{id:'IRON_WALL'}});
  if(campaign)for(const u of engine.units)if(u.faction===C){u.aiRole='GATE_GUARD';u.homeX=u.x;u.homeY=u.y;u.maxChase=1.8;}
  return engine;
}
function add(a,b){for(const side of ['HAN','CHU'])for(const k of Object.keys(a[side]))a[side][k]+=b[side][k];}
function metrics(t){
  return Object.fromEntries(Object.entries(t).map(([side,r])=>[side,{
    idleNearFightSeconds:+r.idleNearFightSeconds.toFixed(2),
    idleSharePct:+(100*r.idleNearFightSeconds/Math.max(1,r.squadSeconds)).toFixed(2),
    counterAttackPct:+(100*r.counters/Math.max(1,r.attacks)).toFixed(2),
    switchesPerSquadMinute:+(60*r.switches/Math.max(1,r.squadSeconds)).toFixed(2),
    ignoredDamagePct:+(100*r.ignoredDamage/Math.max(1,r.damage)).toFixed(2),
    squadSeconds:+r.squadSeconds.toFixed(2),attacks:r.attacks
  }]));
}
const samples=Math.max(1,Number(arg('samples',1)));
const only=arg('stages','').split(',').filter(Boolean);
const fixturesOnly=arg('fixtures-only','false')==='true';
const output=arg('output','ai-probe.json');
const comparison=arg('compare','');
const label=arg('label','measurement');
const stages=CAMPAIGN_STAGES.filter(s=>!only.length||only.includes(s.id));
const report={label,samples,samplingTicks:period,policy:'StarterArmy, automatic deployment, no player orders or stratagem calls',fixtures:{},stages:[],totals:totals(),metrics:null};
function save(){report.metrics=metrics(report.totals);writeFileSync(output,JSON.stringify(report,null,2)+'\n');}
for(const mode of ['open','campaign-wing']){
  const sum=totals();
  for(let i=0;i<3;i++)add(sum,monitor(fixture(mode==='campaign-wing','PROBE-FIXTURE-'+i),900).totals);
  report.fixtures[mode]=metrics(sum);
  console.log(mode,JSON.stringify(report.fixtures[mode]));
}
save();
if(!fixturesOnly){
  for(const s of stages){
    const row={stageId:s.id,order:s.campaign.order,wins:0,samples:0,unfinished:0,totals:totals(),results:[]};
    for(let i=0;i<samples;i++){
      const seed='AI-PROBE-'+i;
      const {stage,doctrine,chuPlan}=buildScenario(s.id,seed);
      const engine=createEngine({stage,doctrine,seed,hanDeployments:new StarterArmy(stage).hanDeployments,chuDeployments:chuPlan.placements,listeners:{}});
      const result=monitor(engine);
      if(result.winner===FACTIONS.HAN)row.wins++;
      if(result.winner===null)row.unfinished++;
      row.samples++;row.results.push({seed,winner:result.winner,ticks:result.ticks});
      add(row.totals,result.totals);add(report.totals,result.totals);
    }
    row.winRate=row.wins/row.samples;row.metrics=metrics(row.totals);
    report.stages.push(row);save();
    console.log(row.order,row.stageId,row.wins+'/'+row.samples,JSON.stringify(row.metrics));
  }
}
if(comparison){
  const before=JSON.parse(readFileSync(comparison,'utf8'));
  for (const mode of Object.keys(report.fixtures)) {
    console.log('Before and after, fixture', mode);
    console.table(['HAN','CHU'].map(side => ({side, ...Object.fromEntries(
      Object.entries(report.fixtures[mode][side]).flatMap(([k,v]) => [[k+'Before',before.fixtures[mode][side][k]],[k+'After',v]])
    )})));
  }
  const paired = report.stages.length > 0 && report.stages.length === before.stages.length &&
    report.stages.every((s,i) => s.stageId === before.stages[i].stageId && s.samples === before.stages[i].samples);
  if (paired) console.log('Before and after, aggregate campaign');
  if (paired)
  console.table(['HAN','CHU'].map(side=>({side,...Object.fromEntries(Object.entries(report.metrics[side]).flatMap(([k,v])=>[[k+'Before',before.metrics[side][k]],[k+'After',v]]))})));
  console.table(report.stages.map(s=>({stage:s.order,id:s.stageId,before:before.stages.find(x=>x.stageId===s.stageId)?.winRate,after:s.winRate})));
}
save();
