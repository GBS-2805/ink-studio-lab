var M=`
attribute vec2 a_position;
void main() { gl_Position = vec4(a_position, 0.0, 1.0); }
`,O=`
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
`;function B(o){let n=/^#([\da-f])([\da-f])([\da-f])$/i.exec(o),d=n?`#${n[1]}${n[1]}${n[2]}${n[2]}${n[3]}${n[3]}`:o;if(!/^#[\da-f]{6}$/i.test(d))throw new Error("VoiceOrb colors must be #RGB or #RRGGBB hex colors.");let e=Number.parseInt(d.slice(1),16);return[(e>>16&255)/255,(e>>8&255)/255,(e&255)/255]}function I(o,n,d){let e=o.getContext("webgl",{alpha:!0,antialias:!1,premultipliedAlpha:!1,powerPreference:"low-power"});if(!e)throw new Error("WebGL is unavailable in this browser.");let _=!1,u=0,A=0,p=0,v=!0,b=!1,R=!1,i=null,m=null,y=[],s={},w=null,E={width:o.clientWidth,height:o.clientHeight},L=()=>{m&&e.deleteBuffer(m),i&&e.deleteProgram(i);for(let t of y)e.deleteShader(t);m=null,i=null,y=[]},S=()=>{let t=(a,f)=>{let l=e.createShader(a);if(!l)throw new Error("Could not allocate an orb shader.");if(y.push(l),e.shaderSource(l,f),e.compileShader(l),!e.getShaderParameter(l,e.COMPILE_STATUS))throw new Error(e.getShaderInfoLog(l)||"Could not compile the orb shader.");return l},r=t(e.VERTEX_SHADER,M),x=t(e.FRAGMENT_SHADER,O);if(i=e.createProgram(),!i)throw new Error("Could not allocate the orb program.");if(e.attachShader(i,r),e.attachShader(i,x),e.linkProgram(i),!e.getProgramParameter(i,e.LINK_STATUS))throw new Error(e.getProgramInfoLog(i)||"Could not link the orb program.");if(e.useProgram(i),m=e.createBuffer(),!m)throw new Error("Could not allocate the orb buffer.");e.bindBuffer(e.ARRAY_BUFFER,m),e.bufferData(e.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),e.STATIC_DRAW);let c=e.getAttribLocation(i,"a_position");e.enableVertexAttribArray(c),e.vertexAttribPointer(c,2,e.FLOAT,!1,0,0),s=Object.fromEntries(["u_resolution","u_time","u_activity","u_base","u_light","u_dark"].map(a=>[a,e.getUniformLocation(i,a)])),w=null},g=()=>{cancelAnimationFrame(u),u=0,p=0},F=t=>{if(u=0,_||b||!v||document.hidden){p=0;return}try{let r=n();r.animated&&p&&(A+=Math.min(.05,(t-p)/1e3)*r.speed*(1+r.activity*.6)),p=r.animated?t:0;let x=Math.min(window.devicePixelRatio||1,2),c=Math.max(1,Math.round(E.width*x)),a=Math.max(1,Math.round(E.height*x));if((o.width!==c||o.height!==a)&&(o.width=c,o.height=a),e.viewport(0,0,c,a),e.uniform2f(s.u_resolution??null,c,a),e.uniform1f(s.u_time??null,A),e.uniform1f(s.u_activity??null,r.activity),!w||w.some((f,l)=>f!==r.colors[l])){let f=r.colors.map(B);e.uniform3fv(s.u_base??null,f[0]),e.uniform3fv(s.u_light??null,f[1]),e.uniform3fv(s.u_dark??null,f[2]),w=r.colors}e.drawArrays(e.TRIANGLES,0,6),r.animated&&(u=requestAnimationFrame(F))}catch(r){R=!0,g(),d(r instanceof Error?r:new Error(String(r)))}},h=()=>{!_&&!b&&!R&&v&&!document.hidden&&!u&&(u=requestAnimationFrame(F))},P=()=>{document.hidden?g():h()},z=t=>{t.preventDefault(),b=!0,g()},C=()=>{try{L(),S(),b=!1,h()}catch(t){d(t instanceof Error?t:new Error(String(t)))}};try{S()}catch(t){throw L(),t}let T=new ResizeObserver(([t])=>{t&&(E={width:t.contentRect.width,height:t.contentRect.height}),h()});T.observe(o);let G=new IntersectionObserver(([t])=>{v=t?.isIntersecting??!0,v?h():g()});return G.observe(o),o.addEventListener("webglcontextlost",z),o.addEventListener("webglcontextrestored",C),document.addEventListener("visibilitychange",P),h(),{requestDraw:h,dispose:()=>{_=!0,g(),T.disconnect(),G.disconnect(),o.removeEventListener("webglcontextlost",z),o.removeEventListener("webglcontextrestored",C),document.removeEventListener("visibilitychange",P),L()}}}export{I as a};
