# blocksso — true-source rail

blocks.so blocks render from their own public source instead of atom puppeting.
The editor's frame for a srcSource node points at src.html?slug=<slug>, and the
harness compiles the block's real .tsx in the browser and mounts it on #root.

## Layout
- src/<slug>.txt — the block's real .tsx source, exactly as blocks.so serves it
- src.html — harness page (kit=beui swaps the stylesheet to beui.css)
- src-kit/ink-src-harness.mjs — the harness: compiles TSX in-page with sucrase.mjs,
  resolves imports via importmap.json (+ relmap.json for relative specs) against
  prebuilt shim chunks, mounts the component on #root
- src-kit/importmap.json — import specifier to shim chunk map
- src-kit/*.js — prebuilt shim chunks (react, react-dom/client, lucide-react,
  framer-motion, recharts, cmdk, sonner, date-fns, tanstack-react-table,
  tabler-icons-react, next-image/link/navigation, mermaid, react-dropzone, ai)
- blocksso.css — kit stylesheet injected by the harness page

## Adding a block
1. Drop the source at src/<slug>.txt, exactly the .tsx blocks.so serves.
2. If it imports something not in src-kit/importmap.json, add a shim chunk and map
   the specifier there; react/lucide/framer-motion and friends already resolve.
3. The card in the editor's Kits catalogue carries bsId=<slug>; tapping Apply on
   a node sets its srcSource, which swaps the frame to src.html?slug=<slug>.
4. srcSource persists in the board save; Reset clears it.

## App contract
- Node field srcSource (string). Set on Apply in the inspector's True source
  section; cleared on Reset.
- srcSource nodes skip atom collection and saved atom edits: the code IS the truth.
- Harness messages in: {inkSource:{src}} mounts or replaces the source,
  {inkEdits:{edits}} applies edits, {inkOverrides:{map}} style overrides,
  {inkAtomPing|inkAtomCollect:{token}} collects atom info.
- Harness messages out: {inkAtom:{token,atoms,...}} atom info, mount/remount,
  {type:'mountFail',reason} on failure.
- Messages can arrive before the import map finishes loading; the harness parks
  them (pendingSrc) and mounts when ready.
