import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const page = readFileSync(new URL("../app/index.html", import.meta.url), "utf8");
const logic = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)[1];
const base = "https://github.com/dfraposo1991-lang/MeteoFox/releases/";
const stable = base + "tag/android-stable";
const download = base + "download/android-stable/";
const asset = (name, url = download + name) => ({name, browser_download_url:url, state:"uploaded",size:6411303});
const release = {tag_name:"android-stable", draft:false, prerelease:false,
  assets:[asset("MeteoFox-1.0.2-c3.apk"), asset("MeteoFox-1.0.3-c4.apk"), asset("MeteoFox-9.9.9-c99.apk","https://invalid.example/app.apk"), asset("MeteoFox-1.0.3-c4.apk.sha256")]};

async function execute(payload) {
  const button = {href:stable}, version = {textContent:"APK oficial"};
  let calls = 0;
  vm.runInNewContext(logic, {
    document:{getElementById:id=>id==="download"?button:version},
    AbortController, setTimeout, clearTimeout,
    fetch: async (url, opts) => {
      assert.equal(url,"https://api.github.com/repos/dfraposo1991-lang/MeteoFox/releases/tags/android-stable");
      assert.equal(opts.redirect,"error");
      calls++;
      if (payload === null) throw Error("offline");
      return {ok:true,text:async()=>JSON.stringify(payload)};
    }
  });
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(calls,1);
  return {button,version};
}

test("Direct download selects the highest official uploaded APK",async()=>{
  const {button,version}=await execute(release);
  assert.equal(button.href,download+"MeteoFox-1.0.3-c4.apk");
  assert.match(version.textContent,/1\.0\.3/);
});
test("Next release is selected without a website update",async()=>{
  const {button}=await execute({...release,assets:[...release.assets,asset("MeteoFox-1.0.4-c5.apk")]});
  assert.equal(button.href,download+"MeteoFox-1.0.4-c5.apk");
});
test("Offline, draft, prerelease and wrong URL retain permanent release link",async()=>{
  for (const payload of [null,{...release,draft:true},{...release,prerelease:true},{...release,assets:[asset("MeteoFox-9.9.9-c99.apk","https://invalid.example/app.apk")]}]) {
    const {button}=await execute(payload);
    assert.equal(button.href,stable);
  }
});
test("Canonical page, stable fallback and crawlable portal, map and sitemap references",()=>{
  assert.match(page,/rel="canonical" href="https:\/\/meteofox\.pt\/app\//);
  assert.ok(page.includes('id="download" href="'+stable+'"'));
  for(const name of ["index.html","mapa.html","sitemap.xml"]) {
    assert.ok(readFileSync(new URL("../"+name,import.meta.url),"utf8").includes("https://meteofox.pt/app/"), name);
  }
});
