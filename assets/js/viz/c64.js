// Shared Commodore 64 (6502 + PAL VIC-II) runtime for Speedshop demoscene visualizations.
// Supports text mode, hires bitmap mode ($D011 bit 5), per-scanline $D016 Tech-Tech scroll,
// per-scanline $D020 border rasterbars, and per-scanline sprite multiplexing (8 hardware sprites).

const PAL=[0,0,0,255,255,255,137,64,54,122,191,199,138,70,174,104,169,65,62,49,162,208,220,113,144,95,37,92,71,0,187,119,109,85,85,85,128,128,128,172,234,136,124,112,218,171,171,171];

export function createC64(prg){
const ram=new Uint8Array(65536),cram=new Uint8Array(1024),vic=new Uint8Array(64);
const scr=new Uint8Array(320*200*3),brd=new Uint8Array(312*3);
let A=0,X=0,Y=0,S=253,P=36,PC=2064,ras=0;
const rd=(a)=>{
  a&=65535;
  if(a>=0xd000&&a<0xe000){
    if(a<0xd400){const r=a&63;return r===17?(vic[17]&127)|((ras>>1)&128):r===18?ras&255:vic[r];}
    return a>=0xd800&&a<0xdc00?cram[a&1023]:0;
  }
  return ram[a];
};
const wr=(a,v)=>{
  a&=65535;v&=255;
  if(a>=0xd000&&a<0xe000){if(a<0xd400)vic[a&63]=v;else if(a>=0xd800&&a<0xdc00)cram[a&1023]=v&15;}
  else ram[a]=v;
};
const r16=(a)=>rd(a)|(rd((a+1)&65535)<<8);
const ab=()=>{const a=r16(PC);PC=(PC+2)&65535;return a;};
const zn=(v)=>{v&=255;P=(P&0x7d)|(v?0:2)|(v&128);return v;};
const push=(v)=>{ram[256|S]=v&255;S=(S-1)&255;};
const pull=()=>{S=(S+1)&255;return ram[256|S];};
const adc=(v)=>{const t=A+v+(P&1);P=(P&0xbe)|(t>255?1:0)|(~(A^v)&(A^t)&128?64:0);A=zn(t);};
const cmp=(r,v)=>{const t=r-v;P=(P&0x7c)|(t>=0?1:0)|(t&255?0:2)|(t&128);};

const step=()=>{
  const op=rd(PC++);
  if((op&31)===16){
    const d=rd(PC++),f=[128,64,1,2][op>>6];
    if(!!(P&f)===!!((op>>5)&1)){PC=(PC+(d<128?d:d-256))&65535;return 3;}
    return 2;
  }
  const cc=op&3,bbb=(op>>2)&7,aaa=op>>5;
  if(cc===1){
    let a;
    if(bbb===0){const p=(rd(PC++)+X)&255;a=rd(p)|(rd((p+1)&255)<<8);}
    else if(bbb===1)a=rd(PC++);
    else if(bbb===2)a=PC++;
    else if(bbb===3)a=ab();
    else if(bbb===4){const p=rd(PC++);a=((rd(p)|(rd((p+1)&255)<<8))+Y)&65535;}
    else if(bbb===5)a=(rd(PC++)+X)&255;
    else if(bbb===6)a=(ab()+Y)&65535;
    else a=(ab()+X)&65535;
    if(aaa===4){wr(a,A);return bbb>4?5:4;}
    const v=rd(a);
    if(aaa===0)A=zn(A|v);else if(aaa===1)A=zn(A&v);else if(aaa===2)A=zn(A^v);
    else if(aaa===3)adc(v);else if(aaa===5)A=zn(v);else if(aaa===6)cmp(A,v);else adc(v^255);
    return bbb===2?2:bbb===1?3:4;
  }
  if(cc===2){
    if(op===0x8a){A=zn(X);return 2;}if(op===0x9a){S=X;return 2;}
    if(op===0xaa){X=zn(A);return 2;}if(op===0xba){X=zn(S);return 2;}
    if(op===0xca){X=zn(X-1);return 2;}if(op===0xea)return 2;
    const uy=aaa===4||aaa===5;
    const a=bbb===2?0:bbb===0?PC++:bbb===1?rd(PC++):bbb===3?ab():bbb===5?(rd(PC++)+(uy?Y:X))&255:(ab()+(uy?Y:X))&65535;
    if(aaa===4){wr(a,X);return 4;}
    if(aaa===5){X=zn(rd(a));return bbb?4:2;}
    let v=bbb===2?A:rd(a),c=P&1;
    if(aaa===0){P=(P&254)|(v>>7);v=zn(v<<1);}
    else if(aaa===1){P=(P&254)|(v>>7);v=zn((v<<1)|c);}
    else if(aaa===2){P=(P&254)|(v&1);v=zn(v>>1);}
    else if(aaa===3){P=(P&254)|(v&1);v=zn((v>>1)|(c<<7));}
    else if(aaa===6)v=zn(v-1);else if(aaa===7)v=zn(v+1);
    if(bbb===2)A=v;else wr(a,v);
    return bbb===2?2:6;
  }
  switch(op){
    case 0x20:{const a=ab();push((PC-1)>>8);push(PC-1);PC=a;return 6;}
    case 0x60:PC=((pull()|(pull()<<8))+1)&65535;return 6;
    case 0x40:P=(pull()&0xef)|32;PC=pull()|(pull()<<8);return 6;
    case 0x4c:PC=ab();return 3;
    case 0x6c:{const a=ab();PC=rd(a)|(rd((a&0xff00)|((a+1)&255))<<8);return 5;}
    case 0x48:push(A);return 3;case 0x68:A=zn(pull());return 4;
    case 0x08:push(P|48);return 3;case 0x28:P=(pull()&0xef)|32;return 4;
    case 0xa8:Y=zn(A);return 2;case 0x98:A=zn(Y);return 2;
    case 0xc8:Y=zn(Y+1);return 2;case 0x88:Y=zn(Y-1);return 2;case 0xe8:X=zn(X+1);return 2;
    case 0x18:P&=~1;return 2;case 0x38:P|=1;return 2;case 0x58:P&=~4;return 2;
    case 0x78:P|=4;return 2;case 0xd8:P&=~8;return 2;case 0xf8:P|=8;return 2;case 0xb8:P&=~64;return 2;
  }
  const a=bbb===0?PC++:bbb===1?rd(PC++):bbb===3?ab():bbb===5?(rd(PC++)+X)&255:(ab()+X)&65535;
  if(aaa===1){const v=rd(a);P=(P&0x3d)|(v&0xc0)|(A&v?0:2);return 4;}
  if(aaa===4){wr(a,Y);return 4;}
  if(aaa===5){Y=zn(rd(a));return bbb?4:2;}
  if(aaa===6){cmp(Y,rd(a));return 4;}
  if(aaa===7){cmp(X,rd(a));return 4;}
  return 2;
};

const renderLine=(y)=>{
  const bc=(vic[32]&15)*3;
  brd[y*3]=PAL[bc];brd[y*3+1]=PAL[bc+1];brd[y*3+2]=PAL[bc+2];
  if(y<51||y>=251)return;
  const sy=y-51,base=sy*960,scrB=((vic[24]>>4)&15)<<10,row=sy>>3,cy=sy&7;
  if(vic[17]&32){
    // Hires 320x200 bitmap mode ($D011 bit 5 = 1)
    const bmpB=(vic[24]&8)?0x2000:0;
    for(let col=0;col<40;col++){
      const cell=ram[scrB+row*40+col],fc=(cell>>4)*3,bgc=(cell&15)*3;
      const fr=PAL[fc],fg=PAL[fc+1],fb=PAL[fc+2],br0=PAL[bgc],bg0=PAL[bgc+1],bb0=PAL[bgc+2];
      const bits=ram[bmpB+row*320+col*8+cy];
      for(let b=0;b<8;b++){
        const o=base+(col*8+b)*3;
        if(bits&(128>>b)){scr[o]=fr;scr[o+1]=fg;scr[o+2]=fb;}
        else{scr[o]=br0;scr[o+1]=bg0;scr[o+2]=bb0;}
      }
    }
  }else{
    // Standard 40x25 character mode with $D016 X-scroll
    const bg=(vic[33]&15)*3,br0=PAL[bg],bg0=PAL[bg+1],bb0=PAL[bg+2];
    for(let x=0;x<960;x+=3){scr[base+x]=br0;scr[base+x+1]=bg0;scr[base+x+2]=bb0;}
    const chrB=((vic[24]>>1)&7)<<11,xscr=vic[22]&7;
    const minX=vic[22]&8?0:7,maxX=vic[22]&8?320:311;
    for(let col=0;col<40;col++){
      const bits=ram[chrB+(ram[scrB+row*40+col]<<3)+cy];
      if(!bits)continue;
      const fc=(cram[row*40+col]&15)*3,fr=PAL[fc],fg=PAL[fc+1],fb=PAL[fc+2];
      for(let b=0;b<8;b++)if(bits&(128>>b)){
        const px=col*8+xscr+b;
        if(px>=minX&&px<maxX){const o=base+px*3;scr[o]=fr;scr[o+1]=fg;scr[o+2]=fb;}
      }
    }
  }
  const en=vic[21];
  if(en)for(let s=7;s>=0;s--){
    if(!(en&(1<<s)))continue;
    const sy0=vic[s*2+1]-50,ey=(vic[23]>>s)&1,sh=ey?42:21;
    if(sy<sy0||sy>=sy0+sh)continue;
    const sx0=(vic[s*2]|(((vic[16]>>s)&1)<<8))-24,ex=(vic[29]>>s)&1;
    const ptr=(ram[scrB+1016+s]<<6)+(ey?(sy-sy0)>>1:sy-sy0)*3;
    const sc=(vic[39+s]&15)*3,sr=PAL[sc],sg=PAL[sc+1],sb=PAL[sc+2];
    for(let b=0;b<24;b++)if(ram[ptr+(b>>3)]&(128>>(b&7))){
      const px=sx0+(ex?b*2:b);
      for(let k=0;k<=ex;k++){const x=px+k;if(x>=0&&x<320){const o=base+x*3;scr[o]=sr;scr[o+1]=sg;scr[o+2]=sb;}}
    }
  }
};

const reset=()=>{
  ram.fill(0);cram.fill(0);vic.fill(0);
  const load=prg[0]|(prg[1]<<8);
  ram.set(prg.subarray(2),load);
  PC=2064;
  for(let i=load;i<load+24;i++)if(ram[i]===0x9e){
    let n=0;for(let j=i+1;ram[j]>=48&&ram[j]<=57;j++)n=n*10+(ram[j]-48);
    if(n)PC=n;break;
  }
  A=X=Y=0;S=253;P=36;ras=0;
};

const stepFrame=()=>{for(ras=0;ras<312;ras++){let cyc=63;while(cyc>0)cyc-=step();renderLine(ras);}};
reset();
return{reset,stepFrame,scr,brd};
}

export const makeC64=(prgB64,{staticT=1.6,fillBorder=false}={})=>({gl,mkProg,mkTex})=>{
  const bin=atob(prgB64),prg=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++)prg[i]=bin.charCodeAt(i);
  const c64=createC64(prg);
  let simFrame=0,stillDone=false;
  const sTex=mkTex(1,gl.NEAREST,gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,320,200,0,gl.RGB,gl.UNSIGNED_BYTE,c64.scr);
  const bTex=mkTex(2,gl.NEAREST,gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,1,312,0,gl.RGB,gl.UNSIGNED_BYTE,c64.brd);
  const prog=mkProg(`precision highp float;
uniform vec2 R;uniform sampler2D S;uniform sampler2D B;
float ref(float v,float hi,float b){
  if(v<0.)return b-abs(mod(-v,b*2.)-b);
  if(v>=hi)return hi-.01-(b-abs(mod(v-hi,b*2.)-b));
  return v;
}
void main(){
float m=min(R.x,R.y);
float s=min(R.x/320.,R.y/200.);
vec2 p=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y);
vec2 q=(p-R*.5)/s+vec2(160.,100.);
float py=mod(floor(q.y)+51.,312.);
vec3 c=${fillBorder
  ? 'texture2D(S,vec2(ref(q.x,320.,32.)/320.,ref(q.y,200.,32.)/200.)).rgb'
  : 'q.x>=0.&&q.x<320.&&q.y>=0.&&q.y<200.?texture2D(S,q/vec2(320.,200.)).rgb:texture2D(B,vec2(.5,(py+.5)/312.)).rgb'};
gl_FragColor=vec4(c*(.92+.08*sin(gl_FragCoord.y*3.14159+m*0.)),1.);}`);
  gl.useProgram(prog);
  const up=()=>{
    gl.activeTexture(gl.TEXTURE1);gl.bindTexture(gl.TEXTURE_2D,sTex);
    gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,320,200,gl.RGB,gl.UNSIGNED_BYTE,c64.scr);
    gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,bTex);
    gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,1,312,gl.RGB,gl.UNSIGNED_BYTE,c64.brd);
  };
  return{
    pixel:1,
    staticT:staticT,
    resize(W,H){gl.uniform2f(prog.u.R,W,H);gl.uniform1i(prog.u.S,1);gl.uniform1i(prog.u.B,2);},
    draw(t,still){
      if(still){
        if(!stillDone){c64.reset();for(let i=0,n=Math.max(1,Math.round(t*50));i<n;i++)c64.stepFrame();up();stillDone=true;}
      }else{
        const target=Math.floor(t*50)+1,steps=Math.min(3,Math.max(0,target-simFrame));
        if(steps>0){for(let i=0;i<steps;i++)c64.stepFrame();simFrame=target;up();}
      }
      gl.drawArrays(gl.TRIANGLES,0,3);
    },
  };
};
