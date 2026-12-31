import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { postOffice } from "./letters.mjs";

const account = name => ({ name, user: "@" + name + ":example.test", waline:true });
const alice = account("alice"), bob = account("bob"), eve = account("eve");
const people = [alice,bob,eve].map(p => ({sender:p.user,local:true}));
const action = (user,fields) => ({owner:user.user,...fields});
function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), "chiba-mail-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return {dir, mail:postOffice(dir)};
}
const send = () => action(alice,{action:"send", to:bob.user, text:"今晚有空吗？", subject:"人生商谈", track:0, txn:randomUUID()});

test("letters require opt-in, authenticated identity and a local contact", t => {
  const {mail} = setup(t);
  assert.throws(()=>mail(null,people),/LETTERS_LOGIN/);
  assert.throws(()=>mail({...alice,waline:false},people),/LETTERS_LOGIN/);
  assert.throws(()=>mail(alice,people,send()),/LETTERS_CLOSED/);
  assert.throws(()=>mail(eve,people,action(bob,{ action:"accept",enabled:true })),/LETTERS_LOGIN/);
  mail(bob,people,action(bob,{action:"accept",enabled:true}));
  assert.deepEqual(mail(alice,people).recipients,[bob.user]);
  assert.throws(()=>mail(alice,[],send()),/LETTERS_CLOSED/);
  assert.throws(()=>mail(alice,[{sender:bob.user,local:false}],send()),/LETTERS_CLOSED/);
  assert.throws(()=>mail(bob,people,action(bob,{action:"send",to:bob.user})),/LETTERS_CLOSED/);
  for (const invalid of [{track:99},{track:"0"},{subject:" "},{text:"a".repeat(501)},{txn:""}])
    assert.throws(()=>mail(alice,people,{...send(),...invalid}),/INVALID_BODY/);
  mail(bob,people,action(bob,{action:"accept",enabled:false}));
  assert.throws(()=>mail(alice,people,send()),/LETTERS_CLOSED/);
});

test("only the recipient can read, mark or delete a gift, including after restart", t => {
  const {dir,mail} = setup(t);
  mail(bob,people,action(bob,{action:"accept",enabled:true}));
  const gift = {...send(),sender:eve.user,name:"evil",read:true};
  mail(alice,people,gift);
  mail(alice,people,gift);
  const after = postOffice(dir);
  assert.equal(after(bob,people).enabled,true);
  const inbox = after(bob,people).letters;
  assert.equal(inbox.length,1);
  const [m] = inbox;
  assert.equal(m.sender,alice.user);
  assert.equal(m.name,alice.name);
  assert.equal(m.read,false);
  assert.equal(m.track,0);
  assert.equal(m.body,gift.text);
  for (const account of [alice,eve]) {
    assert.deepEqual(after(account,people).letters,[]);
    for (const op of ["read","delete"])
      assert.throws(()=>after(account,people,action(account,{action:op,id:m.id})),/OLD_LETTER/);
  }
  after(bob,people,action(bob,{action:"read",id:m.id}));
  assert.equal(after(bob,people).letters[0].read,true);
  after(bob,people,action(bob,{action:"delete",id:m.id}));
  assert.deepEqual(postOffice(dir)(bob,people).letters,[]);
});

test("a full mailbox never evicts an existing letter", t => {
  const {mail}=setup(t);
  mail(bob,people,action(bob,{action:"accept",enabled:true}));
  for(let i=0;i<60;i++) mail(alice,people,send());
  assert.throws(()=>mail(alice,people,send()),/LETTERS_FULL/);
  assert.equal(mail(bob,people).letters.length,60);
});
