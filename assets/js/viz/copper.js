// Seed: demoscene — Amiga copper-bar raster bands & liquid-chrome 3D S-logo
export const make = ({ gl, mkProg, PRE, MARCH }) => {
  const prog = mkProg(PRE + `
float mp(vec3 p){
  vec3 q=p;
  q.xz*=rt(T*.42+.35);
  q.xy*=rt(.12*sin(T*.6));
  q.x+=.06*sin(q.y*4.5+T*2.1);
  return lg(q);
}` + MARCH + `
vec3 copper(float y){
  vec3 a=vec3(.08,.06,.16);
  vec3 b=vec3(.55,.45,.55);
  vec3 c=vec3(1.,1.,1.);
  vec3 d=vec3(.0,.28,.58);
  return a+b*cos(6.28318*(c*y+d));
}
void main(){
  vec2 uv=(2.*gl_FragCoord.xy-R)/min(R.x,R.y);
  float scan=floor(gl_FragCoord.y/2.)*2./R.y;
  // Background: layered raster copper bars with specular bands
  float bar1=exp(-pow(fract(scan*2.2+T*.09+.15*sin(uv.x*1.8+T*.5))-.5,2.)*55.);
  float bar2=exp(-pow(fract(scan*3.7-T*.13+.2*cos(uv.x*1.2-T*.4))-.5,2.)*70.);
  float bar3=exp(-pow(fract(scan*1.4+T*.05)-.5,2.)*35.);
  vec3 bg=vec3(.03,.03,.07);
  bg+=bar1*copper(scan*1.4+T*.15)*.95;
  bg+=bar2*copper(scan*2.1-T*.2+.33)*.75;
  bg+=bar3*vec3(.95,.35,.55)*.35;
  bg*=.84+.16*sin(gl_FragCoord.y*3.14159);

  vec3 ro=vec3(0.,0.,3.3);
  vec3 rd=normalize(vec3(uv,-1.85));
  float b=dot(ro,rd);
  float t=b*b-dot(ro,ro)+3.8>0.?mh(ro,rd,7.):-1.;
  vec3 col=bg;
  if(t>0.){
    vec3 p=ro+rd*t;
    vec3 n=nm(p);
    vec3 r=reflect(rd,n);
    float env=r.y*.8+.2*sin(r.x*6.+T*1.6);
    vec3 metal=copper(env*1.1+T*.22)*1.25;
    float spec=pow(max(0.,dot(r,normalize(vec3(.4,.7,.6)))),28.);
    float rim=pow(1.-max(0.,dot(n,-rd)),3.);
    col=metal*(.45+.55*max(0.,n.y*.5+.5))+vec3(1.,.95,.88)*spec*.9+vec3(.25,.95,1.)*rim*.7;
    // crisp raster band highlight across logo
    col+=vec3(1.)*step(.96,fract(p.y*2.5-T*.5))*.35;
  }
  gl_FragColor=vec4(col,1.);
}`);
  gl.useProgram(prog);
  return {
    staticT: 0.45,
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
