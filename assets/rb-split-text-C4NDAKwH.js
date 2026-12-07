import{r as l,j as s}from"./WakeSlider-BJsD2Vhc.js";const o=`
.rb-split-ch{display:inline-block;opacity:0;transform:translateY(0.9em);animation:rb-split-in .7s cubic-bezier(.2,.7,.3,1) forwards}
.rb-split-sp{display:inline-block;width:.35em}
@keyframes rb-split-in{to{opacity:1;transform:translateY(0)}}
`,m=({text:i="Ink Studio",stagger:a=40,ink:n="#17181A"})=>{const[r,p]=l.useState(0);return l.useEffect(()=>{const e=setInterval(()=>p(t=>t+1),Math.max(2400,i.length*(a||40)+1800));return()=>clearInterval(e)},[i,a]),s.jsxs("div",{style:{display:"inline-block",padding:"6px 2px"},children:[s.jsx("style",{children:o}),s.jsx("div",{style:{fontSize:34,fontWeight:800,letterSpacing:"-0.02em",whiteSpace:"pre",color:n},children:i.split("").map((e,t)=>e===" "?s.jsx("span",{className:"rb-split-sp"},t):s.jsx("span",{className:"rb-split-ch",style:{animationDelay:`${t*(a||40)}ms`},children:e},t))},r)]})};export{m as default};
