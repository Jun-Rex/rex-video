// Convert the unmodified Ferndale Studio 07 1K RGBE probe to log light levels.
// Run only to rebuild the constant in scene.mjs. No dependencies, no network.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
const hdr=fs.readFileSync(process.argv[2]);
if(createHash('sha256').update(hdr).digest('hex')!=='77807b818b4f0985abde94e203b2dc1586dad535ee294a0d0f1f0d4754d2e54d')
  throw Error('Use the source probe specified in SOURCES.json');
const header='-Y 512 +X 1024\n';
let i=hdr.indexOf(header)+header.length;
const row=Buffer.alloc(4096),light=new Float64Array(256*128);
for(let y=0;y<512;y++){
  if(hdr.readUInt32BE(i)!==0x02020400)throw Error('Unexpected scanline at '+y);
  i+=4;
  let k=0;
  while(k<4096){
    const code=hdr[i++];
    if(code>128)row.fill(hdr[i++],k,k+=code-128);
    else {hdr.copy(row,k,i,i+code); k+=code; i+=code;}
  }
  for(let x=0;x<1024;x++){
    const y709=.2126*row[x]+.7152*row[1024+x]+.0722*row[2048+x];
    light[(y>>2)*256+(x>>2)]+=y709*2**(row[3072+x]-136)/16;
  }
}
const sorted=light.slice().sort();
console.error('Probe percentiles', [0,.1,.25,.5,.75,.9,.95,.99,.999,1].map(q=>sorted[Math.round(q*(sorted.length-1))]));
const norm=sorted[16384];
const packed=Buffer.from(light.map(v=>Math.round(Math.max(0,Math.min(255,(Math.log2(Math.max(v/norm,1e-6))+9)*10)))));
console.log("const PROBE='"+packed.toString('base64')+"';");
