// Dependency-free logic tests; no network calls, form submissions, or downloads.
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = (p) => fs.readFileSync(path.join(root,p), "utf8");
const asModule = async (code) => import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
class El {
  constructor(value="",min=0,max=Infinity) { this.value=value; this.min=min; this.max=max; this.attrs={}; this.events={}; this.disabled=false; this.classList={add(){},remove(){},toggle(){},contains(){return false;}}; }
  get validity(){ return {valid: this.value!=="" && Number.isFinite(Number(this.value)) && Number(this.value)>=this.min && Number(this.value)<=this.max}; }
  addEventListener(name,fn){this.events[name]=fn;}
  setAttribute(k,v){this.attrs[k]=v;} removeAttribute(k){delete this.attrs[k];}
  replaceChildren(){this.innerHTML="";}
}
const elements={
 sbPlateW:new El("450",150,1000),sbPlateH:new El("320",150,1000),
 sbArtW:new El("50",15,1000),sbArtH:new El("90",15,1000),sbBleed:new El("3",0,10),
 sbCrop:new El(),sbMirror:new El(),sbSpotUv:new El(),plateSvg:new El(),sandboxStats:new El(),sbExportBtn:new El(),toast:new El()
};
const docEvents={},winEvents={};
const loc={hash:"#/home"};const states=["#/home"];let at=0;
globalThis.document={getElementById:id=>elements[id],querySelectorAll:()=>[],querySelector:()=>null,addEventListener:(n,fn)=>docEvents[n]=fn,body:null};
globalThis.window={location:loc,addEventListener:(k,v)=>winEvents[k]=v,scrollTo(){},matchMedia:()=>({matches:false})};
globalThis.history={pushState(_s,_t,h){states.splice(++at);states[at]=h;loc.hash=h;},replaceState(_s,_t,h){states[at]=h;loc.hash=h;}};
globalThis.localStorage={getItem(){return null;},setItem(){}};
globalThis.requestAnimationFrame=()=>{};
const sb=await asModule(source("js/sandbox.js"));
const api=sb.initPlateSandbox(()=>"en",()=>{});
const stat=()=>elements.sandboxStats.innerHTML || elements.sandboxStats.textContent;
assert.match(stat(),/21 pcs/);
elements.sbBleed.value="0";api.render();assert.match(stat(),/24 pcs/);
elements.sbArtW.value="500";api.render();assert.match(elements.sandboxStats.textContent,/0 pcs/);assert.equal(elements.sbExportBtn.disabled,true);
elements.sbArtW.value="";api.render();assert.match(elements.sandboxStats.textContent,/valid dimensions/);
elements.sbArtW.value="50";elements.sbBleed.value="3";elements.sbMirror.checked=true;api.render();
assert.equal(elements.sbExportBtn.disabled,false);assert.match(elements.plateSvg.innerHTML,/scale\(-1 1\)/);
console.log("PASS: plate sizing, zero bleed, zero fit, invalid input and mirrored SVG sample");

const router=await asModule(source("js/router.js"));let changes=0;
router.initRouter(()=>changes++);
router.navigateTo("products");router.navigateTo("noa");
assert.deepEqual(states,["#/home","#/products","#/noa"]);
loc.hash=states[--at];winEvents.popstate();assert.equal(router.getRouteFromHash(),"products");assert.equal(changes,1);
loc.hash=states[++at];winEvents.popstate();assert.equal(router.getRouteFromHash(),"noa");assert.equal(changes,2);
router.navigateTo("noa");assert.equal(states.length,3);
console.log("PASS: navigation pushes distinct entries and restores routes");

const mainCode=source("js/main.js").replace(/^import .*;\s*$/gm,"").replace(/\bboot\(\);\s*$/,"export {syncGitHubRelease, submitToWeb3Forms, copyChecksum, escapeHtml}; export function setTestData(value){appData=value;}");
// The mutation observer is irrelevant to release metadata and is mocked.
globalThis.MutationObserver=class { observe(){} };
const main=await asModule(mainCode);
const original=JSON.parse(source("data/products.json"));
const fresh=structuredClone(original);
const release={tag_name:"v1.3.0",published_at:"2026-12-24T00:00:00Z",body:"<b>sample</b>",assets:[["windows","exe","a"],["android","apk","b"]].map(([platform,ext,ch])=>({name:"test."+ext,size:1024,digest:"sha256:"+ch.repeat(64),browser_download_url:`https://github.com/${original.company.githubRepo}/releases/download/v1.3.0/test.${ext}`}))};
globalThis.fetch=async()=>({ok:true,json:async()=>release});
await main.syncGitHubRelease(fresh);
assert.equal(fresh.noa.version,"1.3.0");assert.equal(fresh.noa.downloads.windows.sha256,"a".repeat(64));assert.equal(fresh.noa.downloads.android.virustotal,"https://www.virustotal.com/gui/file/"+"b".repeat(64));
assert.equal(main.escapeHtml("<b>sample</b>"),"&lt;b&gt;sample&lt;/b&gt;");
const fallback=structuredClone(original);delete release.assets[0].digest;
await main.syncGitHubRelease(fallback);assert.deepEqual(fallback.noa,original.noa);
console.log("PASS: release sync binds digests, preserves pinned release on incomplete assets, and escapes notes");

let resetCount=0,calls=0;const button=new El(),feedback=new El();const form=new El();
form.id="contactForm";form.querySelector=(sel)=>sel.includes("submit")?button:feedback;
form.reset=()=>resetCount++;
globalThis.FormData=class { entries(){return [["name","Mock"],["email","test@example.invalid"],["message","mock only"]];} };
main.setTestData({company:{web3formsKey:"YOUR_WEB3FORMS_ACCESS_KEY"}});
globalThis.fetch=async()=>{calls++;return {ok:true,json:async()=>({success:false})};};
assert.equal(await main.submitToWeb3Forms(form,"Sent"),false);assert.equal(calls,0);assert.equal(resetCount,0);assert.match(feedback.textContent,/Nothing was sent/);
main.setTestData({company:{web3formsKey:"MOCK_KEY_NOT_REAL"}});
assert.equal(await main.submitToWeb3Forms(form,"Sent"),false);assert.equal(resetCount,0);assert.equal(button.disabled,false);
globalThis.fetch=async()=>({ok:true,json:async()=>({success:true})});
assert.equal(await main.submitToWeb3Forms(form,"Sent"),true);assert.equal(resetCount,1);assert.equal(button.disabled,false);
console.log("PASS: unconfigured, failed and successful mocked form responses");

Object.defineProperty(globalThis,"navigator",{configurable:true,value:{clipboard:{writeText:async()=>{throw Error("Permission denied");}}}});
await main.copyChecksum({dataset:{sha:"x"}});assert.match(elements.toast.textContent,/Clipboard unavailable/);
let copied;
globalThis.navigator.clipboard.writeText=async x=>{copied=x;};
await main.copyChecksum({dataset:{sha:"a".repeat(64)}});assert.equal(copied,"a".repeat(64));assert.match(elements.toast.textContent,/copied/);
clearTimeout();
console.log("PASS: clipboard success and denied permission feedback");
