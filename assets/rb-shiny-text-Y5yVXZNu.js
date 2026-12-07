import{j as e}from"./WakeSlider-BJsD2Vhc.js";/**
 * @license
 * SPDX-License-Identifier: MIT
 *
 * Shiny Text (reactbits.dev, MIT + Commons Clause) — a sheen sweeps across the
 * letters forever. Self-contained background-clip port.
 */const a=`
@keyframes rb-shiny-sweep{from{background-position:250% 0}to{background-position:-250% 0}}
`,s=({text:t="Shiny text",speed:i=2,ink:n="#52525b"})=>e.jsxs("span",{style:{display:"inline-block",padding:"4px 2px"},children:[e.jsx("style",{children:a}),e.jsx("span",{style:{fontSize:32,fontWeight:800,letterSpacing:"-0.01em",backgroundImage:`linear-gradient(110deg, ${n} 42%, #ffffff 50%, ${n} 58%)`,backgroundSize:"250% 100%",WebkitBackgroundClip:"text",backgroundClip:"text",color:"transparent",animation:`rb-shiny-sweep ${Math.max(.8,i||2)}s linear infinite`,whiteSpace:"pre"},children:t})]});export{s as default};
