// Modal bodies, resonant reeds and filtered noise share a small pool of sources.
const floor = 0.0001;
const clamp = (v, low, high) => Math.max(low, Math.min(high, v));

export function seededRandom(seed) {
  let hash = 2166136261;
  for (const char of String(seed)) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return () => {
    hash += 0x6D2B79F5;
    let n = hash;
    n = Math.imul(n ^ n >>> 15, n | 1);
    n ^= n + Math.imul(n ^ n >>> 7, n | 61);
    return ((n ^ n >>> 14) >>> 0) / 4294967296;
  };
}

export function noiseBuffer(ctx, random = seededRandom('shared wind')) {
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 3), ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) {
    const edge = Math.min(1, i / 256, (samples.length - 1 - i) / 256);
    samples[i] = (random() * 2 - 1) * edge;
  }
  return buffer;
}

function envelope(param, t, attack, decay, level, hold = 0) {
  param.setValueAtTime(floor, t);
  param.linearRampToValueAtTime(Math.max(floor, level), t + attack);
  if (hold > 0) param.setValueAtTime(Math.max(floor, level), t + attack + hold);
  param.exponentialRampToValueAtTime(floor, t + attack + hold + decay);
}
function filter(v, type, freq, q, t, target) {
  const node = v.ctx.createBiquadFilter();
  node.type = type;
  node.frequency.setValueAtTime(Math.max(30, freq), t);
  if (target) node.frequency.exponentialRampToValueAtTime(Math.max(30, target.freq), t + target.time);
  node.Q.value = q;
  v.track(node);
  return node;
}
function gain(v, t, a, d, amp, hold = 0) {
  const node = v.ctx.createGain();
  envelope(node.gain, t, a, d, amp, hold);
  v.track(node);
  node.connect(v.output);
  return node;
}
function partial(v, t, f, amp, decay, { attack = .003, type = 'sine', end = f, hold = 0, cutoff = 0 } = {}) {
  const osc = v.ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(f, 25), t);
  if (end !== f) osc.frequency.exponentialRampToValueAtTime(Math.max(end, 25), t + attack + hold + decay * .72);
  const g = gain(v, t, attack, decay, amp, hold);
  const route = cutoff ? filter(v, 'lowpass', cutoff, .6, t) : g;
  if (route !== g) route.connect(g);
  osc.connect(route);
  v.source(osc, t, t + attack + hold + decay + .025, route === g ? [g] : [route, g]);
}
function burst(v, t, f, amp, decay, { attack = .004, type = 'bandpass', q = .8, end = f, hold = 0 } = {}) {
  const src = v.ctx.createBufferSource();
  src.buffer = v.noise;
  src.loop = true;
  const route = filter(v, type, f, q, t, { freq: end, time: attack + hold + decay });
  const g = gain(v, t, attack, decay, amp, hold);
  src.connect(route);
  route.connect(g);
  v.source(src, t, t + attack + hold + decay + .03, [route, g], v.random() * 2);
}
function modal(v, t, base, amp, duration, ratios, brightness, bend = .98, attack = .004) {
  ratios.forEach((ratio, i) => {
    const f = base * ratio * (.992 + v.random() * .016);
    partial(v, t + i * .0014, f, amp * brightness ** i / (1 + i * .35), duration / (1 + i * .53),
      { attack, end: f * bend });
  });
}
function reed(v, t, f, a, duration, warm = false, bent = 1) {
  partial(v, t, f * .97, a * .44, duration, { attack:.065, type:'triangle', end:f * bent, hold:.045, cutoff:warm ? 850 : 2000 });
  partial(v, t+.01, f*2.015, a*.15, duration*.75, { attack:.085, end:f*2*bent });
  partial(v, t+.02, f*3.01, a*.05, duration*.6, { attack:.07, end:f*3*bent });
  burst(v, t, warm ? 650 : 1450, a*.48, duration*.83, {attack:.045, q:1.3, end:warm ? 410 : 850});
}
function tap(v, t, f, a, duration, ratios) {
  burst(v, t, f*3.6, a*.6, .028, { q:.7, end:f*1.7 });
  modal(v,t,f,a*.45,duration,ratios,.58,.96);
}

export function gesture(v, name, at, pitch, weight = 1) {
  const r = v.random;
  const t = at + r()*.008;
  const f = pitch * (.94 + r()*.12);
  const a = weight * (.88+r()*.20);
  switch(name) {
    case 'drum':
      burst(v,t,1200,a*.24,.085,{end:430});
      partial(v,t,f*1.65,a*.56,.36,{end:f*.58});
      modal(v,t+.008,f*.95,a*.25,.48,[1,1.62,2.32],.55,.84); break;
    case 'gong':
      burst(v,t,2800,a*.12,.10,{end:1100});
      modal(v,t,f,a*.38,1.95,[1,1.49,2.13,2.74,4.12,5.38],.64,.985,.012); break;
    case 'horn': reed(v,t,f,a*.65,.72,true,1.025); break;
    case 'bamboo': tap(v,t,f,a*.73,.13,[1,2.17,3.08]); break;
    case 'wood': tap(v,t,f,a*.79,.19,[1,1.62,2.73]); break;
    case 'bowl': tap(v,t,f,a*.64,.49,[1,1.51,2.41,3.87]); break;
    case 'bow':
      burst(v,t,1900,a*.32,.07,{end:780});
      modal(v,t,f,a*.35,.14,[1,2.03,3.01,4.12],.52,.63);
      break;
    case 'pluck':
    case 'guqin':
    case 'pipa':
      burst(v,t,name==='pipa'?2800:1450,a*.13,.052,{end:700});
      modal(v,t,f,a*.48,name==='pipa'?.34:.74,[1,2.005,3.02,4.08,5.12],name==='pipa'?.7:.48,.985); break;
    case 'swoosh': burst(v,t,f,a*.48,.19,{attack:.035,end:f*.42,q:.9}); break;
    case 'metal':
      burst(v,t,4400,a*.39,.055,{end:1700});
      modal(v,t,f,a*.31,.27,[1,1.67,2.39,3.11,4.85],.72,.96); break;
    case 'thud':
      partial(v,t,f*1.4,a*.50,.28,{end:f*.55});
      burst(v,t,380,a*.52,.18,{type:'lowpass',end:100}); break;
    case 'cloth': burst(v,t,f,a*.48,.20,{attack:.035,end:f*.52}); break;
    case 'hoof':
    case 'boot':
      partial(v,t,f,a*.32,.16,{end:f*.54});
      burst(v,t,name==='hoof'?1000:620,a*.54,.09,{end:220});
      if(name==='hoof') modal(v,t+.015,f*2.7,a*.18,.12,[1,1.9],.5,.9);
      break;
    case 'neigh':
      reed(v,t,f,a*.52,.35,false,1.65);
      reed(v,t+.17,f*1.4,a*.42,.48,false,.52); break;
    case 'grunt':
      reed(v,t,f,a*.35,.29,true,.67);
      burst(v,t+.02,760,a*.45,.21,{attack:.035,q:2.2,end:390}); break;
    case 'creak':
      partial(v,t,f*.88,a*.22,.48,{type:'triangle',attack:.025,end:f*1.5,cutoff:680});
      burst(v,t,440,a*.43,.40,{attack:.065,q:1.4,end:170}); break;
    case 'rubble':
      for(let i=0;i<5;i++) {
        burst(v,t+i*.052,f*(.55+r()),a*(.25-i*.035),.14+i*.02,{end:f*.38});
        partial(v,t+i*.045,50+r()*65,a*.08,.12,{end:42});
      } break;
    case 'water':
      burst(v,t,f,a*.57,.66,{attack:.08,end:f*.68,q:.4});
      burst(v,t+.08,f*2.2,a*.28,.83,{attack:.12,end:f*.45,q:.75}); break;
    case 'fire':
      burst(v,t,f,a*.30,.63,{attack:.035,end:f*.58});
      for(let i=0;i<6;i++) burst(v,t+r()*.46,950+r()*3300,a*.13,.033,{end:500});
      break;
    case 'flute':
    case 'xiao': reed(v,t,f,a*.48,.51,false,.995); break;
    case 'xun': reed(v,t,f,a*.49,.64,true,.975); break;
    case 'erhu':
      partial(v,t,f*.99,a*.25,.65,{type:'triangle',attack:.09,end:f*1.015,cutoff:1500});
      partial(v,t+.04,f*2.012,a*.12,.57,{type:'sine',attack:.08,end:f*1.98});
      burst(v,t,1100,a*.14,.60,{attack:.07,q:1.2,end:600}); break;
    case 'crow': reed(v,t,f,a*.33,.20,false,.57); break;
    default: break;
  }
}

export function sustained(v, name, at, pitch, weight) {
  const params = {
    wind: [260,.45,.11,.21], firebed:[1050,.8,.32,.42],
    rainbed:[2300,.5,.16,.29], murmur:[210,1.4,.23,.20], flagbed:[620,.9,.32,.39]
  }[name] || [pitch,.8,.2,.3];
  const [center,q,speed,depth] = params;
  for (let i=0;i<2;i++) {
    const src=v.ctx.createBufferSource(); src.buffer=v.noise; src.loop=true;
    const bp=filter(v,'bandpass',center*(i?2.3:.7),q,at);
    const g=v.ctx.createGain();g.gain.value=weight*(i?.04:.10);
    v.track(g);src.connect(bp);bp.connect(g);g.connect(v.output);
    v.source(src,at,null,[bp,g],v.random()*2);
    const lfo=v.ctx.createOscillator(); lfo.frequency.value=speed*(i?1.73:1);
    const lg=v.ctx.createGain();lg.gain.value=g.gain.value*depth;
    v.track(lg);lfo.connect(lg);lg.connect(g.gain);v.source(lfo,at,null,[lg]);
  }
}
