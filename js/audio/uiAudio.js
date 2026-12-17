import { soundEngine } from './soundEngine.js';

// Delegated cues include controls rendered after the initial page loads.
export function bindUiAudio(doc=document) {
  const interactive='button, [role="button"], summary, [role="tab"]';
  const target=(event)=>event.target?.closest?.(interactive);
  doc.addEventListener('pointerover',(e)=>{
    const el=target(e);
    if(!el||el.disabled||e.pointerType==='touch'||el.contains(e.relatedTarget))return;
    soundEngine.play(el.closest('.menu-item')?'ui.menu.hover':'ui.hover');
  },true);
  doc.addEventListener('pointerdown',(e)=>{
    if(e.target?.closest?.('.camp-node.locked'))soundEngine.play('ui.campaign.locked');
  },true);
  doc.addEventListener('click',(e)=>{
    const el=target(e);
    if(!el||el.disabled)return;
    if(el.closest('.menu-item'))soundEngine.play('ui.menu.select');
    else if(el.matches('.camp-node'))soundEngine.play('ui.campaign.battle');
    else if(el.matches('#btn-more'))soundEngine.play('ui.drawer.open');
    else if(el.matches('.more-close'))soundEngine.play('ui.drawer.close');
    else if(el.matches('[role="tab"],[data-lang],[data-quality],.seg-btn'))soundEngine.play('ui.tab');
    else if(el.hasAttribute('aria-pressed'))soundEngine.play(el.getAttribute('aria-pressed')==='true'?'ui.toggle.off':'ui.toggle.on');
    else soundEngine.play('ui.press');
  },true);
  doc.addEventListener('input',(e)=>{
    if(e.target?.matches?.('input[type="range"]'))soundEngine.play('ui.slider');
  },true);
  doc.addEventListener('change',(e)=>{
    if(e.target?.matches?.('input[type="checkbox"]'))soundEngine.play(e.target.checked?'ui.toggle.on':'ui.toggle.off');
    if(e.target?.matches?.('select')&&!e.target.closest('#command-prep,#command-battle'))soundEngine.play('ui.tab');
  },true);
  doc.addEventListener('toggle',(e)=>{
    if(e.target?.matches?.('details'))soundEngine.play(e.target.open?'ui.drawer.open':'ui.drawer.close');
  },true);
  if(typeof MutationObserver==='function'){
    const observer=new MutationObserver((records)=>{
      for(const {target} of records) soundEngine.play(target.open?'ui.dialog.open':'ui.dialog.close');
    });
    doc.querySelectorAll('dialog').forEach(el=>observer.observe(el,{attributes:true,attributeFilter:['open']}));
  }
}
