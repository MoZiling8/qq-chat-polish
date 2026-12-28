/*! Copyright (c) 2026 iinukami and contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7: see LICENSE-ADDITIONAL.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
const src=readFileSync([new URL("qq-main.js",import.meta.url),new URL("files/plugins/qq/main.js",import.meta.url)].find(p=>existsSync(p)),"utf8");
function section(start,end){const i=src.indexOf(start),j=src.indexOf(end,i+start.length);assert(i>=0&&j>i);return src.slice(i,j)}
const mod=section('// src/group-events.ts','// src/group-outbound.ts')+section('var QQError = class','var segmentationDefaults')+section('// src/messages.ts','function splitText(')+section('// QQ restart recovery.','var QQRuntime = class')+'export {GroupSubscription,GroupGap,groupCandidate,PrivateGap,gapCandidates,digest};';
const {GroupSubscription,GroupGap,groupCandidate,PrivateGap,gapCandidates,digest}=await import('data:text/javascript;base64,'+Buffer.from(mod).toString('base64'));
const cfg={accountId:'10001',allowedUsers:['10002'],connectionMode:'managed',permission:'full'};
const row=(n=1,t=101)=>({message_id:n,time:t,message_type:'private',post_type:'message',sub_type:'friend',sender:{user_id:10002},user_id:10002,self_id:10001,message:[{type:'text',data:{text:'same'}}]});
const filter=rows=>gapCandidates(rows,'10002',cfg,100,110).map(x=>x.key);
for(const [name,change] of Object.entries({group:{message_type:'group'},out:{post_type:'message_sent'},self:{user_id:10001},sender:{sender:{user_id:10009}},account:{self_id:10011},friend:{sub_type:'group'},old:{time:99},future:{time:111},missing:{time:null},invalid:{message_id:0},recall:{recalled:true},bad:{message:null},hidden:{group_id:99999}}))
 test('reject '+name,()=>assert.deepEqual(filter([{...row(),...change}]),[]));
test("same content distinct IDs, sorted and unique",()=>assert.deepEqual(filter([row(2,103),row(1),row(1),row(-2,108)]),['1','2','-2']));
function fixture(){
 const files=new Map(), sent=[], ctl=new AbortController();
 let page=[], hits=0;
 const r={state:{state:'online'},config:structuredClone(cfg),signal:ctl.signal,inflight:new Set(),
  ctx:{sessions:{current:async()=>'s'},config:{read:async f=>files.get(f)??{},save:async(f,v)=>files.set(f,v)},logger:{info(){}}},
  channel:{context:async()=>({id:'s'})},bot:{request:async a=>{hits++;assert.equal(a,'get_friend_msg_history');return {messages:page}}},
  accept:m=>{sent.push(m.message_id);const key='direct:10002/'+m.message_id;r.inflight.add(key);files.set('inbox-'+digest(['10001','direct:10002',String(m.message_id)])+'.json',{version:1})}};
 const g=new PrivateGap(r);
 return {r,g,sent,files,ctl,get hits(){return hits},add(n){page.push(row(n,Math.floor(Date.now()/1000)))},async run(){g.next=0;g.ready('s');await g.busy;r.inflight.clear()}};
}
test('bootstrap then reconnect with late history and another restart',async()=>{
 const f=fixture();await f.run();assert.equal(f.hits,0);f.g.reset();await f.run();f.add(12);await f.run();await f.run();f.g.reset();await f.run();assert.deepEqual(f.sent,[12]);
});
for(const mode of ['expired','different session','new allowlist','offline','stopped','aborted','inflight','failure','new account','old epoch'])test('guard '+mode,async()=>{
 const f=fixture();await f.run();const v=[...f.files.values()][0];f.g.reset();f.add(14);
 if(mode==='expired')v.at-=610000;
 if(mode==='different session')f.r.ctx.sessions.current=async()=>'other';
 if(mode==='new allowlist')f.r.config.allowedUsers.push('10003');
 if(mode==='offline')f.r.state.state='disconnected';
 if(mode==='stopped')f.r.stopped=true;
 if(mode==='aborted')f.ctl.abort();
 if(mode==='inflight')f.r.inflight.add('direct:10002/14');
 if(mode==='failure')f.r.bot.request=async()=>{throw Error('no history')};
 if(mode==='new account')f.r.config.accountId='99999';
 if(mode==='old epoch')f.r.bot.request=async()=>{f.g.reset();return {messages:[row(14,Math.floor(Date.now()/1000))]}};
 await f.run();assert.deepEqual(f.sent,[]);
});
const group='20001', self=cfg.accountId;
const at=(n=1,time=103)=>({...row(n,time),message_type:'group',group_id:+group,sub_type:'normal',message:[{type:'at',data:{qq:self}},...row().message]});
const choose=rows=>groupCandidate(rows,self,group,100,110)?.message_id;
for(const [name,delta] of Object.entries({plain:{message:row().message},all:{message:[{type:'at',data:{qq:'all'}}]},fake:{message:'[CQ:at,qq=10001]'},multiple:{message:[...at().message,{type:'at',data:{qq:10002}}]},other:{group_id:20002},wrong:{self_id:10009},own:{user_id:10001},bad:{sender:{}},spoof:{sender:{user_id:10003}},anon:{anonymous:{}},withdrawn:{is_recalled:true},poke:{post_type:'notice'},old:{time:99},future:{time:111},zero:{message_id:0}}))
 test('group ignore '+name,()=>assert.equal(choose([{...at(),...delta}]),undefined));
test('latest only, skip if already replied',()=>{
 assert.equal(choose([at(1),at(2,105),at(3,104)]),2);
 assert.equal(choose([at(1),{...at(2,105),user_id:10001,post_type:'message_sent'}]),undefined)
});
function make(){
 const f=fixture(),r=f.r,now=Math.floor(Date.now()/1000);
 const page=[at(4,now-1),at(5,now)];
 const sub=r.groupSubscription=new GroupSubscription();sub.store=r.ctx;
 const events=[];const g=new GroupGap(r);let allow=true,reads=0;
 r.bot.request=async()=>{reads++;return {messages:page}};
 const bind=(persona='p')=>{sub.dispose();sub.register(self,e=>events.push(e.messageId),{signal:r.signal,allowsGroup:id=>allow&&id===group,mentionRecovery:[{groupId:group,persona}]})};
 bind();
 const run=async()=>{g.next=0;g.ready('s');await g.busy};
 return {f,r,g,events,bind,run,sub,page,revoke(){allow=false},get reads(){return reads}};
}
test('group cold start, late history, repeat restart',async()=>{
 const a=make();await a.run();assert.equal(a.reads,0);a.bind();const rows=a.page.splice(0);await a.run();a.page.push(...rows);await a.run();await a.run();a.bind();await a.run();assert.deepEqual(a.events,['5'])
});
test('live and history share claim after registration change',async()=>{
 const a=make();await a.run();a.bind();await Promise.all([a.run(),a.sub.offer(a.page[1],self,a.r.signal)]);a.bind();await a.sub.offer(a.page[1],self,a.r.signal);assert.deepEqual(a.events,['5'])
});
for(const mode of ['expire','persona','revoke','stop','account','disconnect','storage failure','scope removed'])test('group '+mode,async()=>{
 const a=make();await a.run();a.bind();
 if(mode==='expire')for(const p of a.f.files.values())p.at-=610000;
 if(mode==='persona')a.bind('new');
 if(mode==='revoke')a.revoke();
 if(mode==='stop')a.f.ctl.abort();
 if(mode==='account')a.r.config.accountId='30001';
 if(mode==='disconnect')a.r.bot.request=async()=>{a.g.reset();return {messages:a.page}};
 if(mode==='storage failure')a.r.ctx.config.save=async()=>{throw Error()};
 if(mode==='scope removed')a.sub.dispose();
 await a.run();assert.deepEqual(a.events,[])
});
