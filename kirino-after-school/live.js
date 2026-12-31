import { mount, flushSync, unmount } from 'svelte';
import { writable } from 'svelte/store';
import Live from './Live.svelte';
import base from './serial-preview/style.css?raw';
import comic from './serial-preview/comic.css?raw';
import night from './serial-preview/night.css?raw';
import radio from './radio-preview/radio.css?inline';
import extra from './live-inner.css?inline';
import roofs from './serial-preview/roofs.svg?url';
import cat from './serial-preview/cat.svg?url';

function surface(host, css) {
  const shadow=host.attachShadow({mode:'open'});
  const style=document.createElement('style');
  style.textContent=base.replace(/@import[^;]+;/g,'').replaceAll(':root',':host')+css+extra;
  const target=document.createElement('div');
  shadow.append(style,target);
  return target;
}

export function createComic(live) {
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
  Object.assign(live,{openSky,closeSky});
  document.getElementById('nightSky').onclick=()=>openSky();
  modal.oncancel=closeSky;
  function publish() {
    flushSync(()=>{
      state.set(snapshot);
      if(skyView) skyState.set({...snapshot,sky:true});
    });
  }
  return {
    find,
    saved(saved) {
      if(snapshot) { snapshot={...snapshot,saved}; publish(); }
    },
    clear() {
      closeSky();
      if(view) unmount(view);
      view=snapshot=null;
    },
    render({events,activity,reads,room,account,saved,follow}) {
      const edge=box.getBoundingClientRect().top;
      const first=!follow && [...target.querySelectorAll('[data-event]')].find(n=>n.getBoundingClientRect().bottom>edge);
      const top=first && first.getBoundingClientRect().top;
      const rows=events.map(m=>{
        const seen=reads.filter(r=>r.event===m.id && r.user!==account && r.user!==m.sender && live.member(r.user))
          .map(r=>({...live.member(r.user),ts:r.ts}));
        return {...m,original:m,body:m.body||'',seen,name:live.nick(m),
          portrait:m.avatar?live.media(m.avatar):cat,photo:m.media&&!m.sticker};
      });
      for(const a of activity.toReversed()) {
        if(Object.hasOwn(live.activityLabels,a.kind))
          rows.splice(a.index,0,{...a,body:live.nick(a)+' '+live.activityLabels[a.kind]});
      }
      snapshot={rows,account,saved,storage:'tea.sky.v1.'+room+'.'+(account||'guest')};
      if(!view) {
        box.replaceChildren(host);
        state.set(snapshot);
        view=mount(Live,{target,props:{live,state}});
      }
      publish();
      if(follow) box.scrollTop=box.scrollHeight;
      else if(first && find(first.id)) box.scrollTop+=find(first.id).getBoundingClientRect().top-top;
    }
  };
}
