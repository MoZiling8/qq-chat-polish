/*! Copyright (c) 2026 iinukami and contributors.
 * SPDX-License-Identifier: AGPL-3.0-only
 * Additional terms under AGPLv3 Section 7: see LICENSE-ADDITIONAL.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
const src=readFileSync(["qq-main.js","files/plugins/qq/main.js"].map(p=>new URL(p,import.meta.url)).find(existsSync),"utf8");
function part(a,b){const i=src.indexOf(a),j=src.indexOf(b,i);assert(i>=0&&j>i);return src.slice(i,j)}
const {MediaReader,segments}=new Function("primaryId","maxChannelImages","maxChannelBytes","imageFrames","motionHints",
 part("var QQError =","var segmentationDefaults =")+part("function segments(","function privateSender(")+part("var MediaReader =","// src/segmentation.ts")+";return {MediaReader,segments}")("mock",16,16777216,async()=>[{data:new Uint8Array(1)}],async()=>"");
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
assert.match(await run(forward(...Array.from({length:101},()=>node(txt("a"))))),/100 条/);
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

