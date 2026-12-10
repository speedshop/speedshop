// Seed: MS-DOS — Abstract EGA 16-color attribute cell & shade-block density field
export const make = ({ gl, mkProg, PRE, MARCH }) => {
  const prog = mkProg(PRE + `
float mp(vec3 p){
  vec3 q=p;
  q.xz*=rt(T*.35-.4);
  return lg(q);
}` + MARCH + `
// EGA hardware palette subset (deep blue, cyan, bright cyan, amber, magenta, white, black)
vec3 ega(float idx){
  if(idx<.5) return vec3(0.,0.,.12);
  if(idx<1.5) return vec3(0.,0.,.67);
  if(idx<2.5) return vec3(0.,.67,.67);
  if(idx<3.5) return vec3(.33,1.,1.);
  if(idx<4.5) return vec3(.67,0.,.67);
  if(idx<5.5) return vec3(1.,.67,0.);
  return vec3(1.,1.,1.);
}
// Procedural 4x6 DOS shade-block glyph (empty, light ░, med ▒, dark ▓, box, solid █)
float glyph(vec2 c, float level){
  vec2 p=floor(c*vec2(4.,6.));
  if(level<.15) return 0.;
  if(level<.35) return step(.5,mod(p.x+p.y*2.,4.)<.5?1.:0.)*step(.5,mod(p.y,2.)<.5?1.:0.);
  if(level<.55) return mod(p.x+p.y,2.);
  if(level<.78) return 1.-step(.5,mod(p.x+p.y*2.,4.)<.5?1.:0.)*step(.5,mod(p.y,2.)<.5?1.:0.);
  if(level<.92) return step(.5,p.x)*step(p.x,2.5)*step(.5,p.y)*step(p.y,4.5);
  return 1.;
}
void main(){
  vec2 cellSz=vec2(4.,6.);
  vec2 cell=floor(gl_FragCoord.xy/cellSz);
  vec2 sub=fract(gl_FragCoord.xy/cellSz);
  vec2 center=(cell+.5)*cellSz;
  vec2 uv=(2.*center-R)/min(R.x,R.y);

  vec3 ro=vec3(0.,0.,2.85);
  vec3 rd=normalize(vec3(uv,-1.8));
  float b=dot(ro,rd);
  float t=b*b-dot(ro,ro)+3.8>0.?mh(ro,rd,7.):-1.;

  vec3 bgCol=ega(0.);
  vec3 fgCol=ega(1.);
  float lum=0.;
  if(t>0.){
    vec3 p=ro+rd*t;
    vec3 n=nm(p);
    float ndl=max(0.,dot(n,normalize(vec3(.5,.7,.6))));
    float rim=pow(1.-max(0.,dot(n,-rd)),2.);
    lum=clamp(.28+ndl*.65+rim*.35,0.,1.);
    // Horizontal EGA attribute bands across the logo
    float band=mod(floor(cell.y/3.+T*1.2),3.);
    fgCol=band<.5?ega(3.):(band<1.5?ega(6.):ega(5.));
    bgCol=band<.5?ega(1.):(band<1.5?ega(2.):ega(4.));
  }else{
    // Abstract concentric DOS box-frame wave field
    float r=length(uv);
    float d=mix(sd2(uv*1.12),r*.85,smoothstep(.2,1.,r));
    float w=.5+.5*sin(d*14.-T*2.2+cell.x*.15);
    float ring=smoothstep(.15,.85,w)*(.55+.45*exp(-max(0.,d)*1.1));
    lum=ring*.52;
    fgCol=mod(floor(d*6.-T),2.)<.5?ega(2.):ega(1.);
    bgCol=ega(0.);
  }
  // Subtle CRT scanline inside each character cell
  float mask=glyph(sub,lum);
  vec3 col=mix(bgCol,fgCol,mask);
  col*=.9+.1*sin(gl_FragCoord.y*3.14159);
  gl_FragColor=vec4(col,1.);
}`);
  gl.useProgram(prog);
  return {
    staticT: 0.25,
    resize(W, H) {
      gl.uniform2f(prog.u.R, W, H);
      gl.uniform1i(prog.u.D, 0);
    },
    draw(t) {
      gl.uniform1f(prog.u.T, t);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
};
