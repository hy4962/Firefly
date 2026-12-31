import { mount, flushSync, unmount } from 'svelte';
import { writable } from 'svelte/store';
import Live from './Live.svelte';
import { paperDeck } from './papers.js';
import { constellations } from './serial-preview/constellations.js';
import base from './serial-preview/style.css?raw';
import comic from './serial-preview/comic.css?raw';
import night from './serial-preview/night.css?raw';
import radio from './radio-preview/radio.css?inline';
import extra from './live-inner.css?inline';
import roofs from './serial-preview/roofs.svg?url';
import cat from './serial-preview/cat.svg?url';

function collect(source) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || document.querySelector('.tea-quiet')) return;
  const destination=matchMedia('(max-width:900px)').matches
    ? document.getElementById('livePhone')
    : document.querySelector('.launcher:not(.behind) button[aria-label="收藏夹"]') ||
      document.querySelector('.keitai.folded .cover-clock') || document.querySelector('.keitai .glass');
  if(!destination || !source.animate) return;
  const start=source.getBoundingClientRect(), end=destination.getBoundingClientRect();
  const x=start.left+start.width/2, y=start.top+start.height/2;
  const dx=end.left+end.width/2-x, dy=end.top+end.height/2-y;
  const token=document.createElementNS('http://www.w3.org/2000/svg','svg');
  token.classList.add('flying-star');
  token.setAttribute('aria-hidden','true');
  token.innerHTML='<use href="#star"/>';
  token.style.left=(x-17)+'px';
  token.style.top=(y-17)+'px';
  document.body.append(token);
  const flight=token.animate([
    {transform:'scale(.5)'},
    {transform:`translate(${dx*.48}px,${dy*.48-Math.min(y,100)}px) rotate(160deg) scale(1.3)`},
    {transform:`translate(${dx}px,${dy}px) rotate(360deg) scale(.3)`},
  ],{duration:580,easing:'ease-in-out'});
  flight.onfinish=()=>{
    token.remove();
    destination.animate([{scale:1},{scale:1.12},{scale:1}],{duration:270});
  };
  flight.oncancel=()=>token.remove();
}

function surface(host, css) {
  const shadow=host.attachShadow({mode:'open'});
  const style=document.createElement('style');
  style.textContent=base.replace(/@import[^;]+;/g,'').replaceAll(':root',':host')+css+extra;
  const target=document.createElement('div');
  shadow.append(style,target);
  return target;
}

export function createComic(live) {
  const assignPapers=paperDeck();
  const box=live.historyBox, modal=document.getElementById('liveNight');
  const sky=surface(document.createElement('div'),night.replace('/roofs.svg',roofs));
  modal.append(sky.getRootNode().host);
  const host=document.createElement('div');
  host.style.flex='none';
  const target=surface(host,comic+radio);
  host.shadowRoot.addEventListener('load',()=>{
    if(document.getElementById('latest').hidden) box.scrollTop=box.scrollHeight;
  },true);
  const find=id=>host.shadowRoot.getElementById(id);
  function anchor() {
    const top=box.getBoundingClientRect().top;
    const first=[...target.querySelectorAll('[data-event]')].find(n=>n.getBoundingClientRect().bottom>top);
    if(first) return {id:first.id,offset:first.getBoundingClientRect().top-top};
  }
  function restore(point) {
    const row=point && find(point.id);
    if(!row) return false;
    box.scrollTop+=row.getBoundingClientRect().top-box.getBoundingClientRect().top-point.offset;
    return true;
  }
  let view, skyView, snapshot, state=writable(), skyState=writable();
  function closeSky() {
    if(skyView) unmount(skyView);
    skyView=null;
    modal.close();
  }
  function openSky(selected) {
    if(!snapshot) return;
    skyState.set({...snapshot,sky:true,selected});
    modal.showModal();
    skyView=mount(Live,{target:sky,props:{live,state:skyState}});
  }
  function discussion(id) {
    const group=snapshot?.graph.nodes.get(id)?.group;
    // 星图按时间排列，回读要保留房间的事件顺序（跨服时钟可能不同）。
    return group ? snapshot.rows.filter(m=>snapshot.graph.nodes.get(m.id)?.group===group) : [];
  }
  Object.assign(live,{openSky,closeSky,collect,discuss:id=>live.showDiscussion(id,discussion(id))});
  document.getElementById('nightSky').onclick=()=>openSky();
  modal.oncancel=closeSky;
  function publish() {
    flushSync(()=>{
      state.set(snapshot);
      if(skyView) skyState.set({...snapshot,sky:true});
    });
  }
  return {
    find,anchor,restore,discussion,openSky,
    saved(saved) {
      if(snapshot) { snapshot={...snapshot,saved}; publish(); }
    },
    clear() {
      closeSky();
      if(view) unmount(view);
      view=snapshot=null;
    },
    render({events,activity,reads,room,account,saved,follow}) {
      const point=!follow && anchor();
      const papers=assignPapers(room,events);
      const rows=events.map(m=>{
        const seen=reads.filter(r=>r.event===m.id && r.user!==account && r.user!==m.sender && live.member(r.user))
          .map(r=>({...live.member(r.user),ts:r.ts}));
        return {...m,original:m,paper:papers.get(m.id),body:m.body||'',seen,name:live.nick(m),
          portrait:m.avatar?live.media(m.avatar):cat,photo:m.media&&!m.sticker};
      });
      for(const a of activity.toReversed()) {
        if(Object.hasOwn(live.activityLabels,a.kind))
          rows.splice(a.index,0,{...a,body:live.nick(a)+' '+live.activityLabels[a.kind]});
      }
      snapshot={rows,graph:constellations(rows),account,saved,storage:'tea.sky.v1.'+room+'.'+(account||'guest')};
      if(!view) {
        box.replaceChildren(host);
        state.set(snapshot);
        view=mount(Live,{target,props:{live,state}});
      }
      publish();
      if(follow) box.scrollTop=box.scrollHeight;
      else restore(point);
      live.refreshDiscussion();
    }
  };
}
