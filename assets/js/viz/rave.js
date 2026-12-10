// Seed: rave poster — Abstract 90s acid-house kinetic starburst & duotone slices
export const make = ({ gl, mkProg, mkSDF, PRE }) => {
  const prog = mkProg(PRE + `
uniform sampler2D W;
float sw(vec2 q){
  vec2 b=abs(q)-1.3;
  return (texture2D(W,clamp(q*vec2(.3846,-.3846)+.5,0.,1.)).r-.5)*1.625+length(max(b,0.));
}
void main(){
  vec2 uv=(2.*gl_FragCoord.xy-R)/min(R.x,R.y);
  // Two focal nodes aligned roughly with the S-logo's two circular dots
  vec2 n1=vec2(-.37,-.27);
  vec2 n2=vec2(.37,.27);
  float a1=atan(uv.y-n1.y,uv.x-n1.x);
  float a2=atan(uv.y-n2.y,uv.x-n2.x);
  float r1=length(uv-n1);
  float r2=length(uv-n2);

  // Aggressive warped radial rays + concentric shockwaves
  float rays=step(.5,fract((a1+a2)*3.5/6.28318+T*.12+.18*sin(r1*6.-T*1.4)));
  float rings=step(.5,fract(min(r1,r2)*5.5-T*.55));
  float bgPat=abs(rays-rings);

  // Diagonal flyer slice warp
  vec2 suv=uv+vec2(.02*sin(uv.y*14.+T*2.4),0.)*step(.5,fract(uv.y*4.-T*.3));
  float d=sw(suv*1.55);
  float inside=smoothstep(.008,-.008,d);
  float outline=smoothstep(.05,.042,abs(d))-inside;

  // Acid palette: pitch black, acid lime, electric magenta, ultraviolet
  vec3 black=vec3(.04,.02,.06);
  vec3 lime=vec3(.78,1.,.08);
  vec3 magenta=vec3(1.,.08,.58);
  vec3 violet=vec3(.32,.08,.95);

  vec3 bg=mix(black,violet,rays*.85);
  bg=mix(bg,magenta,bgPat*.65*smoothstep(1.3,.2,min(r1,r2)));

  // Inside S-logo: high-contrast acid-lime diagonal stripes
  float stripe=step(.5,fract((uv.x-uv.y)*9.+T*.7));
  vec3 fg=mix(black,lime,stripe);

  vec3 col=mix(bg,fg,inside);
  // Brutalist solid lime/white shock outline around the S-logo
  col=mix(col,lime,clamp(outline,0.,1.));
  // Subtle halftone screen punch for print-flyer grit
  float grit=step(.25,fract(gl_FragCoord.x*.35)*fract(gl_FragCoord.y*.35));
  col*=.92+.08*grit;

  gl_FragColor=vec4(col,1.);
}`);
  gl.useProgram(prog);
  mkSDF(2, 160);
  return {
    pixel: 1,
    staticT: 2.2,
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
