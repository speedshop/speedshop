// Seed: living-ascii tunnel — CFD aerodynamic wind-tunnel simulation with rainbow velocity field
export const make = ({ gl, mkProg, mkSDF, PRE }) => {
  const prog = mkProg(PRE + `
uniform sampler2D W;
float sw(vec2 q){
  vec2 b=abs(q)-1.3;
  return (texture2D(W,clamp(q*vec2(.3846,-.3846)+.5,0.,1.)).r-.5)*1.625+length(max(b,0.));
}
float n2(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(
    mix(hs(i),hs(i+vec2(1.,0.)),f.x),
    mix(hs(i+vec2(0.,1.)),hs(i+vec2(1.,1.)),f.x),
    f.y);
}
float fbm(vec2 p){
  return .55*n2(p)+.30*n2(p*2.13+vec2(17.1,9.3))+.15*n2(p*4.41+vec2(5.7,23.9));
}
// Standard CFD rainbow colormap (deep blue -> cyan -> green -> yellow -> red)
vec3 cfd(float x){
  float t=clamp(x,0.,1.);
  vec3 c0=vec3(.06,.16,.68);
  vec3 c1=vec3(.02,.72,.94);
  vec3 c2=vec3(.18,.88,.34);
  vec3 c3=vec3(1.,.84,.08);
  vec3 c4=vec3(.96,.16,.08);
  if(t<.25) return mix(c0,c1,t*4.);
  if(t<.50) return mix(c1,c2,(t-.25)*4.);
  if(t<.75) return mix(c2,c3,(t-.50)*4.);
  return mix(c3,c4,(t-.75)*4.);
}
// living-ascii 5x7 directional stroke glyph (8 angles x 4 weights inside 4x6 box)
float stroke(vec2 sub, float theta, float weight){
  if(sub.x>=4.||sub.y<1.) return 0.;
  float q=floor(mod(theta,3.14159265)/(3.14159265/8.)+.5)*(3.14159265/8.);
  vec2 d=vec2(cos(q),sin(q));
  vec2 p=sub-vec2(1.5,3.5);
  float along=abs(dot(p,d));
  float across=abs(-p.x*d.y+p.y*d.x);
  if(weight<.14) return 0.;
  if(weight<.36) return step(across,.48)*step(along,1.55);
  if(weight<.60) return step(across,.55)*step(along,2.8);
  if(weight<.82) return step(across,.92)*step(along,3.1);
  return step(across,1.35)*step(along,3.3);
}
void main(){
  vec2 cellSz=vec2(5.,7.);
  vec2 cell=floor(gl_FragCoord.xy/cellSz);
  vec2 sub=floor(mod(gl_FragCoord.xy,cellSz));
  vec2 uv=(2.*(cell+.5)*cellSz-R)/min(R.x,R.y);

  float d=sw(uv*1.48);
  float e=.03;
  vec2 grad=normalize(vec2(
    sw((uv+vec2(e,0.))*1.48)-sw((uv-vec2(e,0.))*1.48),
    sw((uv+vec2(0.,e))*1.48)-sw((uv-vec2(0.,e))*1.48)
  )+1e-4);

  // Potential-flow deflection around S-logo airfoil
  float near=exp(-max(0.,d)*2.5);
  vec2 flow=vec2(1.,0.);
  float stag=max(0.,-dot(flow,grad))*near;
  float tang=abs(grad.y)*near;
  flow-=grad*dot(flow,grad)*near*1.35;

  // Downstream Karman vortex street behind the S-logo (uv.x > 0)
  float wakeX=smoothstep(-.05,.55,uv.x)*exp(-max(0.,uv.x-.3)*.42);
  float wakeY=exp(-abs(uv.y)*1.25);
  float wakeEnv=wakeX*wakeY;
  float kPhase=uv.x*5.4-T*4.0;
  flow.y+=wakeEnv*.62*sin(kPhase+uv.y*1.4);
  flow.x-=wakeEnv*.28*(.5+.5*cos(kPhase*2.));

  // Organic multi-octave advected turbulence in the incoming air (no obvious repeating stripes)
  vec2 adv=vec2(uv.x*1.6-T*1.35,uv.y*2.4);
  float turb1=fbm(adv);
  float turb2=fbm(vec2(uv.x*3.1-T*2.2,uv.y*4.8)+vec2(11.4,4.2));
  flow.y+=(turb1-.5)*.28+(turb2-.5)*.14;

  // CFD velocity magnitude mapped to rainbow spectrum
  float shoulder=pow(tang,1.1);
  float trail=smoothstep(-.1,.55,uv.x)*exp(-abs(abs(uv.y)-.42)*3.0)*exp(-max(0.,uv.x-.3)*.52);
  float vel=.28
    +.68*shoulder
    -.30*stag
    +.36*trail*(.6+.4*sin(kPhase+uv.y*2.2))
    +.20*wakeEnv*(.5+.5*sin(kPhase))
    -.16*wakeX*exp(-abs(uv.y)*3.8)
    +(turb1-.5)*.26
    +(turb2-.5)*.12;
  float vNorm=clamp(vel,0.,1.);

  float theta=atan(flow.y,flow.x);
  float inside=step(d,0.);
  float rim=step(abs(d),.032);

  // Advected turbulent smoke wisps flowing around the airfoil
  float streamY=uv.y-.24*grad.y*near-.11*wakeEnv*sin(kPhase);
  float smoke=fbm(vec2(uv.x*1.8-T*1.85,streamY*6.5));
  float fine=n2(vec2(uv.x*5.2-T*3.1,streamY*11.0+turb1*2.4));

  float weight=inside>.5
    ? (.55+.25*step(.5,fract((uv.x-uv.y)*5.5)))
    : clamp(.16+.46*smoke+.24*fine+.24*vNorm,0.,1.);
  if(inside>.5) theta=2.356;

  float mask=stroke(sub,theta,weight);
  vec3 bg=vec3(.018,.021,.028);
  vec3 fieldCol=cfd(vNorm);
  // Keep ambient air dark & desaturated; concentrate CFD rainbow in the airfoil boundary layer & wake
  float aero=clamp(near*1.25+trail*.95+wakeEnv*.85,0.,1.);
  vec3 airCol=mix(vec3(.18,.21,.26),vec3(.36,.40,.47),clamp(smoke*.65+fine*.35,0.,1.));
  vec3 cellBg=mix(bg,fieldCol,aero*(.10+.14*near+.06*trail));
  vec3 fg=mix(airCol,mix(fieldCol,vec3(1.),clamp(smoke*.22+shoulder*.24,0.,1.)),smoothstep(.08,.75,aero));

  if(inside>.5){
    // Solid matte wind-tunnel test model with crisp white structural hatching
    cellBg=vec3(.07,.08,.10);
    fg=vec3(.78,.82,.88);
  }
  if(rim>.5){
    fg=vec3(.96,.98,1.);
    mask=max(mask,step(sub.x,3.5)*step(1.,sub.y)*.9);
  }
  gl_FragColor=vec4(mix(cellBg,fg,mask),1.);
}`);
  gl.useProgram(prog);
  mkSDF(2, 160);
  return {
    pixel: 1,
    staticT: 1.2,
    resize(W, H) {
      gl.uniform2f(prog.u.R, W, H);
      gl.uniform1i(prog.u.D, 0);
      gl.uniform1i(prog.u.W, 2);
    },
    draw(t) {
      gl.uniform1f(prog.u.T, t);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
  };
};
