import { cueCatalog, cueById } from './cueCatalog.js';
import { recipes } from './cueRecipes.js';
import { gesture, sustained, noiseBuffer, seededRandom } from './instruments.js';
import { musicScheduler } from './music.js';

const clamp=(n,min=0,max=1)=>Math.min(max,Math.max(min,n));
const VOICE_LIMIT=28;
const NODE_LIMIT=560;
const BUS_LEVELS={sfx:.43,ui:.38,ambience:.28,music:.30};
const PHASE_MUSIC={APPROACH:'music.approach',WALL_CLASH:'music.wall',KEEP_STORM:'music.keep'};
const own=(obj,k)=>Object.prototype.hasOwnProperty.call(obj,k);

export class SoundEngine {
  constructor({contextFactory=null, bindGestures=true}={}) {
    this.ctx=null; this.master=null; this.buses={};
    this.contextFactory=contextFactory;
    this.enabled=true; this.volume=.8; this.musicVolume=.65;
    this.voices=new Set(); this.loops=new Map(); this.last=new Map();
    this.duckUntil=new Map(); this.serial=0; this.nodes=0;
    this.scene='menu'; this.musicId=null; this.battleElapsed=0;
    this.position={x:0,y:0,width:32,height:22};
    this.random=seededRandom(Date.now()+' audio'); this.motionTimer=0;
    this.battleActive=false; this.intensity=0; this.fire=false; this.rain=false;
    this.arrowCount=0; this.arrowNext=0; this.seed='sand';
    this.gestureUnlocked=false; this.scheduler=null;
    if(bindGestures && typeof document!=='undefined') {
      const unlock=(e)=>{if(e.isTrusted!==false) this.unlock();};
      document.addEventListener('pointerdown',unlock,true);
      document.addEventListener('touchend',unlock,true);
      document.addEventListener('keydown',unlock,true);
      document.addEventListener('visibilitychange',()=>this._visibility());
    }
  }
  listCues(){return cueCatalog;}
  describe(id){return own(cueById,id)?cueById[id]:undefined;}
  unlock(){
    this.gestureUnlocked=true;
    const alreadyCreated=Boolean(this.ctx);
    if(!this.enabled) return null;
    const ctx=this._ensureContext();
    if(ctx) {
      if(ctx.state==='suspended') Promise.resolve(ctx.resume()).catch(()=>{});
      if(!alreadyCreated)this._syncScene();
    }
    return ctx;
  }
  _ensureContext(){
    if(!this.enabled || !this.gestureUnlocked) return null;
    if(this.ctx) return this.ctx;
    const Ctor=typeof window!=='undefined'?(window.AudioContext||window.webkitAudioContext):globalThis.AudioContext;
    if(!this.contextFactory && !Ctor) return null;
    try {
      const ctx=this.contextFactory?this.contextFactory():new Ctor();
      this.ctx=ctx; this.noise=noiseBuffer(ctx);
      const compressor=ctx.createDynamicsCompressor();
      compressor.threshold.value=-14; compressor.knee.value=16; compressor.ratio.value=5;
      compressor.attack.value=.004; compressor.release.value=.22;
      this.master=ctx.createGain();this.master.gain.value=this.enabled?this.volume:0;
      this.master.connect(compressor); compressor.connect(ctx.destination);
      for(const [id,level] of Object.entries(BUS_LEVELS)){
        const input=ctx.createGain(); const duck=ctx.createGain();
        input.gain.value=level*(id==='music'?this.musicVolume:1);
        duck.gain.value=1; input.connect(duck); duck.connect(this.master);
        this.buses[id]={input,duck};
      }
      this.scheduler=setInterval(()=>this._schedule(),80);
      this.scheduler.unref?.();
      return ctx;
    } catch {this.ctx=null; return null;}
  }
  _visibility(){
    if(!this.ctx) return;
    if(document.hidden) Promise.resolve(this.ctx.suspend()).catch(()=>{});
    else if(this.gestureUnlocked && this.enabled) Promise.resolve(this.ctx.resume()).catch(()=>{});
  }
  _schedule(){
    if(!this.ctx || this.ctx.state==='suspended')return;
    const now=this.ctx.currentTime;
    this._reap(now);
    for(const voice of this.voices) if(!voice.stopping && voice.schedule) voice.schedule(now);
    for(const [bus,end] of this.duckUntil) {
      if(now>=end) {
        const gain=this.buses[bus].duck.gain;
        gain.setTargetAtTime(1,now,.13); this.duckUntil.delete(bus);
      }
    }
  }
  _reap(now){
    for(const voice of this.voices) if(voice.end<=now) this._dispose(voice);
  }
  _dispose(voice) {
    if(!this.voices.has(voice))return;
    this.voices.delete(voice);
    if(this.loops.get(voice.cue.id)===voice)this.loops.delete(voice.cue.id);
    for(const src of voice.sources) {try{src.stop();}catch{}}
    for(const node of voice.nodes) {try{node.disconnect();}catch{}}
    this.nodes=Math.max(0,this.nodes-voice.nodes.size);
    voice.nodes.clear();voice.sources.clear();
  }
  _makeVoice(cue,options,now){
    const ctx=this.ctx, output=ctx.createGain();
    const intensity=clamp(Number.isFinite(options.intensity)?options.intensity:.65,cue.intensity?.min??0,cue.intensity?.max??1);
    let distance=clamp(options.distance??0), pan=clamp(options.pan??0,-1,1);
    if(cue.spatial && Number.isFinite(options.x)){
      pan=clamp((options.x-this.position.x)/(this.position.width/2),-1,1);
      distance=Math.max(distance,clamp(Math.hypot((options.x-this.position.x)/this.position.width,
        ((options.y??this.position.y)-this.position.y)/this.position.height)*1.5));
    }
    if(!cue.spatial){distance=0;pan=0;}
    const level=(.36+.64*intensity)*(1-distance*.72);
    const low=ctx.createBiquadFilter();low.type='lowpass';low.frequency.value=18000-distance*14500;
    output.connect(low);
    const panner=ctx.createStereoPanner?.();
    if(panner){panner.pan.value=pan;low.connect(panner);panner.connect(this.buses[cue.bus].input);}
    else low.connect(this.buses[cue.bus].input);
    output.gain.value=cue.loop?0.0001:level;
    const voice={ctx,cue,output,noise:this.noise,level,stopping:false,
      start:now,end:cue.loop?Infinity:now+cue.durationMs/1000+.22,
      random:seededRandom((options.seed??this.seed)+':'+cue.id+':'+(this.serial++%cue.variations)),
      nodes:new Set(),sources:new Set()};
    voice.track=(node)=>{
      if(!voice.nodes.has(node)){voice.nodes.add(node);this.nodes++;}
    };
    voice.source=(src,start,stop,extra=[],offset)=>{
      voice.track(src);voice.sources.add(src);
      src.onended=()=>{
        voice.sources.delete(src);
        for(const node of [src,...extra]) if(voice.nodes.delete(node)){
          this.nodes--;try{node.disconnect();}catch{}
        }
      };
      if(offset===undefined)src.start(start);else src.start(start,offset);
      if(stop!==null)src.stop(stop);
    };
    for(const node of [output,low,panner])if(node) voice.track(node);
    this.voices.add(voice);
    if(cue.loop){
      this.loops.set(cue.id,voice);
      output.gain.linearRampToValueAtTime(level,now+cue.fadeInMs/1000);
    }
    return voice;
  }
  _merge(voice,now,intensity){
    if(!voice || voice.stopping)return;
    voice.level=clamp(voice.level+intensity*.045,0,1);
    voice.output.gain.setTargetAtTime(voice.level,now,.035);
  }
  play(id,options={}){
    const cue=this.describe(id);
    if(!cue || !this.enabled || (cue.bus==='music' && this.musicVolume===0))return null;
    const ctx=this._ensureContext();
    if(!ctx || (typeof document!=='undefined'&&document.hidden))return null;
    const now=ctx.currentTime;
    this._reap(now);
    if(cue.loop && this.loops.has(id)){
      const voice=this.loops.get(id);
      if(Number.isFinite(options.intensity)){
        voice.level=.36+.64*clamp(options.intensity);
        voice.output.gain.setTargetAtTime(voice.level,now,.22);
      }
      return voice;
    }
    const existing=[...this.voices].filter(v=>v.cue.id===id&&!v.stopping);
    if(now-(this.last.get(id)??-Infinity)<cue.cooldownMs/1000){
      this._merge(existing.at(-1),now,options.intensity??.5);return null;
    }
    if(existing.length>=cue.maxVoices){
      if(cue.priority<10){this._merge(existing[0],now,.5);return null;}
      this._dispose(existing[0]);
    }
    while(this.voices.size>=VOICE_LIMIT || this.nodes>=NODE_LIMIT){
      const victim=[...this.voices].sort((a,b)=>a.cue.priority-b.cue.priority||a.start-b.start)[0];
      if(!victim || (victim.cue.priority>=cue.priority && cue.priority<10)) return null;
      this._dispose(victim);
    }
    const voice=this._makeVoice(cue,options,now);
    this.last.set(id,now);
    if(cue.category==='music') {
      voice.schedule=musicScheduler(voice,cue,now,options.seed??this.seed);
      voice.schedule(now);
    } else for(const [name,delay,pitch,weight] of recipes[id]||[]){
      if(cue.loop)sustained(voice,name,now+delay,pitch,weight);
      else gesture(voice,name,now+delay,pitch*(options.pitch??1),weight);
    }
    for(const d of cue.ducks){
      const param=this.buses[d.bus].duck.gain;
      param.cancelScheduledValues(now);
      param.setTargetAtTime(Math.min(param.value,10**(d.amountDb/20)),now,.025);
      this.duckUntil.set(d.bus,Math.max(this.duckUntil.get(d.bus)||0,now+d.holdMs/1000));
    }
    return voice;
  }
  stop(id){
    const now=this.ctx?.currentTime??0;
    for(const voice of this.voices) if(voice.cue.id===id&&!voice.stopping){
      const fade=(voice.cue.fadeOutMs??110)/1000;
      voice.stopping=true;voice.schedule=null;
      voice.output.gain.cancelScheduledValues(now);
      voice.output.gain.setTargetAtTime(.0001,now,Math.max(.015,fade/5));
      voice.end=now+fade;
      if(this.loops.get(id)===voice)this.loops.delete(id);
    }
  }
  stopAll(){for(const voice of [...this.voices])this._dispose(voice);this.musicId=null;}
  toggle(){this.enabled=!this.enabled;if(this.master)this.master.gain.value=this.enabled?this.volume:0;
    if(this.enabled)this._syncScene();else this.stopAll();return this.enabled;}
  setVolume(volume){
    this.volume=clamp(Number(volume)||0);this.enabled=this.volume>0;
    if(this.master)this.master.gain.value=this.volume;
    if(!this.enabled)this.stopAll();else this._syncScene();
  }
  setMusicVolume(volume){
    this.musicVolume=clamp(Number(volume)||0);
    if(this.buses.music)this.buses.music.input.gain.value=BUS_LEVELS.music*this.musicVolume;
    if(!this.musicVolume){if(this.musicId)this.stop(this.musicId);this.musicId=null;}else this._syncScene();
  }
  isEnabled(){return this.enabled;}
  setView(x,y,width,height){this.position={x,y,width:Math.max(1,width),height:Math.max(1,height)};}
  setSeed(seed){this.seed=String(seed);}
  setScene(scene){
    this.scene=scene;
    if(scene==='result')this.battleActive=false;
    this._syncScene();
  }
  _music(id){
    if(!this.ctx||!this.enabled||!this.musicVolume)return;
    if(id===this.musicId && this.loops.has(id))return;
    if(this.musicId)this.stop(this.musicId);
    this.musicId=id;
    if(id)this.play(id,{intensity:.45,seed:this.seed});
  }
  _syncScene(){
    if(!this.ctx || !this.enabled)return;
    if(this.scene==='war'&&this.battleActive){
      this._music(this.musicId?.startsWith('music.') && ['music.approach','music.wall','music.keep','music.calm','music.tension'].includes(this.musicId) ? this.musicId : PHASE_MUSIC[this.phase]||'music.approach');
      for(const id of ['ambience.wind','ambience.camp','ambience.flags'])this.play(id,{intensity:.15});
      if(this.fire)this.play('ambience.fire',{intensity:.32});
      if(this.rain)this.play('ambience.rain',{intensity:.37});
    }else{
      for(const id of ['ambience.wind','ambience.camp','ambience.flags','ambience.fire','ambience.rain'])this.stop(id);
      this._music(this.scene==='result'?null:this.scene==='campaign'?'music.campaign':'music.menu');
    }
  }
  startBattle(phase='APPROACH'){
    this.scene='war';this.battleActive=true;this.phase=phase;this.battleElapsed=0;this.motionTimer=0;
    this.fire=false;this.rain=false;this.arrowCount=0;this.arrowNext=0;
    this._music(PHASE_MUSIC[phase]||'music.approach');this._syncScene();this.play('order.ready');
  }
  leaveBattle(){this.battleActive=false;this.fire=false;this.rain=false;}
  endBattle(){this.battleActive=false;this.setScene('result');this.play('battle.end');}
  tickBattlePulse(dt,intensity=.5,phase='APPROACH',state={}){
    if(!this.ctx||!this.battleActive||!this.enabled)return;
    this.battleElapsed+=dt;this.motionTimer+=dt;this.intensity=clamp(intensity);
    this.phase=phase;
    for(const id of ['ambience.wind','ambience.flags','ambience.camp'])
      if(this.motionTimer>=2.2)this.play(id,{intensity:.1+intensity*.35});
    if(state.fire!==this.fire){this.fire=!!state.fire;if(this.fire)this.play('ambience.fire',{intensity:.32});else this.stop('ambience.fire');}
    if(state.rain!==this.rain){this.rain=!!state.rain;if(this.rain)this.play('ambience.rain',{intensity:.37});else{this.stop('ambience.rain');this.play('battle.weather.clear');}}
    if(this.motionTimer>=2.2){
      this.motionTimer=0;
      if(intensity>.3)this.play('battle.drum',{intensity:intensity*.64});
      if(state.mounted)this.play('battle.hooves',{intensity:Math.min(.8,state.mounted/24)});
      if(state.mounted&&this.random()<.13)this.play('battle.horse.neigh',{intensity:.35});
      if(state.engineers&&this.random()<.5)this.play('siege.engineer',{intensity:.43});
      if(state.towers&&this.random()<.65)this.play('siege.tower.roll',{intensity:Math.min(.7,.35+state.towers/10)});
      if(state.ranks&&this.random()<.65)this.play('battle.ranks.boots',{intensity:Math.min(.50,.15+state.ranks/140)});
      if(this.fire&&this.random()<.5)this.play('battle.arrow.fire',{intensity:.5});
      if(this.random()<.15)this.play('ambience.crow',{intensity:.26});
      if(intensity<.16)this._music('music.calm');
      else if(intensity>.55&&phase==='APPROACH')this._music('music.tension');
      else this._music(PHASE_MUSIC[phase]||'music.approach');
    }
  }
  playArrow(options={}){
    const now=this.ctx?.currentTime??0;
    if(now>this.arrowNext){this.arrowCount=0;this.arrowNext=now+.18;}
    this.arrowCount++;
    return this.play(this.arrowCount>=4?'battle.arrow.volley':'battle.arrow.flight',options);
  }
  playWarDrum(accent=1){return this.play('battle.drum',{intensity:clamp(accent*.75)});}
  playGong(){return this.play('battle.gong');}
  playTokenPlace(){return this.play('order.deploy.place');}
  playBowTwang(){return this.playArrow();}
  playClash(){return this.play('battle.melee.sword');}
  playGateBreach(options){return this.play('siege.gate.breach',options);}
  playChuSongs(options){return this.play('stratagem.chu_songs',options);}
  playHorn(){return this.play('battle.horn');}
  playArtilleryLaunch(options){return this.play('siege.trebuchet.launch',options);}
  playArtilleryImpact(options){return this.play('siege.artillery.impact',options);}
  playPhaseTransition(phase){this.phase=phase;this._music(PHASE_MUSIC[phase]);return this.play({
    APPROACH:'battle.phase.approach',WALL_CLASH:'battle.phase.wall',KEEP_STORM:'battle.phase.keep'
  }[phase]);}
  playStratagem(id,options){return this.play('stratagem.'+String(id).toLowerCase(),options);}
}

export const soundEngine=new SoundEngine();
