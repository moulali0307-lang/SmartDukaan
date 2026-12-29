import React from 'react';
import {createRoot} from 'react-dom/client';
import BarcodeScanner from '../src/components/scanner/BarcodeScanner';

const resultPath='/__mb_pos_result/'+new URLSearchParams(location.search).get('nonce');
const log:string[]=[];
const root=createRoot(document.getElementById('root')!);
const codes:string[]=[];
const streams:MediaStream[]=[];
const delay=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
async function until(check:()=>boolean,label:string){
  for(let i=0;i<160;i++){if(check())return;await delay(50)}
  throw Error(label+' timed out');
}
// EAN-13 4006381333931, including the quiet zones. ZXing decodes the actual video.
const canvas=document.createElement('canvas');
canvas.width=640;canvas.height=360;
const ctx=canvas.getContext('2d')!;
const left=['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
const inverse=(s:string)=>[...s].map(bit=>bit==='0'?'1':'0').join('');
const bits='101'+[...'006381'].map((d,i)=>'LGLLGG'[i]==='L'?left[+d]:[...inverse(left[+d])].reverse().join('')).join('')+
  '01010'+[...'333931'].map(d=>inverse(left[+d])).join('')+'101';
function draw(){
  ctx.fillStyle='white';ctx.fillRect(0,0,640,360);
  ctx.fillStyle='black';
  [...bits].forEach((bit,i)=>{if(bit==='1')ctx.fillRect(82+5*i,60,5,240)});
}
let attempts=0;
const constraints:MediaStreamConstraints[]=[];
const camera=async(c:MediaStreamConstraints)=>{
  constraints.push(c);
  if(++attempts===1)throw new DOMException('Denied','NotAllowedError');
  if(attempts===2)throw new DOMException('No camera','NotFoundError');
  draw();
  const stream=canvas.captureStream(15);
  streams.push(stream);
  return stream;
};
const timer=setInterval(draw,60);
try{
  const streamType=window.MediaStream;
  Object.defineProperty(window,'MediaStream',{configurable:true,value:undefined});
  Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:undefined});
  root.render(<BarcodeScanner onClose={()=>{}} onScan={value=>{codes.push(value)}}/>);
  await until(()=>document.body.innerText.includes('Camera is unavailable'),'unsupported camera');
  Object.defineProperty(window,'MediaStream',{configurable:true,value:streamType});
  Object.defineProperty(navigator.mediaDevices,'getUserMedia',{configurable:true,value:camera});
  log.push('PASS missing camera API fallback');
  document.querySelector<HTMLButtonElement>('.sd-scanner-error button')!.click();
  for(const message of ['Camera permission denied','No camera found']){
    await until(()=>document.body.innerText.includes(message),message);
    log.push('PASS '+message+' and retry');
    document.querySelector<HTMLButtonElement>('.sd-scanner-error button')!.click();
  }
  await until(()=>codes.length>0,'EAN-13');
  await delay(400);
  if(codes.length!==1||codes[0]!=='4006381333931')throw Error('invalid barcode callback');
  if(!constraints.every(c=>c.audio===false&&!!c.video))throw Error('invalid media constraints');
  root.unmount();
  await until(()=>streams.every(stream=>!stream.active),'camera release');
  log.push('PASS camera-only request, EAN-13, single scan and track release');
  await fetch(resultPath,{method:'POST',body:JSON.stringify({ok:true,log})});
}catch(error){
  await fetch(resultPath,{method:'POST',body:JSON.stringify({ok:false,log,error:String(error)})});
}finally{clearInterval(timer);streams.forEach(s=>s.getTracks().forEach(t=>t.stop()))}
