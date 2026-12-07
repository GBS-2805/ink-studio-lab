import{r as l,j as q}from"./WakeSlider-BJsD2Vhc.js";const Y=()=>typeof window<"u"&&!!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,j="data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20800%20800%22%20width%3D%22800%22%20height%3D%22800%22%20preserveAspectRatio%3D%22xMidYMid%20slice%22%3E%0A%3Cdefs%3E%3ClinearGradient%20id%3D%22s%22%20x1%3D%220%22%20y1%3D%220%22%20x2%3D%220%22%20y2%3D%221%22%3E%3Cstop%20offset%3D%220%22%20stop-color%3D%22rgb%28236%2C236%2C238%29%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22rgb%28178%2C178%2C180%29%22%2F%3E%3C%2FlinearGradient%3E%3C%2Fdefs%3E%0A%3Crect%20width%3D%22800%22%20height%3D%22800%22%20fill%3D%22url%28%23s%29%22%2F%3E%0A%3Ccircle%20cx%3D%22268%22%20cy%3D%22216%22%20r%3D%2272%22%20fill%3D%22rgb%28246%2C246%2C248%29%22%2F%3E%0A%3Cpath%20d%3D%22M0%2C800%20L0%2C503.7%20L100%2C461.7%20L200%2C424.0%20L300%2C461.1%20L400%2C503.6%20L500%2C472.1%20L600%2C425.4%20L700%2C450.8%20L800%2C500.8%20L800%2C800%20Z%22%20fill%3D%22rgb%28156%2C156%2C158%29%22%2F%3E%0A%3Cpath%20d%3D%22M0%2C800%20L0%2C606.1%20L100%2C599.8%20L200%2C568.5%20L300%2C545.1%20L400%2C554.1%20L500%2C586.1%20L600%2C607.5%20L700%2C595.8%20L800%2C563.4%20L800%2C800%20Z%22%20fill%3D%22rgb%28116%2C116%2C118%29%22%2F%3E%0A%3Cpath%20d%3D%22M0%2C800%20L0%2C694.1%20L100%2C711.8%20L200%2C688.4%20L300%2C664.3%20L400%2C681.2%20L500%2C709.9%20L600%2C700.7%20L700%2C669.6%20L800%2C670.3%20L800%2C800%20Z%22%20fill%3D%22rgb%2879%2C79%2C81%29%22%2F%3E%0A%3C%2Fsvg%3E",X=440,N=90,f=X+N*2,L=f,O=20,H=`
attribute vec2 pos;
varying vec2 vUv;
void main() {
  vUv = vec2(pos.x * 0.5 + 0.5, 0.5 - pos.y * 0.5);
  gl_Position = vec4(pos, 0.0, 1.0);
}`,V=`
precision highp float;
uniform sampler2D tex;
uniform vec2 res;
uniform vec2 c;
uniform vec2 b;
uniform float r;
uniform float bend;
uniform float fringe;
uniform float dark;
varying vec2 vUv;

float sdf(vec2 p) {
  vec2 q = abs(p - c) - b + vec2(r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

/* premultiplied: the margin round the picture is transparent,
   so the real card shows through it and the glass over it bends
   nothing — only its light and its shadow are left */
vec4 read(vec2 p) {
  return texture2D(tex, clamp(p / res, 0.0, 1.0));
}

void main() {
  vec2 p = vUv * res;
  float d = sdf(p);
  vec4 col = read(p);

  /* what it casts: soft, a little below. It darkens the picture
     where there is one and is a shadow of its own where there
     is not. */
  float ds = sdf(p - vec2(0.0, 9.0));
  float sh = (1.0 - smoothstep(-8.0, 26.0, ds)) * mix(0.14, 0.3, dark);
  if (d > 0.0) col = vec4(col.rgb * (1.0 - sh), col.a) + vec4(0.0, 0.0, 0.0, sh * (1.0 - col.a));

  if (d < 1.0) {
    float e = 1.5;
    vec2 n = normalize(vec2(
      sdf(p + vec2(e, 0.0)) - sdf(p - vec2(e, 0.0)),
      sdf(p + vec2(0.0, e)) - sdf(p - vec2(0.0, e))
    ) + 1e-5);
    /* the bending band scales with the ball, so a big one is
       still a lens and a small one is not all rim */
    float bevel = min(b.y, max(22.0, b.y * 0.36));
    /* 0 at the rim, 1 once past the bevel */
    float t = clamp(-d / bevel, 0.0, 1.0);
    float edge = pow(1.0 - t, 2.4);

    vec2 mag = c + (p - c) / 1.1;
    vec2 off = n * edge * bevel * 1.1 * bend;
    vec2 q = mag + off;
    vec4 mid = read(q);
    vec4 g = vec4(read(q + off * fringe).r, mid.g, read(q - off * fringe).b, mid.a);

    /* the light: a thin lit band just inside the edge, bright
       where it faces up-left, a weaker catch on the far side
       where light has come through and out again */
    vec2 L = normalize(vec2(-0.55, -0.85));
    float rim = smoothstep(0.0, 1.6, -d) * (1.0 - smoothstep(1.6, 4.5, -d));
    float lit = max(dot(n, L), 0.0);
    float far = max(dot(n, -L), 0.0);
    g.rgb *= mix(1.03, 1.08, dark);
    /* light is added as light: colour and coverage together, so
       it shows on the card as well as on the picture */
    float light = rim * (0.18 + 0.75 * lit) + rim * far * 0.22 + edge * mix(0.05, 0.08, dark);
    g += vec4(vec3(light), light);
    g = clamp(g, 0.0, 1.0);

    float a = 1.0 - smoothstep(-0.6, 0.6, d);
    col = mix(col, g, a);
  }
  gl_FragColor = col;
}`,m=(a,u,i)=>Math.min(i,Math.max(u,a));function Z(){const a=()=>document.documentElement.dataset.theme==="dark",[u,i]=l.useState(a);return l.useEffect(()=>{const g=new MutationObserver(()=>i(a()));return g.observe(document.documentElement,{attributes:!0,attributeFilter:["data-theme"]}),()=>g.disconnect()},[]),u}function K(a){const u=(g,b)=>{const p=a.createShader(g);return a.shaderSource(p,b),a.compileShader(p),p},i=a.createProgram();return a.attachShader(i,u(a.VERTEX_SHADER,H)),a.attachShader(i,u(a.FRAGMENT_SHADER,V)),a.linkProgram(i),a.getProgramParameter(i,a.LINK_STATUS)?i:null}function J({size:a=180,bend:u=60,fringe:i=30,corner:g=O}={}){const b=Z(),p=Y(),R=l.useRef(null),y=l.useRef(null),P=l.useRef(null),w=l.useRef(0),D=l.useRef({x:f*.6,y:L*.42,vx:0,vy:0,tx:f*.6,ty:L*.42}),x=l.useRef(null),F=l.useRef({size:a,bend:u,fringe:i,dark:b});F.current={size:a,bend:u,fringe:i,dark:b};const M=()=>{const r=y.current,n=R.current;if(!r||!n)return;const{g:t,prog:o}=r,e=n.width/f,s=D.current,{size:h,bend:d,fringe:T,dark:_}=F.current,C=Math.hypot(s.vx,s.vy),c=p?0:Math.min(.14,C*.012),E=C>.01?Math.abs(s.vx)/C:1,I=m(h,100,280)/2,G=I*(1+c*E-c*.5*(1-E)),S=I*(1+c*(1-E)-c*.5*E);t.viewport(0,0,n.width,n.height),t.useProgram(o);const v=W=>t.getUniformLocation(o,W);t.uniform2f(v("res"),n.width,n.height),t.uniform2f(v("c"),s.x*e,s.y*e),t.uniform2f(v("b"),G*e,S*e),t.uniform1f(v("r"),Math.min(G,S)*e),t.uniform1f(v("bend"),m(d,0,100)/100),t.uniform1f(v("fringe"),m(T,0,40)/100),t.uniform1f(v("dark"),_?1:0),t.drawArrays(t.TRIANGLE_STRIP,0,4)},A=()=>{if(w.current)return;let r=0;const n=t=>{const o=r?m((t-r)/16.67,0,2.5):1;r=t;const e=D.current;if(p)e.x=e.tx,e.y=e.ty,e.vx=0,e.vy=0;else{const d=Math.pow(.66,o);e.vx=(e.vx+(e.tx-e.x)*.22*o)*d,e.vy=(e.vy+(e.ty-e.y)*.22*o)*d,e.x+=e.vx*o,e.y+=e.vy*o}M();const s=Math.abs(e.tx-e.x)>.05||Math.abs(e.ty-e.y)>.05||Math.abs(e.vx)>.05||Math.abs(e.vy)>.05||x.current;w.current=s?requestAnimationFrame(n):0};w.current=requestAnimationFrame(n)},B=async()=>{const r=R.current,n=y.current;if(!r||!n)return;const t=P.current??(P.current=document.createElement("canvas"));t.width=r.width,t.height=r.height;const o=t.getContext("2d"),e=r.width/f;o.clearRect(0,0,t.width,t.height);const s=new Image;s.src=j,await s.decode().catch(()=>{});const h=N*e,d=X*e,T=Math.max(d/s.width,d/s.height),_=s.width*T,C=s.height*T;o.save(),o.beginPath(),o.roundRect(h,h,d,d,m(g,0,60)*e),o.clip(),o.drawImage(s,h+(d-_)/2,h+(d-C)/2,_,C),o.restore();const{g:c,tex:E}=n;c.bindTexture(c.TEXTURE_2D,E),c.pixelStorei(c.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!0),c.texImage2D(c.TEXTURE_2D,0,c.RGBA,c.RGBA,c.UNSIGNED_BYTE,t),M()};l.useEffect(()=>{const r=R.current;if(!r)return;const n=Math.min(2,window.devicePixelRatio||1);r.width=Math.round(f*n),r.height=Math.round(L*n);const t=r.getContext("webgl",{antialias:!0,premultipliedAlpha:!0,alpha:!0});if(!t)return;const o=K(t);if(!o)return;const e=t.createBuffer();t.bindBuffer(t.ARRAY_BUFFER,e),t.bufferData(t.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),t.STATIC_DRAW);const s=t.getAttribLocation(o,"pos");t.enableVertexAttribArray(s),t.vertexAttribPointer(s,2,t.FLOAT,!1,0,0);const h=t.createTexture();return t.bindTexture(t.TEXTURE_2D,h),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MAG_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),y.current={g:t,prog:o,tex:h},()=>{cancelAnimationFrame(w.current),w.current=0,y.current=null}},[]),l.useEffect(()=>{B()},[b,g]),l.useEffect(()=>{M()},[a,u,i]);const k=r=>{const n=r.currentTarget.getBoundingClientRect(),t=n.width/f;return{x:(r.clientX-n.left)/t,y:(r.clientY-n.top)/t}},U=r=>{const n=D.current;return Math.hypot(r.x-n.x,r.y-n.y)<=m(a,100,280)/2+4};return q.jsx("div",{className:"lqg",children:q.jsx("canvas",{ref:R,className:"lqg-canvas",style:{width:f,height:L},"aria-label":"A ball of glass over a photograph. Drag it.",role:"img",onPointerDown:r=>{const n=k(r);if(!U(n))return;const t=D.current;x.current={dx:n.x-t.x,dy:n.y-t.y};try{r.currentTarget.setPointerCapture(r.pointerId)}catch{}A()},onPointerMove:r=>{const n=k(r),t=x.current;if(r.currentTarget.dataset.over=U(n)||t?"true":"false",!t)return;const o=D.current;o.tx=m(n.x-t.dx,0,f),o.ty=m(n.y-t.dy,0,L),A()},onPointerUp:()=>{x.current&&(x.current=null,A())},onPointerCancel:()=>{x.current=null,A()}})})}export{J as LiquidGlass};
