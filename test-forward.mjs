import {createHash} from "node:crypto";
/*! Copyright (c) 2026 iinukami and contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7: see LICENSE-ADDITIONAL.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
const src=readFileSync(["qq-main.js","files/plugins/qq/main.js"].map(p=>new URL(p,import.meta.url)).find(existsSync),"utf8");
function part(a,b){const i=src.indexOf(a),j=src.indexOf(b,i);assert(i>=0&&j>i);return src.slice(i,j)}
const {MediaReader,segments}=new Function("createHash","primaryId","maxChannelImages","maxChannelBytes","imageFrames","motionHints",
 part("var QQError =","var segmentationDefaults =")+part("function segments(","function privateSender(")+part("var MediaReader =","// src/segmentation.ts")+";return {MediaReader,segments}")(createHash,"mock",16,16777216,async()=>[{data:new Uint8Array(1)}],async()=>"");
test("forward boundaries",async()=>{
const ev={sender:"10002",peer:"direct:10002",messageId:"123"};
const cfg={maxMessageChars:16000,maxMediaItems:8,allowedUsers:["10002"],accountId:"10001",mediaHosts:["qq.com"]};
let calls=0;const ctrl=new AbortController();
const r=new MediaReader({},cfg,{request:async(name)=>{calls++;assert.equal(name,"get_forward_msg");throw Error("expired")}},ctrl.signal);
const txt=text=>({type:"text",data:{text}});
const node=(...message)=>({sender:{card:"test"},message});
const forward=(...content)=>({type:"forward",data:{content,id:"1234"}});
const run=async(...parts)=>(await r.normalizeNative({...ev,segments:segments(parts)})).text;
assert.equal(await run(txt("chat")),"chat");
assert.match(await run(forward()),/未取到正文/);
assert.equal(calls,1);
const content=forward(node(txt("a"),{type:"image",data:{url:"https://invalid.example/a"}},txt("b")),node({type:"reply",data:{id:"3"}},forward(),txt("c")));
const s=await run(content,txt("end"));
assert.match(s,/a.*读取失败.*b.*\n.*引用.*嵌套.*c.*\n.*\nend/s);
assert.equal(calls,1);
assert.match(await run(forward(node(txt("x".repeat(25000))))),/截断/);
assert.match(await run(forward(...Array.from({length:101},()=>node(txt("a"))))),/101.*条/s);
assert.match(await run(forward({type:"node",data:{name:"person",content:"hello"}})),/person.*hello/);
assert.match(await run(forward(node(txt("first\nsecond")))),/first\\nsecond/);
assert.match(await r.normalize({...ev,sender:"10003",segments:[forward()]}),/无法读取/);
assert.equal(calls,1);
assert.match(await r.normalize({...ev,segments:[content]}),/读取失败/);
ctrl.abort();await assert.rejects(run(content),{name:'AbortError'});
});
test("quoted bundle, id fallback and empty response recovery",async()=>{
 const calls=[];
 const bot={request:async(op,a)=>{
  calls.push(op);
  if(op==="get_msg")return {message_type:"private",sender:{user_id:10002},message:[{type:"forward",data:{id:"1234567890123456789"}}]};
  assert.equal(a.message_id,"1234567890123456789");
  return {messages:[{message:[{type:"image",data:{url:"https://example.invalid/test"}}]}]};
 }};
 const r=new MediaReader({},{visionModelId:"mock",accountId:"10001",maxMediaItems:8,maxMessageChars:16000,allowedUsers:["10002"]},bot,new AbortController().signal);
 r.fetchImage=async()=>({pages:1});
 let n=0;
 r.describeImages=async(_,s,prompt)=>{assert.match(prompt,/日期/);assert(!prompt.includes("private-text"));if(++n===1)throw {code:"vision_empty"};return "data"};
 let stored=false;
 const out=await r.normalizeNative({peer:"direct:10002",sender:"10002",segments:[{type:"reply",data:{id:"1"}},{type:"text",data:{text:"private-text 日期"}}]},()=>{stored=true});
 assert.deepEqual(calls,["get_msg","get_forward_msg"]);assert.equal(n,2);assert.equal(stored,false);assert.match(out.evidence,/引用图1 "data"/);
});

test("nested depth, shared quotas and repeated photos",async()=>{
 const cfg={visionModelId:"mock",accountId:"10001",maxMediaItems:8,maxMessageChars:16000,allowedUsers:["10002"]};
 const ev={peer:"direct:10002",sender:"10002"};
 const wrap=(items,id)=>({type:"forward",data:{id,content:items.map(x=>({message:[x]}))}});
 const txt=text=>({type:"text",data:{text}});
 const img=i=>({type:"image",data:{url:"https://example.invalid/"+i}});
 let reads=0,lookups=0;
 const r=new MediaReader({},cfg,{request:async()=>{lookups++;return {messages:[{message:[txt("fetched")]}]}}},new AbortController().signal);
 r.fetchImage=async d=>({pages:1,bytes:Buffer.from(d.url)});
 r.describeImages=async()=>"result "+(++reads);
 const run=async x=>r.normalizeNative({...ev,segments:[x]});
 const batch=await run(wrap([wrap(Array.from({length:135},(_,i)=>txt("r"+i))),wrap(Array.from({length:9},(_,i)=>img(i)))]));
 assert.match(batch.text,/第2层.*r134/s);assert.equal(reads,8);assert.match(batch.text,/引用图8.*未加载/s);
 assert.match((await run(wrap([img(1),wrap([img(1)])]))).text,/重复图片/);assert.equal(reads,9);
 assert.match((await run(wrap([wrap([],"1")],"1"))).text,/循环/);
 let x=txt("end");for(let i=0;i<6;i++)x=wrap([x]);
 assert.match((await run(x)).text,/已达5层/);
 assert.match((await run(wrap(Array.from({length:510},()=>txt("a"))))).text,/完整显示 500 条/);
 const ids=await run(wrap([wrap([],"2"),wrap([],"2")]));
 assert.equal(lookups,1);assert.equal(ids.text.match(/fetched/g).length,2);
});
test("own card needs an exact peer-history match",async()=>{
 const message=[{type:"json",data:{data:JSON.stringify({app:"com.tencent.multimsg",meta:{detail:{resid:"qa+/".repeat(16)}}})}}];
 const reply={message_type:"private",message_id:88,message_seq:2,time:123,sender:{user_id:10001},message};
 let rows=[],reads=0;
 const bot={request:async(name,p)=>{if(name==="get_msg")return reply;
 if(name==="get_friend_msg_history"){assert.equal(p.user_id,10002);return {messages:rows}}
 reads++;return {messages:[{message:[{type:"text",data:{text:"fixture-ok"}}]}]}}};
 const r=new MediaReader({},{accountId:"10001",allowedUsers:["10002"],maxMessageChars:16000,maxMediaItems:8},bot,new AbortController().signal);
 const run=async()=> (await r.normalizeNative({peer:"direct:10002",sender:"10002",segments:[{type:"reply",data:{id:88}}]})).text;
 for(const bad of [{message_seq:3},{target_id:10003},{message:[]},{group_id:1},{time:124}]){
 rows=[{...reply,...bad}];assert.match(await run(),/无法确认/);}
 assert.equal(reads,0);rows=[reply];assert.match(await run(),/fixture-ok/);assert.equal(reads,1);
});
test("managed mixed cards keep only evidenced private text at its original position",async()=>{
 const source=readFileSync(new URL("qq-bootstrap.cjs",import.meta.url),"utf8");
 const adapter=new Function("process",source.slice(source.indexOf("const own ="),source.indexOf("const original ="))+";return withPrivateText")({env:{WHALE_FORWARD_SELF:"10001",WHALE_FORWARD_PEERS:"10002"}});
 const peer={chatType:1,peerUid:"u_peer"};
 const card={chatType:1,senderUin:"10002",senderUid:"u_peer",peerUin:"10001"};
 const row=t=>({chatType:1,senderUid:"u_self",senderUin:"10001",peerUin:"0",peerUid:"",elements:[{elementType:1,textElement:{content:t}}]});
 const msgList=[card,card,row("first"),row("second"),row("last")];
 const result={msgList};
 const service={getMultiMsg:async()=>result};
 const session={getMsgService:()=>service};
 const api=adapter({create:()=>session});
 const read=p=>api.create().getMsgService().getMultiMsg(p,"1","1");
 const fixed=await read(peer);
 assert.deepEqual(fixed.msgList.map(x=>x.peerUin),["10001","10001","10002","10002","10002"]);
 assert.deepEqual(fixed.msgList.slice(2).map(x=>x.elements[0].textElement.content),["first","second","last"]);
 assert.equal(msgList[2].peerUin,"0");
 for(const bad of [{chatType:2},{peerUid:"other"}])assert.equal(await read({...peer,...bad}),result);
 for(const bad of [{peerUid:"u_other"},{peerUin:"10004"},{senderUin:"10004"},{chatType:2},{elements:[]},{elements:[{elementType:2}]}]){
 result.msgList=[card,{...row("test"),...bad}];assert.equal(await read(peer),result);}
 result.msgList=[row("solo")];assert.equal(await read(peer),result);
});
test("question scope is explicit, ordinal positions survive skipped images",async()=>{
 const cfg={visionModelId:"mock",accountId:"10001",maxMediaItems:8,maxMessageChars:16000,allowedUsers:["10002"]};
 const txt=text=>({type:"text",data:{text}});
 const img=i=>({type:"image",data:{url:"https://example.invalid/"+i}});
 const wrap=(...items)=>({type:"forward",data:{content:items.map(x=>({message:[x]}))}});
 const empty={type:"forward",data:{id:"5"}};
 const card=wrap(wrap(txt("inside"),img(1),img(2)),txt("outside"),img(3));
 let gets=[],lookups=0;
 const r=new MediaReader({},cfg,{request:async()=>{lookups++;return {messages:[]}}},new AbortController().signal);
 r.fetchImage=async d=>{gets.push(Number(d.url.split("/").pop()));return {pages:1,bytes:Buffer.from(d.url)}};
 r.describeImages=async()=>"result";
 async function run(q,record=card){gets=[];lookups=0;return (await r.normalizeNative({peer:"direct:10002",sender:"10002",segments:[record,txt(q)]})).text}
 const top=await run("只核对这次引用记录的最外层，共有几条？内层卡片只写“聊天记录”。");
 assert.match(top,/接口返回3条.*聊天记录.*outside/s);assert.doesNotMatch(top,/inside/);assert.deepEqual(gets,[]);
 await run("最外层有几条？",wrap(empty));assert.equal(lookups,0);
 assert.match(await run("只读文字"),/inside.*outside/s);assert.deepEqual(gets,[]);
 await run("只看第九张图",wrap(...Array.from({length:10},(_,i)=>img(i+1))));assert.deepEqual(gets,[9]);
 assert.match(await run("只看第2张图，写出数字"),/原第2张图.*引用图1/);assert.deepEqual(gets,[2]);
 const selected=await run("只看第3张图片，报出名称、数量和日期。");
 assert.deepEqual(gets,[3]);assert.doesNotMatch(selected,/inside|outside/);
 await run("只看第1张图",wrap(img(1),empty));assert.equal(lookups,0);
 assert.match(await run("只看第2条"),/│ 2 .*outside/);assert.deepEqual(gets,[]);
 assert.match(await run("只看第4条"),/超出可读/);
 assert.match(await run("只看第1张图",wrap(empty,img(2))),/不能确认/);assert.deepEqual(gets,[]);
 for(const q of ["","请总结","不只看文字","只看第1张图和第3张图","不要跳过图片","只读文字，另外看看图片","先看图片再只看最外层","只看第1张图到第3张图","请对比内层和外层","只看第一张图，还要第二张","只看文字和截图","只看第2条以及第一张图"]){
  assert.match(await run(q),/inside.*outside/s);assert.deepEqual(gets,[1,2,3],q);
 }
 await run("请总结",wrap(txt("只看第1张图"),img(1),img(2)));assert.deepEqual(gets,[1,2]);
});
