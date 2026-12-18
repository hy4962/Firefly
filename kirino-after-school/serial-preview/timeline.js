import { day, visible } from './story.js';

const short=m=>visible(m) && !m.reply && !m.photo && !m.sticker && !m.song && !m.tone && m.body.length<58 && !m.body.includes('\n');
export function paginate(events,bookmark) {
  let date, count=0, head;
  const days=[], rows=[];
  for(const m of events) {
    const start=visible(m) && day(m.time)!==date;
    if(start) {
      date=day(m.time);
      days.push(m);
    }
    const joined=!start && m.id!==bookmark && head && short(m) && head.sender===m.sender &&
      Math.abs(m.time-head.time)<=90000 && count<3;
    if(!joined) { head=short(m)?m:null; count=0; }
    count++;
    rows.push({m,start,joined,bookmark:bookmark===m.id && visible(m)});
  }
  return {days,rows};
}

// Only the scrollport moves. Keep a snapshot from before the next browser reflow.
export function reader(node, onRead, more) {
  let active=false, frame, point={following:true}, adjusting=false;
  let width, height, extent;
  function capture() {
    width=node.clientWidth;
    height=node.clientHeight;
    extent=node.scrollHeight;
    const top=node.getBoundingClientRect().top;
    for(const row of node.querySelectorAll('[data-event]')) {
      const rect=row.getBoundingClientRect();
      if(rect.bottom>top) return {id:row.dataset.event,offset:rect.top-top,
        following:node.scrollHeight-node.clientHeight-node.scrollTop<=6};
    }
    return {following:true};
  }
  function report() {
    if(!active || !node.clientHeight) return;
    point=capture();
    onRead(point);
  }
  function apply(p=point) {
    if(!active || !node.clientHeight) return;
    if(p.following) node.scrollTop=node.scrollHeight;
    else {
      const row=node.querySelector('#'+CSS.escape(p.id));
      if(!row) return;
      const rect=row.getBoundingClientRect();
      const offset=Math.min(node.clientHeight-20,Math.max(12-rect.height,p.offset));
      node.scrollTop+=rect.top-node.getBoundingClientRect().top-offset;
    }
    adjusting=false;
    report();
  }
  function restore(p=point) {
    cancelAnimationFrame(frame);
    adjusting=true;
    apply(p);
    frame=requestAnimationFrame(()=>apply(p));
  }
  function stop() {cancelAnimationFrame(frame);adjusting=false;}
  function scroll() {
    if(!active || adjusting) return;
    // Chromium can clamp scrollTop before delivering ResizeObserver on rotation.
    if(node.clientWidth!==width || node.clientHeight!==height || node.scrollHeight!==extent) {
      apply();
      return;
    }
    report();
    if(node.scrollTop<55 && !point.following) more();
  }
  const resize=new ResizeObserver(()=>{ if(active) apply(); });
  resize.observe(node);
  resize.observe(node.firstElementChild);
  node.addEventListener('scroll',scroll);
  const manual=['wheel','pointerdown','touchstart','keydown'];
  manual.forEach(name=>node.addEventListener(name,stop,{passive:true}));
  return {
    get point(){return point},
    resume(p){active=true;restore(p||point)},
    pause(){stop();active=false},
    restore,
    destroy(){
      resize.disconnect(); stop(); node.removeEventListener('scroll',scroll);
      manual.forEach(name=>node.removeEventListener(name,stop));
    }
  };
}
