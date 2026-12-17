import { gesture, seededRandom } from './instruments.js';

const scales = {
  gong:[0,2,4,7,9], shang:[0,2,5,7,10], jue:[0,3,5,8,10],
  zhi:[0,2,5,7,9], yu:[0,3,5,7,10]
};
const notes = {C:0,D:2,E:4,F:5,G:7,A:9,B:11};
function frequency(root, offset) {
  const midi = (Number(root.slice(1))+1)*12 + notes[root[0]] + offset;
  return 440*2**((midi-69)/12);
}

// The phrase scheduler only prepares notes near the playhead. Each cycle derives a different seed.
export function musicScheduler(voice, cue, start, seed) {
  let position=0, next=start+.04, cycle=-1, random;
  const step=30/cue.bpm;
  const length=cue.bars*8;
  const scale=scales[cue.mode];
  let degree=0;
  return (now) => {
    if(next < now-.12) next=now+.03;
    for(let count=0;next<now+.15 && count<4;count++) {
      const i=position%length;
      if(i===0 || cycle<0) {cycle++;random=seededRandom(seed+':'+cue.id+':'+cycle);degree=0;}
      const isBattle=cue.id!=='music.menu' && cue.id!=='music.campaign' && cue.id!=='music.calm';
      const beat=i%8, layer=cue.layers;
      if(layer.includes('drum') && (beat===0 || (isBattle && (beat===4 || (cue.bpm>100 && beat===6))))) {
        gesture(voice,'drum',next,beat===0?68:81,beat===0?.42:.25);
      }
      if(layer.includes('bamboo') && (beat===2 || beat===6)) gesture(voice,'bamboo',next,350+random()*110,.25);
      if(layer.includes('bowl') && beat===0) gesture(voice,'bowl',next,330,.20);
      if(layer.includes('gong') && i%16===0) gesture(voice,'gong',next,114,.18);
      if(random()<(cue.id==='music.menu'?.37:.60) && (beat%2===0 || cue.bpm>100)) {
        const direction=cue.mood==='chu'?-1:1;
        degree=(degree+5+(random()<.5?direction:Math.floor(random()*3)-1))%5;
        if(i>=length-2) degree=0;
        const f=frequency(cue.root,scale[degree]+(random()<.16?12:0));
        const instrument=layer.includes('pipa')?'pipa':layer.includes('guqin')?'guqin':layer.includes('xun')?'xun':'erhu';
        if(random()<.13) gesture(voice,instrument,next,f*.94,.14);
        gesture(voice,instrument,next+.03,f,.28);
        if(instrument==='pipa' && cue.bpm>=100 && random()<.55) {
          gesture(voice,'pipa',next+.085,f,.16); gesture(voice,'pipa',next+.15,f,.14);
        }
      }
      if(beat===0 && layer.includes('erhu')) gesture(voice,'erhu',next,frequency(cue.root,scale[degree]),.20);
      if(beat===4 && (layer.includes('xiao') || layer.includes('xun')) && random()<.65)
        gesture(voice,layer.includes('xiao')?'xiao':'xun',next,frequency(cue.root,scale[degree]+12),.20);
      next+=step;
      position++;
    }
  };
}
