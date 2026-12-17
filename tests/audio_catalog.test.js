import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cueCatalog } from '../js/audio/cueCatalog.js';
import { recipes } from '../js/audio/cueRecipes.js';
import { SoundEngine } from '../js/audio/soundEngine.js';
import { STRATAGEMS } from '../js/core/constants.js';

const events=new Set();
for(const name of fs.readdirSync(new URL('../js/sim/',import.meta.url))) {
  if(!name.endsWith('.js'))continue;
  const source=fs.readFileSync(new URL('../js/sim/'+name,import.meta.url),'utf8');
  for(const match of source.matchAll(/emitEvent\(['"]([^'"]+)['"]/g))events.add(match[1]);
}
const uiActions=new Set([
  'ui.gong','ui.horn','order.select','order.select.group','order.move','order.attack','order.stance','order.formation',
  'order.deploy.place','order.deploy.remove','order.deploy.confirm','order.ready','order.pause','order.resume','order.speed','order.invalid',
  'ui.hover','ui.press','ui.menu.hover','ui.menu.select','ui.drawer.open','ui.drawer.close','ui.dialog.open','ui.dialog.close',
  'ui.tab','ui.toggle.on','ui.toggle.off','ui.slider','ui.notice','ui.transition','ui.campaign.chapter','ui.campaign.battle',
  'ui.campaign.locked','ui.campaign.unlock','ui.campaign.seal','ui.campaign.star','result.victory','result.defeat'
]);
const timerActions=new Set(['timer.pulse','timer.battle','timer.fire','timer.weather','timer.scene']);
const categories=['battle','siege','stratagem','order','ui','ambience','music','stinger'];
const buses=['sfx','ui','ambience','music'];
const styles=['shuimo','jianghu','caibang','war'];

class Parameter {
  constructor(){this.value=0;}
  setValueAtTime(v){assert.ok(Number.isFinite(v));this.value=v;}
  linearRampToValueAtTime(v){this.setValueAtTime(v);}
  exponentialRampToValueAtTime(v){assert.ok(v>0);this.setValueAtTime(v);}
  setTargetAtTime(v){this.setValueAtTime(v);}
  cancelScheduledValues(){}
}
class StubNode {
  constructor(){
    for(const name of ['gain','frequency','Q','threshold','knee','ratio','attack','release','pan'])this[name]=new Parameter();
  }
  connect(node){assert.ok(node);return node;}
  disconnect(){}
  start(t){assert.ok(Number.isFinite(t));}
  stop(t){if(t!==undefined)assert.ok(Number.isFinite(t));}
}
class StubAudioContext {
  constructor(){this.state='running';this.destination=new StubNode();this.currentTime=0;this.sampleRate=8000;}
  createGain(){return new StubNode();}
  createBiquadFilter(){return new StubNode();}
  createDynamicsCompressor(){return new StubNode();}
  createStereoPanner(){return new StubNode();}
  createBufferSource(){return new StubNode();}
  createOscillator(){return new StubNode();}
  createBuffer(c,n){const data=new Float32Array(n);return {getChannelData:()=>data};}
  suspend(){this.state='suspended';return Promise.resolve();}
  resume(){this.state='running';return Promise.resolve();}
}
function fixture(){
  const audio=new SoundEngine({contextFactory:()=>new StubAudioContext(),bindGestures:false});
  audio.setScene('result');audio.unlock();
  return audio;
}

test('catalog metadata, event mapping, and recipes are valid and frozen',()=>{
  const seen=new Set();
  assert.ok(Object.isFrozen(cueCatalog));
  for(const cue of cueCatalog){
    assert.ok(Object.isFrozen(cue));assert.match(cue.id,/^[a-z]+(?:\.[a-z_]+)+$/);
    assert.ok(!seen.has(cue.id),cue.id);seen.add(cue.id);
    assert.ok(cue.name.en && cue.name.vi);assert.ok(categories.includes(cue.category));
    assert.ok(buses.includes(cue.bus));assert.ok(cue.trigger.hook);
    assert.ok(['engine-event','ui','timer','manual'].includes(cue.trigger.kind));
    if(cue.trigger.kind==='engine-event')assert.ok(events.has(cue.trigger.event),cue.id);
    if(cue.trigger.kind==='ui')assert.ok(uiActions.has(cue.trigger.event),cue.id);
    if(cue.trigger.kind==='timer')assert.ok(timerActions.has(cue.trigger.event),cue.id);
    assert.ok(Number.isInteger(cue.priority)&&cue.priority>=1&&cue.priority<=10);
    assert.ok(Number.isInteger(cue.maxVoices)&&cue.maxVoices>=1);
    assert.ok(Number.isInteger(cue.cooldownMs)&&cue.cooldownMs>=0);
    assert.equal(typeof cue.loop,'boolean');assert.equal(typeof cue.spatial,'boolean');
    if(cue.loop){assert.ok(cue.fadeInMs>0&&cue.fadeOutMs>0);assert.equal(cue.durationMs,null);}
    else assert.ok(cue.durationMs>0);
    assert.ok(Number.isInteger(cue.variations)&&cue.variations>0);
    assert.ok(Array.isArray(cue.ducks));
    for(const d of cue.ducks){assert.ok(buses.includes(d.bus)&&d.amountDb<=0&&d.holdMs>0);}
    assert.ok(cue.intensity===null||(cue.intensity.min>=0&&cue.intensity.max<=1&&cue.intensity.min<=cue.intensity.max));
    assert.ok(cue.style.length&&cue.style.every(x=>styles.includes(x)));
    assert.ok(['chu','han','neutral'].includes(cue.mood));
    assert.ok(cue.sources.length&&cue.sources.every(x=>typeof x==='string'));assert.ok(cue.notes);
    if(cue.category==='music'){
      assert.ok(cue.bpm>0&&cue.bars>0&&cue.seeded&&cue.layers.length);
      assert.ok(['gong','shang','jue','zhi','yu'].includes(cue.mode));assert.match(cue.root,/^[A-G][0-8]$/);
    }else assert.ok(recipes[cue.id]?.length,cue.id);
    const fields=['id','name','category','bus','trigger','priority','maxVoices','cooldownMs','loop','durationMs','variations','spatial','ducks','intensity','style','mood','sources','notes'];
    if(cue.loop)fields.push('fadeInMs','fadeOutMs');
    if(cue.category==='music')fields.push('bpm','mode','root','bars','seeded','layers');
    assert.deepEqual(Object.keys(cue).sort(),fields.sort(),cue.id);
  }
  for(const id of Object.keys(STRATAGEMS))assert.ok(seen.has('stratagem.'+id.toLowerCase()));
  for(const event of events)assert.ok(cueCatalog.some(c=>c.trigger.kind==='engine-event'&&c.trigger.event===event),event);
});

test('no context before gesture, unknown IDs are inert, missing context is safe',()=>{
  let creates=0;
  const audio=new SoundEngine({contextFactory:()=>{creates++;return new StubAudioContext();},bindGestures:false});
  assert.equal(audio.play('order.select'),null);assert.equal(creates,0);
  assert.equal(audio.play('invalid.id'),null);assert.equal(audio.describe('toString'),undefined);
  assert.equal(new SoundEngine({bindGestures:false}).play('order.select'),null);
});

test('all catalog entries schedule sound, and stop releases all tracked nodes',()=>{
  const audio=fixture();
  for(const cue of cueCatalog){
    audio.stopAll();audio.ctx.currentTime+=5;
    const voice=audio.play(cue.id,{intensity:.75,pan:.4,distance:.3});
    assert.ok(voice,cue.id);
    if(cue.category==='music') {
      for(let i=0;i<12;i++){audio.ctx.currentTime+=.13;audio._schedule();}
    }else assert.ok(voice.sources.size>0,cue.id);
    audio.stopAll();assert.equal(audio.voices.size,0);assert.equal(audio.nodes,0);
  }
});

test('cooldown merges repeated arrows and voice budget preserves critical cues',()=>{
  const audio=fixture();
  for(let i=0;i<240;i++)audio.playArrow({x:i%24,y:4});
  assert.ok(audio.voices.size<=4);
  assert.ok([...audio.voices].some(v=>v.cue.id==='battle.arrow.volley'));
  for(const cue of cueCatalog.filter(c=>!c.loop&&c.priority<10))audio.play(cue.id);
  assert.ok(audio.voices.size<=28);
  const critical=audio.play('battle.commander.fall');
  assert.ok(critical);assert.ok(audio.voices.size<=28);
  assert.ok(audio.buses.music.duck.gain.value<1);
  audio.stopAll();
});

test('loop fade, music mute, spatial pan, independent volume',()=>{
  const audio=fixture();
  const wind=audio.play('ambience.wind');assert.ok(wind);
  assert.equal(audio.play('ambience.wind'),wind);
  audio.stop('ambience.wind');assert.ok(wind.stopping);
  audio.ctx.currentTime+=2;audio._schedule();assert.ok(!audio.voices.has(wind));
  audio.setMusicVolume(0);assert.equal(audio.play('music.menu'),null);
  audio.setView(10,7,20,14);
  const voice=audio.play('battle.arrow.flight',{x:18,y:7,intensity:1});
  assert.ok(voice.level<1);
  audio.setVolume(.4);assert.equal(audio.master.gain.value,.4);assert.equal(audio.musicVolume,0);
  audio.stopAll();
});
