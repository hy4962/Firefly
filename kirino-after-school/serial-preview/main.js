import { mount } from 'svelte';
import App from './App.svelte';

const target = document.querySelector('#app');
try {
  const records = await (await fetch('/story.json')).json();
  if (records.length !== 3 || !records.every((m,i) =>
    m.id === 'A'+(i+1) && typeof m.body === 'string' && m.body.trim() &&
    m.sender === (i ? 'cheng' : 'me') && m.name && Number.isFinite(Date.parse(m.time)) &&
    m.reply === (i ? 'A1' : undefined))) throw Error('无效的本地消息');
  const sample = records.map(m => ({ ...m, time: Date.parse(m.time) }));
  target.replaceChildren();
  mount(App, { target, props: { sample } });
} catch {
  target.textContent = '本地样例未加载';
}
