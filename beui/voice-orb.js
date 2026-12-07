import{c as j}from"./chunk-MQDKBLNQ.js";import{k as X}from"./chunk-AN4M2NAZ.js";import{f as B,h as U,i as k,j as W,l as D,r as H}from"./chunk-WNS3QC3C.js";import"./chunk-AXSKGGUS.js";import"./chunk-YDYB6U2W.js";import{C as $}from"./chunk-6WQKYZOE.js";import{b as ne,c as Y}from"./chunk-SX3LT646.js";import{a as oe,b as S}from"./chunk-BWK6SBOP.js";import{c as w}from"./chunk-GINGPXMU.js";var ee=w(ne());var u=w(oe());var ie=`
attribute vec2 a_position;
void main() { gl_Position = vec4(a_position, 0.0, 1.0); }
`,ae=`
precision highp float;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_activity;
uniform vec3 u_base;
uniform vec3 u_light;
uniform vec3 u_dark;

float hash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float noise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x),
                 mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
                 mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) {
  return noise(p) * 0.57 + noise(p * 2.03 + 7.2) * 0.28 + noise(p * 4.07 + 3.1) * 0.15;
}
void main() {
  vec2 p = (gl_FragCoord.xy * 2.0 - u_resolution) / min(u_resolution.x, u_resolution.y);
  float t = u_time * 0.38;
  float angle = atan(p.y, p.x);
  float breath = sin(u_time * 1.4) * 0.008;
  float ripple = sin(angle * 3.0 + t * 2.1) * 0.55
               + sin(angle * 5.0 - t * 1.7) * 0.30
               + sin(angle * 2.0 + t) * 0.15;
  p /= 0.91 + breath + u_activity * 0.025
       + ripple * (0.004 + u_activity * 0.024);
  float r2 = dot(p, p);
  float aa = 3.0 / min(u_resolution.x, u_resolution.y);
  float alpha = 1.0 - smoothstep(1.0 - aa, 1.0, r2);
  if (alpha <= 0.0) { gl_FragColor = vec4(0.0); return; }
  vec3 normal = vec3(p, sqrt(max(0.0, 1.0 - r2)));
  vec3 flow = vec3(normal.xy * 1.65, normal.z * 1.4);
  flow.xy += vec2(sin(normal.y * 2.6 + t), cos(normal.x * 2.3 - t * 0.8))
             * (0.25 + u_activity * 0.22);
  vec3 warp = vec3(noise(flow + vec3(0.0, t, t * 0.3)),
                   noise(flow + vec3(4.7, -t * 0.7, t)),
                   noise(flow + vec3(t * 0.5, 9.2, -t))) - 0.5;
  float pigment = fbm(flow + warp * 1.4 + vec3(t * 0.3, -t * 0.2, t * 0.4));
  float fold = normal.x * 0.50 + normal.y * 0.32
             + sin(normal.y * 2.6 - t) * 0.30 + (pigment - 0.5) * 0.65;
  float shadow = smoothstep(-0.30, 0.42, fold);
  vec3 color = mix(u_dark, u_base, shadow);
  color = mix(color, u_light, smoothstep(0.40, 0.82, pigment) * 0.34);
  float diffuse = max(0.0, dot(normal, normalize(vec3(-0.4, 0.65, 1.0))));
  color *= 0.64 + 0.46 * diffuse;
  float shine = exp(-pow((fold + 0.06) * 8.0, 2.0)) * pow(normal.z, 0.65);
  float innerLight = exp(-pow((fold - 0.28) * 4.0, 2.0)) * normal.z;
  color = mix(color, u_light, innerLight * (0.18 + u_activity * 0.16));
  color = mix(color, mix(u_light, vec3(1.0), 0.55), shine * 0.78);
  float gleam = pow(max(0.0, dot(normal, normalize(vec3(-0.45, 0.55, 1.0)))), 24.0);
  color += gleam * 0.16;
  float rim = pow(1.0 - normal.z, 3.0);
  color = mix(color, u_light, rim * (0.36 + 0.25 * max(0.0, -normal.x)));
  float grain = hash(vec3(gl_FragCoord.xy, 1.0)) - 0.5;
  color += grain * 0.032;
  gl_FragColor = vec4(clamp(color, 0.0, 1.0), alpha);
}
`;function le(r){let l=/^#([\da-f])([\da-f])([\da-f])$/i.exec(r),d=l?`#${l[1]}${l[1]}${l[2]}${l[2]}${l[3]}${l[3]}`:r;if(!/^#[\da-f]{6}$/i.test(d))throw new Error("VoiceOrb colors must be #RGB or #RRGGBB hex colors.");let e=Number.parseInt(d.slice(1),16);return[(e>>16&255)/255,(e>>8&255)/255,(e&255)/255]}function K(r,l,d){let e=r.getContext("webgl",{alpha:!0,antialias:!1,premultipliedAlpha:!1,powerPreference:"low-power"});if(!e)throw new Error("WebGL is unavailable in this browser.");let v=!1,m=0,V=0,y=0,_=!0,L=!1,N=!1,i=null,c=null,O=[],s={},E=null,P={width:r.clientWidth,height:r.clientHeight},f=()=>{c&&e.deleteBuffer(c),i&&e.deleteProgram(i);for(let o of O)e.deleteShader(o);c=null,i=null,O=[]},h=()=>{let o=(g,A)=>{let b=e.createShader(g);if(!b)throw new Error("Could not allocate an orb shader.");if(O.push(b),e.shaderSource(b,A),e.compileShader(b),!e.getShaderParameter(b,e.COMPILE_STATUS))throw new Error(e.getShaderInfoLog(b)||"Could not compile the orb shader.");return b},a=o(e.VERTEX_SHADER,ie),G=o(e.FRAGMENT_SHADER,ae);if(i=e.createProgram(),!i)throw new Error("Could not allocate the orb program.");if(e.attachShader(i,a),e.attachShader(i,G),e.linkProgram(i),!e.getProgramParameter(i,e.LINK_STATUS))throw new Error(e.getProgramInfoLog(i)||"Could not link the orb program.");if(e.useProgram(i),c=e.createBuffer(),!c)throw new Error("Could not allocate the orb buffer.");e.bindBuffer(e.ARRAY_BUFFER,c),e.bufferData(e.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),e.STATIC_DRAW);let R=e.getAttribLocation(i,"a_position");e.enableVertexAttribArray(R),e.vertexAttribPointer(R,2,e.FLOAT,!1,0,0),s=Object.fromEntries(["u_resolution","u_time","u_activity","u_base","u_light","u_dark"].map(g=>[g,e.getUniformLocation(i,g)])),E=null},M=()=>{cancelAnimationFrame(m),m=0,y=0},x=o=>{if(m=0,v||L||!_||document.hidden){y=0;return}try{let a=l();a.animated&&y&&(V+=Math.min(.05,(o-y)/1e3)*a.speed*(1+a.activity*.6)),y=a.animated?o:0;let G=Math.min(window.devicePixelRatio||1,2),R=Math.max(1,Math.round(P.width*G)),g=Math.max(1,Math.round(P.height*G));if((r.width!==R||r.height!==g)&&(r.width=R,r.height=g),e.viewport(0,0,R,g),e.uniform2f(s.u_resolution??null,R,g),e.uniform1f(s.u_time??null,V),e.uniform1f(s.u_activity??null,a.activity),!E||E.some((A,b)=>A!==a.colors[b])){let A=a.colors.map(le);e.uniform3fv(s.u_base??null,A[0]),e.uniform3fv(s.u_light??null,A[1]),e.uniform3fv(s.u_dark??null,A[2]),E=a.colors}e.drawArrays(e.TRIANGLES,0,6),a.animated&&(m=requestAnimationFrame(x))}catch(a){N=!0,M(),d(a instanceof Error?a:new Error(String(a)))}},n=()=>{!v&&!L&&!N&&_&&!document.hidden&&!m&&(m=requestAnimationFrame(x))},p=()=>{document.hidden?M():n()},F=o=>{o.preventDefault(),L=!0,M()},z=()=>{try{f(),h(),L=!1,n()}catch(o){d(o instanceof Error?o:new Error(String(o)))}};try{h()}catch(o){throw f(),o}let t=new ResizeObserver(([o])=>{o&&(P={width:o.contentRect.width,height:o.contentRect.height}),n()});t.observe(r);let C=new IntersectionObserver(([o])=>{_=o?.isIntersecting??!0,_?n():M()});return C.observe(r),r.addEventListener("webglcontextlost",F),r.addEventListener("webglcontextrestored",z),document.addEventListener("visibilitychange",p),n(),{requestDraw:n,dispose:()=>{v=!0,M(),t.disconnect(),C.disconnect(),r.removeEventListener("webglcontextlost",F),r.removeEventListener("webglcontextrestored",z),document.removeEventListener("visibilitychange",p),f()}}}var T=w(S()),se={unavailable:"Orb rendering unavailable"},ce=["#e8754d","#ffe0ac","#346b52"],I=r=>Number.isFinite(r)?Math.max(0,Math.min(1,r)):0;function J({activity:r=0,analyser:l=null,colors:d=ce,active:e=!0,speed:v=1,onError:m,className:V,style:y,"aria-label":_,labels:L,...N}){let i=j("voiceOrb",se,L),c=D(),O=(0,u.useRef)(null),s=(0,u.useRef)(null),[E,P]=(0,u.useState)(null),f=B(0),h=U(f,X),M=W(h,n=>`translate3d(0, ${-n*2}px, 0) scale(${1+n*.04}, ${1-n*.018})`),x=(0,u.useRef)({activity:r,analyser:l,colors:d,active:e,speed:v,reducedMotion:c,onError:m});return(0,u.useLayoutEffect)(()=>{x.current={activity:r,analyser:l,colors:d,active:e,speed:v,reducedMotion:c,onError:m};let n=e&&!c?I($(r)?r.get():r):0;c?(h.jump(0),f.set(0)):f.set(n),s.current?.requestDraw()}),(0,u.useEffect)(()=>{if($(r))return r.on("change",n=>{x.current.active&&!x.current.reducedMotion&&f.set(I(n)),s.current?.requestDraw()})},[r,f]),(0,u.useEffect)(()=>h.on("change",()=>s.current?.requestDraw()),[h]),(0,u.useEffect)(()=>{let n=O.current;if(!n)return;let p=null,F=null,z=t=>{P(t),x.current.onError?.(t)};try{s.current=K(n,()=>{let t=x.current;if(t.analyser&&t.active&&!t.reducedMotion&&((F!==t.analyser||p?.length!==t.analyser.fftSize)&&(F=t.analyser,p=new Uint8Array(new ArrayBuffer(t.analyser.fftSize))),p)){t.analyser.getByteTimeDomainData(p);let C=0;for(let o of p)C+=((o-128)/128)**2;f.set(I(Math.sqrt(C/p.length)*3))}return{activity:t.active&&!t.reducedMotion?I(h.get()):0,colors:t.colors,speed:Number.isFinite(t.speed)?Math.max(0,t.speed):1,animated:t.active&&!t.reducedMotion&&(t.speed>0||!!t.analyser)}},z)}catch(t){z(t instanceof Error?t:new Error(String(t)))}return()=>{s.current?.dispose(),s.current=null}},[h,f]),(0,T.jsx)("div",{...N,role:"img","aria-label":_,"aria-hidden":_?void 0:!0,"data-slot":"voice-orb","data-render-state":E?"error":"ready",className:Y("relative aspect-square w-64 shrink-0",V),style:y,children:E?(0,T.jsx)("div",{className:"flex size-full items-center justify-center rounded-full border border-border bg-card p-8 text-center text-xs text-muted-foreground",children:i("unavailable")}):(0,T.jsx)(H.div,{className:"size-full",style:{transform:c?"none":M},children:(0,T.jsx)("canvas",{ref:O,className:"block size-full"})})})}var Z=w(S());function Q(){let r=B(0),l=D();return k(d=>{if(l){r.set(0);return}let e=d/1e3,v=Math.max(0,Math.sin(e*.85)),m=Math.max(0,Math.sin(e*9.3+Math.sin(e*2.1)));r.set(v*(.12+m**2*.72))}),(0,Z.jsx)(J,{activity:r,"aria-label":"Voice visualization",className:"w-64 sm:w-72"})}var te=w(S()),ue=document.getElementById("root"),q=document.createElement("div");q.style.cssText="width:100%;min-height:240px;padding:28px;box-sizing:border-box;display:flex;align-items:center;justify-content:center";var re=document.createElement("div");q.appendChild(re);ue.appendChild(q);(0,ee.createRoot)(re).render((0,te.jsx)(Q,{}));
