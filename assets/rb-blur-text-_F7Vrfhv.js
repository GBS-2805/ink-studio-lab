import{r as a,j as r}from"./WakeSlider-BJsD2Vhc.js";const c=`
.rb-blur-ch{display:inline-block;opacity:0;filter:blur(10px);transform:translateY(8px);animation:rb-blur-in .8s cubic-bezier(.2,.7,.3,1) forwards}
.rb-blur-sp{display:inline-block;width:.35em}
@keyframes rb-blur-in{to{opacity:1;filter:blur(0);transform:translateY(0)}}
`,b=({text:t="Comes into focus",stagger:l=30,ink:n="#17181A"})=>{const[i,o]=a.useState(0);return a.useEffect(()=>{const s=setInterval(()=>o(e=>e+1),Math.max(2600,t.length*(l||30)+2e3));return()=>clearInterval(s)},[t,l]),r.jsxs("div",{style:{display:"inline-block",padding:"6px 2px"},children:[r.jsx("style",{children:c}),r.jsx("div",{style:{fontSize:30,fontWeight:800,letterSpacing:"-0.01em",whiteSpace:"pre",color:n},children:t.split("").map((s,e)=>s===" "?r.jsx("span",{className:"rb-blur-sp"},e):r.jsx("span",{className:"rb-blur-ch",style:{animationDelay:`${e*(l||30)}ms`},children:s},e))},i)]})};export{b as default};
