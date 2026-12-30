'use strict';
const fs=require('node:fs'), crypto=require('node:crypto'), zlib=require('node:zlib'), path=require('node:path');
const publicKey="-----BEGIN PUBLIC KEY-----\nMIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAvB8BTdO+F5bV3JDZVFAD\nbVyrTlTCUBKM6FiCCtHquoYLEh6iEe2/8HPGnJ2UOUhdf7jpD+MoIgyV/mJ+4VVG\n7GoDOWw+v0SGDkZKSgQMbcHFoBMMSnXR05lUKWldiy04W3Q2YthyD8PNm2BUWdlB\nwbAUO+j19ZBSej/wR83EALrgaRvDwU/nf1Gh3m/37mDxV5YqgRHs7Xh4nfo0azP/\nQua2P7aYpIDvqjBW3GGD/28J3S7mGy2cs3lQ2zFjLoRSFoCDYWFrldMOvIQniXCs\nXLhroj9wkRwdP0l1K3RaaaXnwlAxMPXL81SxFesKkRrsTlgZ+BhWy+ouYgpcSZSa\nPXLa4xsDu94kL4aHWOnZ6TTWGLI/lrJEyiOqu3o5HZK3C+WMWS1Ln3IGA6Z0kBq3\nDz39ZEJQ3AyEMN7wb9Fybobdl2I2FoNH+A3pmdTpxtebyp1l3L7pyJOA2bGcug2S\nly7ct+g0iLr8huDiGG/KsH96s1XgFCtwuTgBgkkbFA41AgMBAAE=\n-----END PUBLIC KEY-----\n";
function mobileRuntime(installation){
 function checkpoint(){
  const old=localStorage.getItem(SKEY);
  const mark=SKEY+'.installedBuild';
  const previous=Number(localStorage.getItem(mark)||0);
  if(previous>installation.build)throw Error('Newer save exists');
  if(previous!==installation.build){
   if(old!==null){
    const backup=SKEY+'.beforeUpdate';
    localStorage.setItem(backup,old);
    if(localStorage.getItem(backup)!==old)throw Error('Backup failed');
   }
   localStorage.setItem(mark,String(installation.build));
  }
  return old;
 }
 function saveProfile(data){
  if(Number(localStorage.getItem(SKEY+'.installedBuild')||0)>installation.build)throw Error('Stale tab');
  localStorage.setItem(SKEY,data);lastSave=data
 }
 let polling=false;
 async function checkMobile(){
  const idle=()=>!document.hidden&&state==='menu'&&!room&&!pendingPeer&&!saveLocked&&$('ov').classList.contains('home');
  if(polling||!idle())return;
  polling=true;
  try{
   const res=await fetch('version.json',{cache:'no-store',signal:AbortSignal.timeout(8000)});
   if(!res.ok)return;
   const v=await res.json();
   if(!Number.isSafeInteger(v.build)||v.build<=installation.build||!idle())return;
   const url=new URL('play.html',location.href);
   url.searchParams.set('build',String(v.build));
   if(location.href===url.href)return;
   persist();
   if(idle()&&lastSave===localStorage.getItem(SKEY))location.replace(url.href)
  }catch{}finally{polling=false}
 }
 setTimeout(checkMobile,2000);
 setInterval(checkMobile,60000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkMobile()});
}
function render(buffer,key=publicKey){
 if(buffer.length<=384||buffer.length>12000000||!crypto.verify('sha256',buffer.subarray(384),key,buffer.subarray(0,384)))throw Error('Untrusted release');
 let {game,version,build}=JSON.parse(zlib.gunzipSync(buffer.subarray(384),{maxOutputLength:24000000}));
 const hash=crypto.createHash('sha256').update(buffer).digest('hex').toUpperCase();
 if(build===10002&&version==='1.0.1'&&hash==='EB63FF71367B2FED6A127E109BE61456A0CADCE86B28A32C292EDB063B54007F'){
  const original=fs.readFileSync('index.html','utf8').replace(/\r\n/g,'\n');
  if(crypto.createHash('sha256').update(original).digest('hex')!=='82e18f0d2340ae204dc0703946465dd68af4f299fe55a9cf42afbcc534578642')throw Error('Unrecognized 1.0.1 touch template');
  game=original.replace(/const installation=\{version:[\s\S]*?(?=function validSave)/,"const installation=JSON.parse(parent.sync('info'));\n").replace("lastSave=(localStorage.getItem(SKEY)||null)","lastSave=(parent.sync('progress')||null)");
 }else if(!Number.isSafeInteger(build)||build<=10002||!/^\d+\.\d+\.\d+$/.test(version)||!game.includes('const fingers=')||!game.includes("const SKEY='boxville2'")||game.includes('Cratehaven DEV'))throw Error('Expected a stable touch-enabled game newer than 1.0.1');
 const runtime=mobileRuntime.toString();
 const init='const installation='+JSON.stringify({build,hash,version:version+' · Touch'})+';\n'+runtime.slice(runtime.indexOf('{')+1,runtime.lastIndexOf('}'))+'\n';
 const html=game.replace(/const installation=JSON.parse\(parent.sync\('info'\)\);[\s\S]*?(?=function validSave)/,()=>init)
 .replace("lastSave=(parent.sync('progress')||null)","lastSave=checkpoint()")
 .replaceAll("parent.sync('progress')","localStorage.getItem(SKEY)")
 .replace("const mobile=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0;","const mobile=true;")
 .replace("card(box,'Export save'", "if(!saveLocked&&localStorage.getItem(SKEY+'.beforeUpdate'))card(box,'Export pre-update backup','Download older progress',()=>download('cratehaven-before-update.json',localStorage.getItem(SKEY+'.beforeUpdate'),'application/json'));\n card(box,'Export save'")
 .replace("Both players should return to the launcher and check for updates.","Refresh this page and check for updates on Windows.")
 .replace('Cratehaven Siege</title>','Cratehaven Siege · Touch</title>');
 for(const part of [hash,'lastSave=checkpoint()','Export pre-update backup','const mobile=true;',"'build:'+installation.hash","localStorage.setItem(SKEY,data)"])if(!html.includes(part))throw Error('Adapter needs review: '+part);
 if(html.includes('parent.sync('))throw Error('Windows dependency remains');
 return {html,manifest:{version,build,hash}};
}
if(require.main===module){
 const result=render(fs.readFileSync('Cratehaven.ch'));
 new (require('node:vm').Script)(result.html.slice(result.html.lastIndexOf("(async()=>{\n'use strict';"),result.html.lastIndexOf('</script>')));
 fs.mkdirSync('site',{recursive:true});
 fs.cpSync('watch','site',{recursive:true});
 fs.writeFileSync('site/play.html',result.html);
 fs.writeFileSync('site/version.json',JSON.stringify(result.manifest));
 console.log('Generated touch edition',result.manifest);
}
module.exports={render,mobileRuntime};
