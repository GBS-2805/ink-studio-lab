/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Bencho block kit catalogue (bencho.dev, github.com/cabralorenzo/bencho).
 * 43 free MIT blocks organised by interaction type, plus 30 synthesised sounds.
 * Names, categories and one-line descriptions follow the upstream README.
 */
import type { DesignTokens, SceneNode } from '../types';
import { uid } from './vectorMath';
import { buildCardNodes } from './kitsCatalogue';
import { BENCHO_DIRS, BENCHO_TEXT } from './benchoRegistry';

export type BenchoCat = 'all' | 'press' | 'hover' | 'drag' | 'swipe' | 'slide' | 'type' | 'select' | 'sounds' | 'run' | 'text' | 'bg';

export type BenchoKind =
  | 'like' | 'drop' | 'wake' | 'heat' | 'sling' | 'counter' | 'check' | 'tower'
  | 'stack' | 'wave' | 'glass' | 'steps' | 'palette' | 'field' | 'code' | 'pill'
  | 'dock' | 'menu' | 'coins' | 'toast' | 'eyes' | 'particles' | 'accordion'
  | 'node' | 'bars' | 'scrub' | 'bill' | 'compare' | 'sign' | 'pull' | 'ball'
  | 'select' | 'ratio' | 'rb' | 'bs' | 'be';

export interface BenchoBlock {
  id: string;
  name: string;
  cat: Exclude<BenchoCat, 'all' | 'sounds'> | 'ai' | 'chat' | 'command-menu' | 'dashboard' | 'dialog' | 'file-upload' | 'form-layout' | 'grid-list' | 'login' | 'onboarding' | 'sidebar' | 'stats' | 'table' | 'components' | 'blocks' | 'charts' | 'agents' | 'micro';
  desc: string;
  kind: BenchoKind;
  accent?: string;
  source?: 'bencho' | 'reactbits' | 'blocksso' | 'beui';
  cats?: string[];
  screens?: KitScreen[];
}

export const BENCHO_CATS: [BenchoCat, string][] = [
  ['all', 'All 43'],
  ['press', 'Press 13'],
  ['hover', 'Hover 12'],
  ['drag', 'Drag 9'],
  ['swipe', 'Swipe 2'],
  ['slide', 'Slide 2'],
  ['type', 'Type 2'],
  ['select', 'Select 3'],
  ['sounds', 'Sounds 30'],
];

export const BENCHO_BLOCKS: BenchoBlock[] = [
  // PRESS 13
  { id: 'huddle', name: 'Huddle', cat: 'press', kind: 'wave', desc: 'Join a voice room, your orb pops in' },
  { id: 'asset-swap', name: 'Asset swap', cat: 'press', kind: 'coins', desc: 'Flip the arrow, tap a coin to swap' },
  { id: 'like', name: 'Like', cat: 'press', kind: 'like', desc: 'Heart pops, count rolls up a digit' },
  { id: 'voice-note', name: 'Voice note', cat: 'press', kind: 'wave', desc: 'Hold to record, slide left to bin' },
  { id: 'generate', name: 'Generate', cat: 'press', kind: 'glass', desc: 'An image resolves under glass' },
  { id: 'step-player', name: 'Step player', cat: 'press', kind: 'steps', desc: 'Steps fill as bars, ease to the next' },
  { id: 'todo-tower', name: 'Todo tower', cat: 'press', kind: 'tower', desc: 'To-dos stacked like bricks' },
  { id: 'checklist', name: 'Checklist', cat: 'press', kind: 'check', desc: 'Tick draws in, words strike out' },
  { id: 'palette', name: 'Palette', cat: 'press', kind: 'palette', desc: 'Press for a palette that goes together' },
  { id: 'liquid-toggle', name: 'Liquid toggle', cat: 'press', kind: 'drop', desc: 'Droplet stretches as it slides' },
  { id: 'now-playing', name: 'Now playing', cat: 'press', kind: 'steps', desc: 'Bar opens into a full player' },
  { id: 'search', name: 'Search', cat: 'press', kind: 'field', desc: 'Icon opens into the field as one' },
  { id: 'create-menu', name: 'Create menu', cat: 'press', kind: 'menu', desc: 'Pill spreads into the menu it was' },
  // SWIPE 2
  { id: 'card-swap', name: 'Card swap', cat: 'swipe', kind: 'stack', desc: 'Fling the front card to the back' },
  { id: 'carousel', name: 'Carousel', cat: 'swipe', kind: 'stack', accent: 'lean', desc: 'Cards drift and lean, swipe round' },
  // HOVER 12
  { id: 'stacked-bars', name: 'Stacked bars', cat: 'hover', kind: 'bars', desc: 'A month of visits, one day ringed' },
  { id: 'ascii-wake', name: 'ASCII wake', cat: 'hover', kind: 'heat', accent: 'ink', desc: 'Ink-dot cube with a character wake' },
  { id: 'context-meter', name: 'Context meter', cat: 'hover', kind: 'steps', desc: 'Context window as a stacked bar' },
  { id: 'toast-stack', name: 'Toast stack', cat: 'hover', kind: 'toast', desc: 'Toasts peek, spring apart on hover' },
  { id: 'emoji-reactions', name: 'Emoji reactions', cat: 'hover', kind: 'pill', desc: 'Message becomes a pill of emoji' },
  { id: 'heat-map', name: 'Heat map', cat: 'hover', kind: 'heat', desc: 'Dots melt into a heat map' },
  { id: 'eye-tracker', name: 'Eye tracker', cat: 'hover', kind: 'eyes', desc: 'Eyes follow your cursor around' },
  { id: 'particles', name: 'Particles', cat: 'hover', kind: 'particles', desc: 'Dots scatter, spring home' },
  { id: 'image-accordion', name: 'Image accordion', cat: 'hover', kind: 'accordion', desc: 'Hover opens a photo, neighbours give' },
  { id: 'action-node', name: 'Action node', cat: 'hover', kind: 'node', desc: 'Automation step with folded controls' },
  { id: 'magnifying-dock', name: 'Magnifying dock', cat: 'hover', kind: 'dock', desc: 'Dock icons swell toward the cursor' },
  { id: 'tilt-card', name: 'Tilt card', cat: 'hover', kind: 'glass', accent: 'tilt', desc: 'Photo card sinks under the pointer' },
  // SLIDE 2
  { id: 'wake-slider', name: 'Wake slider', cat: 'slide', kind: 'wake', desc: 'Bars spring up in a wake' },
  { id: 'time-scrubber', name: 'Time scrubber', cat: 'slide', kind: 'scrub', desc: 'Drag the ruler, fling coasts to step' },
  // DRAG 9
  { id: 'slingshot', name: 'Slingshot', cat: 'drag', kind: 'sling', desc: 'Pull, release, it flies home' },
  { id: 'rolling-counter', name: 'Rolling counter', cat: 'drag', kind: 'counter', desc: 'Digits roll like an odometer' },
  { id: 'folding-bill', name: 'Folding bill', cat: 'drag', kind: 'bill', desc: 'Grab, drag and fold a bill' },
  { id: 'image-compare', name: 'Image compare', cat: 'drag', kind: 'compare', desc: 'Drag the line to compare pictures' },
  { id: 'signature-pad', name: 'Signature pad', cat: 'drag', kind: 'sign', desc: 'Ink thins with speed, Clear rewinds' },
  { id: 'glass-bubble', name: 'Glass bubble', cat: 'drag', kind: 'glass', desc: 'A glass ball bends the picture' },
  { id: 'slide-to-confirm', name: 'Slide to confirm', cat: 'drag', kind: 'scrub', accent: 'confirm', desc: 'Past the mark it finishes itself' },
  { id: 'pull-to-refresh', name: 'Pull to refresh', cat: 'drag', kind: 'pull', desc: 'Pull down, it stretches, refresh' },
  { id: 'dragging-ball', name: 'Dragging ball', cat: 'drag', kind: 'ball', desc: 'Swells under the pointer, squeezes' },
  // TYPE 2
  { id: 'label-input', name: 'Label input', cat: 'type', kind: 'field', desc: 'Label lifts into the top edge' },
  { id: 'one-time-code', name: 'One-time code', cat: 'type', kind: 'code', desc: 'Six boxes that are one field' },
  // SELECT 3
  { id: 'magnetic-select', name: 'Magnetic select', cat: 'select', kind: 'select', desc: 'Option swells, others pushed aside' },
  { id: 'assignees', name: 'Assignees', cat: 'select', kind: 'pill', accent: 'faces', desc: 'Faces stack up in the pill' },
  { id: 'aspect-ratio', name: 'Aspect ratio', cat: 'select', kind: 'ratio', desc: 'Crop switches, same area each time' },
  // REACTBITS first wave (reactbits.dev, MIT + Commons Clause)
  { id: 'rb-split-text', name: 'Split text', cat: 'text', kind: 'rb', desc: 'Letters rise in one after another', source: 'reactbits', screens: ['touch', 'self'] },
  { id: 'rb-blur-text', name: 'Blur text', cat: 'text', kind: 'rb', desc: 'Arrives out of focus, sharpens in', source: 'reactbits', screens: ['touch', 'self'] },
  { id: 'rb-shiny-text', name: 'Shiny text', cat: 'text', kind: 'rb', desc: 'A sheen sweeps across the letters', source: 'reactbits', screens: ['touch', 'self'] },
  { id: 'rb-gradient-text', name: 'Gradient text', cat: 'text', kind: 'rb', desc: 'Colour drifts through the type', source: 'reactbits', screens: ['touch', 'self'] },
  { id: 'rb-scramble-text', name: 'Scramble text', cat: 'text', kind: 'rb', desc: 'Glyphs shuffle, resolve left to right', source: 'reactbits', screens: ['touch', 'self'] },
  { id: 'rb-rotating-text', name: 'Rotating text', cat: 'text', kind: 'rb', desc: 'Words swap in on a drum', source: 'reactbits', screens: ['touch', 'self'] },
  { id: 'rb-circular-text', name: 'Circular text', cat: 'text', kind: 'rb', desc: 'A phrase rides a ring forever', source: 'reactbits', screens: ['touch', 'self'] },
  { id: 'rb-true-focus', name: 'True focus', cat: 'text', kind: 'rb', desc: 'The frame hops word to word', source: 'reactbits', screens: ['touch', 'self'] },
  { id: 'rb-aurora', name: 'Aurora', cat: 'bg', kind: 'rb', desc: 'Blurred colour fields drift behind dark', source: 'reactbits', screens: ['touch', 'self'] },
  { id: 'rb-squares', name: 'Squares', cat: 'bg', kind: 'rb', desc: 'Grid cells pulse in a travelling wave', source: 'reactbits', screens: ['touch', 'self'] },
  { id: 'rb-dot-grid', name: 'Dot grid', cat: 'bg', kind: 'rb', desc: 'Dots swell around your pointer', source: 'reactbits', screens: ['touch', 'self'] },
  { id: 'rb-waves', name: 'Waves', cat: 'bg', kind: 'rb', desc: 'Layered sine lines drift and cross', source: 'reactbits', screens: ['touch', 'self'] },
  { id: 'rb-beams', name: 'Beams', cat: 'bg', kind: 'rb', desc: 'Light beams sweep across the dark', source: 'reactbits', screens: ['touch', 'self'] },
  { id: 'rb-lightning', name: 'Lightning', cat: 'bg', kind: 'rb', desc: 'Bolts strike at random and fade', source: 'reactbits', screens: ['touch', 'self'] },
  { id: 'rb-decrypted-text', name: 'Decrypted text', cat: 'run', kind: 'rb', desc: 'Resolves out of noise, tap to redo', source: 'reactbits', screens: ['touch', 'self'] },
  { id: 'rb-animated-list', name: 'Animated list', cat: 'run', kind: 'rb', desc: 'Notices slide in, older ease out', source: 'reactbits', screens: ['touch', 'self'] },


  /* blocks.so sections: full UI blocks (github.com/ephraimduncan/blocks, MIT), mounted live via the same iframe frame as LandingKit. */
  { id: 'bs-ai-01', name: "AI Chat with Voice Input", cat: 'ai', kind: 'bs', desc: "A ai chat with voice input block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["ai"] },
  { id: 'bs-ai-02', name: "AI Chat with Model Selection", cat: 'ai', kind: 'bs', desc: "A ai chat with model selection block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["ai"] },
  { id: 'bs-ai-03', name: "AI Chat Compact Interface", cat: 'ai', kind: 'bs', desc: "A ai chat compact interface block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["ai"] },
  { id: 'bs-ai-04', name: "AI Chat with File Attachments", cat: 'ai', kind: 'bs', desc: "A ai chat with file attachments block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["ai"] },
  { id: 'bs-ai-05', name: "AI Elements Chat", cat: 'ai', kind: 'bs', desc: "A ai elements chat block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["ai"] },
  { id: 'bs-chat-01', name: "Chat Basic", cat: 'chat', kind: 'bs', desc: "A chat basic block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["chat"] },
  { id: 'bs-chat-02', name: "Chat with Model Menu", cat: 'chat', kind: 'bs', desc: "A chat with model menu block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["chat"] },
  { id: 'bs-chat-03', name: "Chat Application", cat: 'chat', kind: 'bs', desc: "A chat application block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["chat"] },
  { id: 'bs-command-menu-01', name: "Command Menu with Groups", cat: 'command-menu', kind: 'bs', desc: "A command menu with groups block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["command-menu"] },
  { id: 'bs-command-menu-02', name: "Command Menu with Keyboard Shortcuts", cat: 'command-menu', kind: 'bs', desc: "A command menu with keyboard shortcuts block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["command-menu"] },
  { id: 'bs-command-menu-03', name: "Command Menu with Documentation Search", cat: 'command-menu', kind: 'bs', desc: "A command menu with documentation search block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["command-menu"] },
  { id: 'bs-command-menu-04', name: "Command Menu with Global Search", cat: 'command-menu', kind: 'bs', desc: "A command menu with global search block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["command-menu"] },
  { id: 'bs-dashboard-01', name: "Dashboard with Revenue and Customers", cat: 'dashboard', kind: 'bs', desc: "A dashboard with revenue and customers block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["dashboard"] },
  { id: 'bs-dialog-01', name: "Dialog Confirmation", cat: 'dialog', kind: 'bs', desc: "A dialog confirmation block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["dialogs"] },
  { id: 'bs-dialog-02', name: "Dialog with Warning Icon", cat: 'dialog', kind: 'bs', desc: "A dialog with warning icon block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["dialogs"] },
  { id: 'bs-dialog-03', name: "Dialog with Input Field", cat: 'dialog', kind: 'bs', desc: "A dialog with input field block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["dialogs"] },
  { id: 'bs-dialog-04', name: "Dialog with Two Buttons", cat: 'dialog', kind: 'bs', desc: "A dialog with two buttons block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["dialogs"] },
  { id: 'bs-dialog-05', name: "Dialog with Password Confirmation", cat: 'dialog', kind: 'bs', desc: "A dialog with password confirmation block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["dialogs"] },
  { id: 'bs-dialog-06', name: "Dialog with Privacy Toggle", cat: 'dialog', kind: 'bs', desc: "A dialog with privacy toggle block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["dialogs"] },
  { id: 'bs-dialog-07', name: "Dialog with Member List", cat: 'dialog', kind: 'bs', desc: "A dialog with member list block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["dialogs"] },
  { id: 'bs-dialog-08', name: "Dialog with Email and Password Fields", cat: 'dialog', kind: 'bs', desc: "A dialog with email and password fields block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["dialogs"] },
  { id: 'bs-dialog-09', name: "Dialog with Link Share and Toggles", cat: 'dialog', kind: 'bs', desc: "A dialog with link share and toggles block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["dialogs"] },
  { id: 'bs-dialog-10', name: "Dialog with Calendar and Time Picker", cat: 'dialog', kind: 'bs', desc: "A dialog with calendar and time picker block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["dialogs"] },
  { id: 'bs-dialog-11', name: "Dialog Multi-Step Wizard", cat: 'dialog', kind: 'bs', desc: "A dialog multi-step wizard block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["dialogs"] },
  { id: 'bs-dialog-12', name: "Dialog with Avatar Upload", cat: 'dialog', kind: 'bs', desc: "A dialog with avatar upload block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["dialogs"] },
  { id: 'bs-file-upload-01', name: "File Upload with Preview", cat: 'file-upload', kind: 'bs', desc: "A file upload with preview block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["file-upload"] },
  { id: 'bs-file-upload-02', name: "File Upload Simple", cat: 'file-upload', kind: 'bs', desc: "A file upload simple block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["file-upload"] },
  { id: 'bs-file-upload-03', name: "File Upload Multi-File Dropzone", cat: 'file-upload', kind: 'bs', desc: "A file upload multi-file dropzone block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["file-upload"] },
  { id: 'bs-file-upload-04', name: "File Upload Drag & Drop", cat: 'file-upload', kind: 'bs', desc: "A file upload drag & drop block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["file-upload"] },
  { id: 'bs-file-upload-05', name: "File Upload with Progress", cat: 'file-upload', kind: 'bs', desc: "A file upload with progress block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["file-upload"] },
  { id: 'bs-file-upload-06', name: "File Upload with Status Sections", cat: 'file-upload', kind: 'bs', desc: "A file upload with status sections block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["file-upload"] },
  { id: 'bs-form-layout-01', name: "Form with Workspace Fields", cat: 'form-layout', kind: 'bs', desc: "A form with workspace fields block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["form-layout"] },
  { id: 'bs-form-layout-02', name: "Form with Side Labels", cat: 'form-layout', kind: 'bs', desc: "A form with side labels block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["form-layout"] },
  { id: 'bs-form-layout-03', name: "Form with Checkbox Settings", cat: 'form-layout', kind: 'bs', desc: "A form with checkbox settings block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["form-layout"] },
  { id: 'bs-form-layout-04', name: "Form with Package Selection", cat: 'form-layout', kind: 'bs', desc: "A form with package selection block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["form-layout"] },
  { id: 'bs-form-layout-05', name: "Form with Plan Selection", cat: 'form-layout', kind: 'bs', desc: "A form with plan selection block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["form-layout"] },
  { id: 'bs-grid-list-01', name: "Grid List with Dropdown", cat: 'grid-list', kind: 'bs', desc: "A grid list with dropdown block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["grid-list"] },
  { id: 'bs-grid-list-02', name: "Grid List with Links", cat: 'grid-list', kind: 'bs', desc: "A grid list with links block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["grid-list"] },
  { id: 'bs-grid-list-03', name: "Grid List with Icons", cat: 'grid-list', kind: 'bs', desc: "A grid list with icons block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["grid-list"] },
  { id: 'bs-login-01', name: "Login with Email and Google", cat: 'login', kind: 'bs', desc: "A login with email and google block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["login"] },
  { id: 'bs-login-02', name: "Login with Email, Password and Google", cat: 'login', kind: 'bs', desc: "A login with email, password and google block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["login"] },
  { id: 'bs-login-03', name: "Login with Email and Password", cat: 'login', kind: 'bs', desc: "A login with email and password block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["login"] },
  { id: 'bs-login-04', name: "Login with Social Buttons", cat: 'login', kind: 'bs', desc: "A login with social buttons block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["login"] },
  { id: 'bs-login-05', name: "Login Card Signup Form", cat: 'login', kind: 'bs', desc: "A login card signup form block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["login"] },
  { id: 'bs-login-06', name: "Login with Magic Link and SSO", cat: 'login', kind: 'bs', desc: "A login with magic link and sso block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["login"] },
  { id: 'bs-login-07', name: "Login Full Page with Icons", cat: 'login', kind: 'bs', desc: "A login full page with icons block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["login"] },
  { id: 'bs-login-08', name: "Login with SSO", cat: 'login', kind: 'bs', desc: "A login with sso block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["login"] },
  { id: 'bs-login-09', name: "Login Signup with Role Selection", cat: 'login', kind: 'bs', desc: "A login signup with role selection block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["login"] },
  { id: 'bs-onboarding-01', name: "Onboarding", cat: 'onboarding', kind: 'bs', desc: "A onboarding block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["onboarding"] },
  { id: 'bs-onboarding-02', name: "Onboarding Workspace Setup", cat: 'onboarding', kind: 'bs', desc: "A onboarding workspace setup block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["onboarding"] },
  { id: 'bs-onboarding-03', name: "Onboarding Steps with Progress", cat: 'onboarding', kind: 'bs', desc: "A onboarding steps with progress block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["onboarding"] },
  { id: 'bs-onboarding-04', name: "Onboarding Accordion", cat: 'onboarding', kind: 'bs', desc: "A onboarding accordion block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["onboarding"] },
  { id: 'bs-onboarding-05', name: "Onboarding Activity Feed", cat: 'onboarding', kind: 'bs', desc: "A onboarding activity feed block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["onboarding"] },
  { id: 'bs-onboarding-06', name: "Onboarding Timeline", cat: 'onboarding', kind: 'bs', desc: "A onboarding timeline block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["onboarding"] },
  { id: 'bs-onboarding-07', name: "Onboarding Deploy Pipeline", cat: 'onboarding', kind: 'bs', desc: "A onboarding deploy pipeline block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["onboarding"] },
  { id: 'bs-sidebar-01', name: "Sidebar Collapsible Sections", cat: 'sidebar', kind: 'bs', desc: "A sidebar collapsible sections block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["sidebar"] },
  { id: 'bs-sidebar-02', name: "Sidebar Dashboard Inset", cat: 'sidebar', kind: 'bs', desc: "A sidebar dashboard inset block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["sidebar"] },
  { id: 'bs-sidebar-03', name: "Sidebar Dashboard Floating", cat: 'sidebar', kind: 'bs', desc: "A sidebar dashboard floating block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["sidebar"] },
  { id: 'bs-sidebar-04', name: "Sidebar Double-Sided Mail", cat: 'sidebar', kind: 'bs', desc: "A sidebar double-sided mail block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["sidebar"] },
  { id: 'bs-sidebar-05', name: "Sidebar Double-Sided", cat: 'sidebar', kind: 'bs', desc: "A sidebar double-sided block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["sidebar"] },
  { id: 'bs-sidebar-06', name: "Sidebar Replacement", cat: 'sidebar', kind: 'bs', desc: "A sidebar replacement block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["sidebar"] },
  { id: 'bs-stats-01', name: "Stats with Trending", cat: 'stats', kind: 'bs', desc: "A stats with trending block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["stats"] },
  { id: 'bs-stats-02', name: "Stats with Borders", cat: 'stats', kind: 'bs', desc: "A stats with borders block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["stats"] },
  { id: 'bs-stats-03', name: "Stats with Card Layout", cat: 'stats', kind: 'bs', desc: "A stats with card layout block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["stats"] },
  { id: 'bs-stats-04', name: "Stats with Badges", cat: 'stats', kind: 'bs', desc: "A stats with badges block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["stats"] },
  { id: 'bs-stats-05', name: "Stats with Links", cat: 'stats', kind: 'bs', desc: "A stats with links block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["stats"] },
  { id: 'bs-stats-06', name: "Stats with Status", cat: 'stats', kind: 'bs', desc: "A stats with status block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["stats"] },
  { id: 'bs-stats-07', name: "Stats with Circular Progress", cat: 'stats', kind: 'bs', desc: "A stats with circular progress block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["stats"] },
  { id: 'bs-stats-08', name: "Stats with Circular Progress and Links", cat: 'stats', kind: 'bs', desc: "A stats with circular progress and links block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["stats"] },
  { id: 'bs-stats-09', name: "Stats with Progress", cat: 'stats', kind: 'bs', desc: "A stats with progress block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["stats"] },
  { id: 'bs-stats-10', name: "Stats with Area Chart", cat: 'stats', kind: 'bs', desc: "A stats with area chart block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["stats"] },
  { id: 'bs-stats-11', name: "Stats Dashboard with Progress Bars", cat: 'stats', kind: 'bs', desc: "A stats dashboard with progress bars block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["stats"] },
  { id: 'bs-stats-12', name: "Stats Usage Dashboard", cat: 'stats', kind: 'bs', desc: "A stats usage dashboard block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["stats"] },
  { id: 'bs-stats-13', name: "Stats with Segmented Progress", cat: 'stats', kind: 'bs', desc: "A stats with segmented progress block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["stats"] },
  { id: 'bs-stats-14', name: "Stats with Usage Breakdown", cat: 'stats', kind: 'bs', desc: "A stats with usage breakdown block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["stats"] },
  { id: 'bs-stats-15', name: "Stats with Value Breakdown", cat: 'stats', kind: 'bs', desc: "A stats with value breakdown block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["stats"] },
  { id: 'bs-table-01', name: "Table with Accordion", cat: 'table', kind: 'bs', desc: "A table with accordion block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["tables"] },
  { id: 'bs-table-02', name: "Table with Actions", cat: 'table', kind: 'bs', desc: "A table with actions block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["tables"] },
  { id: 'bs-table-03', name: "Table with Filters", cat: 'table', kind: 'bs', desc: "A table with filters block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["tables"] },
  { id: 'bs-table-04', name: "Table with Grouped Rows", cat: 'table', kind: 'bs', desc: "A table with grouped rows block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["tables"] },
  { id: 'bs-table-05', name: "Data Table", cat: 'table', kind: 'bs', desc: "A data table block.", source: 'blocksso', screens: ['touch', 'self'], cats: ["tables"] },
  { id: 'be-agent-activity', name: "Agent Activity", cat: 'agents', kind: 'be', desc: "One adaptive activity stream for reasoning, searches, tool calls, structured execution...", source: 'beui', screens: ['touch', 'self'], cats: ["agents"] },
  { id: 'be-ai-sidebar', name: "AI Sidebar", cat: 'agents', kind: 'be', desc: "A collapsible AI workspace sidebar for folders, projects, files, and bookmarks with...", source: 'beui', screens: ['touch', 'self'], cats: ["agents"] },
  { id: 'be-citations', name: "Citations", cat: 'agents', kind: 'be', desc: "Inline citation markers paired with a collapsible, progressively rendered reference...", source: 'beui', screens: ['touch', 'self'], cats: ["agents"] },
  { id: 'be-context-meter', name: "Context Meter", cat: 'agents', kind: 'be', desc: "A pill with a ring that shows how much of a model\'s context window a chat uses. The...", source: 'beui', screens: ['touch', 'self'], cats: ["agents"] },
  { id: 'be-file-diff', name: "File Diff", cat: 'agents', kind: 'be', desc: "A syntax-highlighted file change disclosure with progressive rows, line numbers, live...", source: 'beui', screens: ['touch', 'self'], cats: ["agents"] },
  { id: 'be-image-generation', name: "Image Generation", cat: 'agents', kind: 'be', desc: "A stable generated-image surface that moves from queued work through progressive...", source: 'beui', screens: ['touch', 'self'], cats: ["agents"] },
  { id: 'be-message', name: "Message", cat: 'agents', kind: 'be', desc: "Composable conversation primitives for message rows, grouped bubbles, avatars,...", source: 'beui', screens: ['touch', 'self'], cats: ["agents"] },
  { id: 'be-message-bubble', name: "Message Bubble", cat: 'agents', kind: 'be', desc: "A focused conversational surface with visual tones, independent alignment, grouped...", source: 'beui', screens: ['touch', 'self'], cats: ["agents"] },
  { id: 'be-message-scroller', name: "Message Scroller", cat: 'agents', kind: 'be', desc: "A reader-aware conversation viewport that follows streamed output at the live edge and...", source: 'beui', screens: ['touch', 'self'], cats: ["agents"] },
  { id: 'be-prompt-input', name: "Prompt Input", cat: 'agents', kind: 'be', desc: "An auto-growing agent composer with prompt actions, model selection, keyboard...", source: 'beui', screens: ['touch', 'self'], cats: ["agents"] },
  { id: 'be-streaming-response', name: "Streaming Response", cat: 'agents', kind: 'be', desc: "A stable response surface with completion actions, rendered content, and an expandable...", source: 'beui', screens: ['touch', 'self'], cats: ["agents"] },
  { id: 'be-todo-list', name: "Todo List", cat: 'agents', kind: 'be', desc: "A collapsible agent task plan with morphing status marks, a completion count, compact...", source: 'beui', screens: ['touch', 'self'], cats: ["agents"] },
  { id: 'be-voice-note', name: "Voice Note", cat: 'agents', kind: 'be', desc: "A mic button that opens into a recording bar with a timer, a live waveform, discard and...", source: 'beui', screens: ['touch', 'self'], cats: ["agents"] },
  { id: 'be-voice-orb', name: "Voice Orb", cat: 'agents', kind: 'be', desc: "Breathing liquid voice visualization with flowing highlights, custom pigments and a...", source: 'beui', screens: ['touch', 'self'], cats: ["agents"] },
  { id: 'be-availability-scheduler', name: "Availability Scheduler", cat: 'blocks', kind: 'be', desc: "Weekly availability editor where each day springs between available and unavailable,...", source: 'beui', screens: ['touch', 'self'], cats: ["blocks"] },
  { id: 'be-bloom-menu', name: "Bloom Menu", cat: 'blocks', kind: 'be', desc: "A button that morphs open into a menu and blooms iris-out from the center, the grid...", source: 'beui', screens: ['touch', 'self'], cats: ["blocks"] },
  { id: 'be-card-dealer', name: "Card Dealer", cat: 'blocks', kind: 'be', desc: "A card table with a face-down deck, a fanned hand and a discard pile. Cards arc across...", source: 'beui', screens: ['touch', 'self'], cats: ["blocks"] },
  { id: 'be-card-folder', name: "Card Folder", cat: 'blocks', kind: 'be', desc: "A landscape card tucked into a stitched purse pocket that lifts forward as the purse...", source: 'beui', screens: ['touch', 'self'], cats: ["blocks"] },
  { id: 'be-command-palette', name: "Command Palette", cat: 'blocks', kind: 'be', desc: "⌘K palette with fuzzy filter, a gliding active row, key hints and a height that holds...", source: 'beui', screens: ['touch', 'self'], cats: ["blocks"] },
  { id: 'be-dynamic-island', name: "Dynamic Island", cat: 'blocks', kind: 'be', desc: "iOS-style island pill that morphs between live activity views with bouncy shell resize...", source: 'beui', screens: ['touch', 'self'], cats: ["blocks"] },
  { id: 'be-expandable-action-bar', name: "Expandable Action Bar", cat: 'blocks', kind: 'be', desc: "Compact icon actions that expand into labeled controls on hover or focus with shared...", source: 'beui', screens: ['touch', 'self'], cats: ["blocks"] },
  { id: 'be-expandable-tabs', name: "Expandable Tabs", cat: 'blocks', kind: 'be', desc: "Icon tab bar where the active tab expands to a labelled pill, with a panel above that...", source: 'beui', screens: ['touch', 'self'], cats: ["blocks"] },
  { id: 'be-feedback-widget', name: "Feedback Widget", cat: 'blocks', kind: 'be', desc: "Corner trigger that morphs open into a feedback popup with message entry and animated...", source: 'beui', screens: ['touch', 'self'], cats: ["blocks"] },
  { id: 'be-file-upload', name: "File Upload", cat: 'blocks', kind: 'be', desc: "Two file upload patterns: an attachment workspace for mixed files, links, audio and...", source: 'beui', screens: ['touch', 'self'], cats: ["blocks"] },
  { id: 'be-flight-seat-map', name: "Flight Seat Map", cat: 'blocks', kind: 'be', desc: "3D aircraft cabin for picking seats on a booking: the floor tips away like a view down...", source: 'beui', screens: ['touch', 'self'], cats: ["blocks"] },
  { id: 'be-infinite-masonry', name: "Infinite Masonry", cat: 'blocks', kind: 'be', desc: "Responsive virtualized masonry that measures variable-height cards and loads more data...", source: 'beui', screens: ['touch', 'self'], cats: ["blocks"] },
  { id: 'be-knockout-bracket', name: "Fixtures", cat: 'blocks', kind: 'be', desc: "Animated tournament fixtures in two styles: a knockout bracket that pages through...", source: 'beui', screens: ['touch', 'self'], cats: ["blocks"] },
  { id: 'be-morphing-search', name: "Morphing Search", cat: 'blocks', kind: 'be', desc: "Search field or compact icon that morphs into a glass results surface, whether opened...", source: 'beui', screens: ['touch', 'self'], cats: ["blocks"] },
  { id: 'be-morphing-tabs', name: "Morphing Tabs", cat: 'blocks', kind: 'be', desc: "Reorderable tabs whose selected item grows into a white content surface, with the...", source: 'beui', screens: ['touch', 'self'], cats: ["blocks"] },
  { id: 'be-notification-stack', name: "Notification Stack", cat: 'blocks', kind: 'be', desc: "Compact notification cards that spring from a stacked summary into a readable list on...", source: 'beui', screens: ['touch', 'self'], cats: ["blocks"] },
  { id: 'be-otp-input', name: "OTP Input", cat: 'blocks', kind: 'be', desc: "One-time-code input with a gliding focus ring, digits that roll in per slot, error...", source: 'beui', screens: ['touch', 'self'], cats: ["blocks"] },
  { id: 'be-overflow-actions', name: "Overflow Actions", cat: 'blocks', kind: 'be', desc: "Connected pill rail for primary actions that springs open to reveal extra...", source: 'beui', screens: ['touch', 'self'], cats: ["blocks"] },
  { id: 'be-prediction-market', name: "Prediction Market", cat: 'blocks', kind: 'be', desc: "Animated market listing cards with outcome CTAs, probabilities and bookmarks, plus a...", source: 'beui', screens: ['touch', 'self'], cats: ["blocks"] },
  { id: 'be-project-folder', name: "Project Folder", cat: 'blocks', kind: 'be', desc: "An interactive project folder that opens its file fan on hover or focus, expands into a...", source: 'beui', screens: ['touch', 'self'], cats: ["blocks"] },
  { id: 'be-signup-form', name: "Sign Up Form", cat: 'blocks', kind: 'be', desc: "Composed sign-up form that flags a field only once it is left, then clears the moment...", source: 'beui', screens: ['touch', 'self'], cats: ["blocks"] },
  { id: 'be-swap', name: "Multi-chain Swap", cat: 'blocks', kind: 'be', desc: "Cross-chain swap widget with chain + token selectors, morphing views, animated flip and...", source: 'beui', screens: ['touch', 'self'], cats: ["blocks"] },
  { id: 'be-swipe-deck', name: "Swipe Deck", cat: 'blocks', kind: 'be', desc: "A stack of cards to swipe left or right, like a dating or discovery app. The top card...", source: 'beui', screens: ['touch', 'self'], cats: ["blocks"] },
  { id: 'be-swipeable-list', name: "Swipeable List", cat: 'blocks', kind: 'be', desc: "Mobile-style list rows that swipe left or right to reveal contextual action...", source: 'beui', screens: ['touch', 'self'], cats: ["blocks"] },
  { id: 'be-wallet-card', name: "Wallet Card", cat: 'blocks', kind: 'be', desc: "Wallet overview card with an account switcher and search that morph open from their...", source: 'beui', screens: ['touch', 'self'], cats: ["blocks"] },
  { id: 'be-bar-chart', name: "Bar Chart", cat: 'charts', kind: 'be', desc: "Grouped, stacked and horizontal bars that grow in, rescale and reorder with...", source: 'beui', screens: ['touch', 'self'], cats: ["charts"] },
  { id: 'be-bump-chart', name: "Bump Chart", cat: 'charts', kind: 'be', desc: "Animated rankings with curved paths, interactive rank dots, and...", source: 'beui', screens: ['touch', 'self'], cats: ["charts"] },
  { id: 'be-candlestick-chart', name: "Candlestick Chart", cat: 'charts', kind: 'be', desc: "Live OHLC candles with volume, a last-price line, and a crosshair...", source: 'beui', screens: ['touch', 'self'], cats: ["charts"] },
  { id: 'be-composition-chart', name: "Composition Chart", cat: 'charts', kind: 'be', desc: "Stacked bar and area shares with period tooltips and a compact interactive...", source: 'beui', screens: ['touch', 'self'], cats: ["charts"] },
  { id: 'be-donut-chart', name: "Donut Chart", cat: 'charts', kind: 'be', desc: "Rounded share segments with a linked center readout and...", source: 'beui', screens: ['touch', 'self'], cats: ["charts"] },
  { id: 'be-funnel-chart', name: "Funnel Chart", cat: 'charts', kind: 'be', desc: "Vertical and horizontal funnels with curved stages and animated number...", source: 'beui', screens: ['touch', 'self'], cats: ["charts"] },
  { id: 'be-heat-calendar', name: "Heat Calendar", cat: 'charts', kind: 'be', desc: "Composable activity calendar with Grid, Legend, and Tooltip parts, controlled range...", source: 'beui', screens: ['touch', 'self'], cats: ["charts"] },
  { id: 'be-line-chart', name: "Line Chart", cat: 'charts', kind: 'be', desc: "Line and area charts that morph with your data, with a snapping crosshair and value...", source: 'beui', screens: ['touch', 'self'], cats: ["charts"] },
  { id: 'be-liquidity-heatmap', name: "Liquidity Heatmap", cat: 'charts', kind: 'be', desc: "Animated liquidity bands across price and time, with a price trace and depth...", source: 'beui', screens: ['touch', 'self'], cats: ["charts"] },
  { id: 'be-order-book', name: "Order Book", cat: 'charts', kind: 'be', desc: "Animated order book with bid and ask depth, spread, and volume...", source: 'beui', screens: ['touch', 'self'], cats: ["charts"] },
  { id: 'be-price-target-fan', name: "Price Target Fan", cat: 'charts', kind: 'be', desc: "Composable price target chart with Header, Plot, SVG, Axes, History, Targets, Now,...", source: 'beui', screens: ['touch', 'self'], cats: ["charts"] },
  { id: 'be-returns-calendar', name: "Returns Calendar", cat: 'charts', kind: 'be', desc: "Composable monthly returns calendar with Grid and Tooltip parts, controlled month or...", source: 'beui', screens: ['touch', 'self'], cats: ["charts"] },
  { id: 'be-sankey-chart', name: "Sankey Chart", cat: 'charts', kind: 'be', desc: "Weighted flows between stages that draw in and morph with your...", source: 'beui', screens: ['touch', 'self'], cats: ["charts"] },
  { id: 'be-sparkline', name: "Sparkline", cat: 'charts', kind: 'be', desc: "A compact inline trend for stat cards and tables, with a change badge and optional...", source: 'beui', screens: ['touch', 'self'], cats: ["charts"] },
  { id: 'be-status-bar', name: "Status Bar", cat: 'charts', kind: 'be', desc: "Animated status history with rounded bars and period...", source: 'beui', screens: ['touch', 'self'], cats: ["charts"] },
  { id: 'be-treemap', name: "Treemap", cat: 'charts', kind: 'be', desc: "Proportional tiles that morph with your data, with value and share...", source: 'beui', screens: ['touch', 'self'], cats: ["charts"] },
  { id: 'be-volume-profile', name: "Volume Profile", cat: 'charts', kind: 'be', desc: "Animated volume by price, with point of control and value area...", source: 'beui', screens: ['touch', 'self'], cats: ["charts"] },
  { id: 'be-action-swap', name: "Action Swap", cat: 'components', kind: 'be', desc: "CTA button and slot primitives for swapping text and icons with blur...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-adaptive-stepper', name: "Adaptive Stepper", cat: 'components', kind: 'be', desc: "Composable numeric stepper whose fixed footprint adapts at its minimum and maximum...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-alert', name: "Animated Alert", cat: 'components', kind: 'be', desc: "Composable feedback with smooth...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-animated-badge', name: "Animated Badge", cat: 'components', kind: 'be', desc: "Status badge with animated state icons, pulse feedback and compact size...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-animated-sidebar', name: "Animated Sidebar", cat: 'components', kind: 'be', desc: "A composable application sidebar with morphing nested navigation that folds into an...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-animated-toast-stack', name: "Animated Toast Stack", cat: 'components', kind: 'be', desc: "Toasts in one morphing island: a pill that springs into a card, opens into a list on...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-arc-picker', name: "Arc Picker", cat: 'components', kind: 'be', desc: "Radial text picker with top, bottom, left or right curves, smooth wheel movement and...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-aspect-ratio', name: "Aspect Ratio", cat: 'components', kind: 'be', desc: "Responsive media with smooth aspect ratio...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-avatar-group', name: "Animated Avatar Group", cat: 'components', kind: 'be', desc: "Overlapping avatars that fan apart on hover, lift with a name tooltip, and expand from...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-before-after-slider', name: "Before After Slider", cat: 'components', kind: 'be', desc: "Compare two images with a draggable divider. Drag or click anywhere on the frame, use...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-bookshelf', name: "Bookshelf", cat: 'components', kind: 'be', desc: "A shelf of book spines. Click one and it slides out and turns in 3D to show its cover...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-bottom-sheet', name: "Bottom Sheet", cat: 'components', kind: 'be', desc: "Vaul-inspired draggable bottom sheet with snap points, inertia and glass...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-bounce-sidebar', name: "Bounce Sidebar", cat: 'components', kind: 'be', desc: "A vertical sidebar whose active dot jumps between destinations on a curved,...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-bouncy-accordion', name: "Bouncy Accordion", cat: 'components', kind: 'be', desc: "Single-open accordion with weighted spring layout, icon rows and reduced-motion-safe...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-breadcrumb', name: "Animated Breadcrumb", cat: 'components', kind: 'be', desc: "Composable breadcrumb navigation with soft path transitions, a hoverable overflow...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-card', name: "Card", cat: 'components', kind: 'be', desc: "Composable card with header, title, description, action, content and footer parts....", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-center-morph-modal', name: "Center Morph Modal", cat: 'components', kind: 'be', desc: "A composable modal whose full-size surface unfolds from its exact center toward every...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-checkbox', name: "Checkbox", cat: 'components', kind: 'be', desc: "Form choice control with a draw-on checkmark, spring press feedback and indeterminate...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-collapsible', name: "Animated Collapsible", cat: 'components', kind: 'be', desc: "Expandable content with a smooth...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-color-picker', name: "Color Picker", cat: 'components', kind: 'be', desc: "Composable color picker whose trigger chip morphs into the saturation and brightness...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-color-selector', name: "Animated Color Selector", cat: 'components', kind: 'be', desc: "Composable color swatches with a spring-gliding selection ring, press feedback, native...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-combobox', name: "Combobox", cat: 'components', kind: 'be', desc: "Searchable combobox with a morphing portal, grouped filtering, keyboard navigation, and...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-context-menu', name: "Animated Context Menu", cat: 'components', kind: 'be', desc: "Composable context-menu primitives with a pointer-origin clip morph, a gliding active...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-cylinder-carousel', name: "Cylinder Carousel", cat: 'components', kind: 'be', desc: "A carousel whose items line the inside of a cylinder, receding into the center and...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-date-range-picker', name: "Date Range Picker", cat: 'components', kind: 'be', desc: "Composable date range picker with opt-in single-date selection, root, trigger, popover...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-dock', name: "Dock", cat: 'components', kind: 'be', desc: "macOS-style dock with grouped actions and a gliding active...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-drawer', name: "Drawer", cat: 'components', kind: 'be', desc: "Side panel that slides in from the left or right with a spring, backdrop blur, body...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-dropdown-menu', name: "Dropdown Menu", cat: 'components', kind: 'be', desc: "Composable dropdown menu that opens from its trigger, with a gliding highlight,...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-expandable-control', name: "Expandable Control", cat: 'components', kind: 'be', desc: "Click-to-expand button and chip controls that reveal a label or trailing action through...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-expanding-arrow-button', name: "Animated CTA Buttons", cat: 'components', kind: 'be', desc: "Expressive call-to-action buttons with expanding, hold, and slide...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-file-tree', name: "File Tree", cat: 'components', kind: 'be', desc: "Composable file and folder primitives with springing branches, a gliding selection, and...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-input', name: "Input", cat: 'components', kind: 'be', desc: "Text input with label, left/right icons, optional stable error row, error shake and...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-loader', name: "Loader", cat: 'components', kind: 'be', desc: "Loading indicator with seventeen variants: spinner, dots, bars, dot-matrix, dither,...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-marquee', name: "Marquee", cat: 'components', kind: 'be', desc: "Infinite horizontal or vertical scroll with...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-morphing-modal', name: "Morphing Modal", cat: 'components', kind: 'be', desc: "Family-app-style modal. A single panel that morphs its height as you navigate between...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-multi-select', name: "Multi Select", cat: 'components', kind: 'be', desc: "Composable multi-select primitives with searchable options, removable animated tokens,...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-number', name: "Number Animation", cat: 'components', kind: 'be', desc: "Animated number primitives for count-up values, rolling tickers, and fixed-slot digit...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-pagination', name: "Animated Pagination", cat: 'components', kind: 'be', desc: "Page navigation with a gliding current-page pill, page numbers that slide as the window...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-popover', name: "Popover", cat: 'components', kind: 'be', desc: "Gooey popover whose panel oozes out of the trigger through an SVG goo filter with a...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-preview-rail', name: "Preview Rail", cat: 'components', kind: 'be', desc: "Codex app-inspired navigation rail with compact ticks that form a hover pyramid and...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-pull-to-refresh', name: "Pull to Refresh", cat: 'components', kind: 'be', desc: "Native-feeling pull-to-refresh container with drag resistance, threshold feedback and...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-qr-code', name: "QR Code", cat: 'components', kind: 'be', desc: "A rounded-dot QR code on canvas that builds itself piece by piece. Dots and finder eyes...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-radio', name: "Radio Group", cat: 'components', kind: 'be', desc: "Single-select choice control with a gliding layoutId indicator dot and spring press...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-range-slider', name: "Range Slider", cat: 'components', kind: 'be', desc: "Slider with tick dots and a vertical-bar thumb that bounces as it lands on each step....", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-select', name: "Select", cat: 'components', kind: 'be', desc: "Composable select primitives whose panel unfolds out of the trigger on one spring and...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-shader-background', name: "Shader Background", cat: 'components', kind: 'be', desc: "Canvas shader backgrounds (mesh gradient, grain, warp, waves, voronoi, dot orbit and...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-shared-layout-bg', name: "Shared Layout Background", cat: 'components', kind: 'be', desc: "A pill that glides between hovered items via motion\'s shared layout, with blur...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-sortable-stack', name: "Sortable List", cat: 'components', kind: 'be', desc: "Composable sortable list with group, item, drag handle, content and undo parts, plus a...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-switch', name: "Switch", cat: 'components', kind: 'be', desc: "Toggle with a spring-driven thumb and press...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-table', name: "Table", cat: 'components', kind: 'be', desc: "Virtualized data table that stays smooth at 10k+ rows, with sortable headers, row...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-tabs', name: "Tabs", cat: 'components', kind: 'be', desc: "Pill, segment or underline tabs with a spring layoutId indicator and optional...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-text-animation', name: "Text Animation", cat: 'components', kind: 'be', desc: "Animated text primitives for spring reveals, chromatic sweeps, shimmer loading states,...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-theme-toggle', name: "Theme Toggle", cat: 'components', kind: 'be', desc: "Theme toggle button that repaints the whole page through the View Transition API: a...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-tilt-card', name: "Tilt Card", cat: 'components', kind: 'be', desc: "3D perspective tilt on hover with cursor-tracked...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-timeline', name: "Timeline", cat: 'components', kind: 'be', desc: "A draggable timeline of dated events around a focused...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-tooltip', name: "Tooltip", cat: 'components', kind: 'be', desc: "Composable hover, focus and tap tooltip with a subtle scale and fade, collision-aware...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-wave-reveal', name: "Wave Reveal", cat: 'components', kind: 'be', desc: "Carries one screen into the next with a colourful wave: the card pulls toward the...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-wheel-picker', name: "Wheel Picker", cat: 'components', kind: 'be', desc: "iOS-style picker wheel: a 3D drum on native momentum scroll that snaps to the nearest...", source: 'beui', screens: ['touch', 'self'], cats: ["components"] },
  { id: 'be-add-to-cart', name: "Add to Cart", cat: 'micro', kind: 'be', desc: "An add to cart button that morphs into a quantity stepper: the pill resizes, minus and...", source: 'beui', screens: ['touch', 'self'], cats: ["micro"] },
  { id: 'be-bookmark-button', name: "Bookmark Button", cat: 'micro', kind: 'be', desc: "A save toggle that drops a filled ribbon into the bookmark from above, cuts a check...", source: 'beui', screens: ['touch', 'self'], cats: ["micro"] },
  { id: 'be-click-burst', name: "Click Burst", cat: 'micro', kind: 'be', desc: "Wrap any clickable element and each click throws a small burst of stars and dots from...", source: 'beui', screens: ['touch', 'self'], cats: ["micro"] },
  { id: 'be-confetti', name: "Confetti", cat: 'micro', kind: 'be', desc: "Confetti for success moments, called like a toast: confetti() from any handler throws a...", source: 'beui', screens: ['touch', 'self'], cats: ["micro"] },
  { id: 'be-copy-button', name: "Copy Button", cat: 'micro', kind: 'be', desc: "Copies text and confirms it: the pill tints, the icon blurs into a check that draws its...", source: 'beui', screens: ['touch', 'self'], cats: ["micro"] },
  { id: 'be-delete-button', name: "Delete Button", cat: 'micro', kind: 'be', desc: "A bin button that opens into a cross and a tick to confirm, then a spinner while it...", source: 'beui', screens: ['touch', 'self'], cats: ["micro"] },
  { id: 'be-download-button', name: "Download Button", cat: 'micro', kind: 'be', desc: "A download where the whole button is the progress bar: colour sweeps across with...", source: 'beui', screens: ['touch', 'self'], cats: ["micro"] },
  { id: 'be-follow-button', name: "Follow Button", cat: 'micro', kind: 'be', desc: "Follow in three beats: the pill closes into a circle with a spinner, a check draws...", source: 'beui', screens: ['touch', 'self'], cats: ["micro"] },
  { id: 'be-like-button', name: "Like Button", cat: 'micro', kind: 'be', desc: "A heart toggle that pops, throws a ring of sparks and rolls its count up when liked,...", source: 'beui', screens: ['touch', 'self'], cats: ["micro"] },
  { id: 'be-lock-toggle', name: "Lock Toggle", cat: 'micro', kind: 'be', desc: "A padlock whose shackle drops home with a knock as the body fills solid and the key...", source: 'beui', screens: ['touch', 'self'], cats: ["micro"] },
  { id: 'be-message-status', name: "Message Status", cat: 'micro', kind: 'be', desc: "Delivery badges for chat: a progress ring closes into a check badge, a second badge...", source: 'beui', screens: ['touch', 'self'], cats: ["micro"] },
  { id: 'be-mute-toggle', name: "Mute Toggle", cat: 'micro', kind: 'be', desc: "A speaker that recoils as its waves fold back in and a slash cuts through it, then...", source: 'beui', screens: ['touch', 'self'], cats: ["micro"] },
  { id: 'be-notification-bell', name: "Notification Bell", cat: 'micro', kind: 'be', desc: "A bell that swings from its top with ring waves and a lagging clapper; the badge pops...", source: 'beui', screens: ['touch', 'self'], cats: ["micro"] },
  { id: 'be-poll-vote', name: "Poll Vote", cat: 'micro', kind: 'be', desc: "A one-tap poll: your ring fills with a check, your bar leads a wave of bars to their...", source: 'beui', screens: ['touch', 'self'], cats: ["micro"] },
  { id: 'be-reaction-picker', name: "Reaction Picker", cat: 'micro', kind: 'be', desc: "A reaction button whose tray grows out of it in colour; the one you pick arcs onto the...", source: 'beui', screens: ['touch', 'self'], cats: ["micro"] },
  { id: 'be-refresh-button', name: "Refresh Button", cat: 'micro', kind: 'be', desc: "Arrows that wind back, spin up into a breathing spinner arc, then coast to land upright...", source: 'beui', screens: ['touch', 'self'], cats: ["micro"] },
  { id: 'be-send-button', name: "Send Button", cat: 'micro', kind: 'be', desc: "A send you can watch go: the paper plane winds up and takes off with a contrail, dots...", source: 'beui', screens: ['touch', 'self'], cats: ["micro"] },
  { id: 'be-share-button', name: "Share Button", cat: 'micro', kind: 'be', desc: "A round share button that fans its actions out on an arc, names each on hover, and...", source: 'beui', screens: ['touch', 'self'], cats: ["micro"] },
  { id: 'be-star-rating', name: "Star Rating", cat: 'micro', kind: 'be', desc: "A star rating where a new score waves down the row: stars hop and fill in turn, the...", source: 'beui', screens: ['touch', 'self'], cats: ["micro"] },
  { id: 'be-status-icon', name: "Status Icon", cat: 'micro', kind: 'be', desc: "One status icon that morphs instead of swapping: a breathing arc spins while syncing,...", source: 'beui', screens: ['touch', 'self'], cats: ["micro"] },
  { id: 'be-text-morph', name: "Text Morph", cat: 'micro', kind: 'be', desc: "Text that morphs between strings: shared letters glide into place while new ones spring...", source: 'beui', screens: ['touch', 'self'], cats: ["micro"] },
  { id: 'be-upvote-button', name: "Upvote Button", cat: 'micro', kind: 'be', desc: "A vote toggle that fills with colour from the bottom as the arrow shoots out the top, a...", source: 'beui', screens: ['touch', 'self'], cats: ["micro"] },
];


const isDarkSurface = (hex: string): boolean => {
  try {
    const h = hex.replace('#', '');
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return (r * 299 + g * 587 + b * 114) / 1000 < 128;
  } catch {
    return false;
  }
};

/** A bencho block lands on the board as its REAL interactive component (see BenchoLayer). */
export function buildBenchoNodes(_tokens: DesignTokens, c: { x: number; y: number }, block: BenchoBlock): SceneNode[] {
  return [
    {
      id: uid('ben'),
      name: block.name,
      type: 'card',
      kitId: 'bencho-block',
      cardTitle: BENCHO_TEXT[block.id],
      benchoBlock: BENCHO_DIRS[block.id] || block.id,
      /* Store the block's real board size (the layer renders bencho blocks at
         300x320 and re-fits the node on mount); an honest box lets placement
         clamp the true footprint into the visible band. */
      x: Math.round(c.x - 150),
      y: Math.round(c.y - 160),
      width: 300,
      height: 320,
      rotation: 0,
      scaleX: 1,
      scaleY: 1,
      fill: 'transparent',
      stroke: 'transparent',
      strokeWidth: 0,
      opacity: 1,
      blendMode: 'normal',
      visible: true,
      locked: false,
      effects: [],
      keyframes: {},
      staggerMs: 0,
    } as unknown as SceneNode,
  ];
}


/* Purpose shelves + screen filters: how the kit picker organises the 43.
   Purpose answers "what is it for"; screen answers "does it work on a
   foldable with no hover". Interaction type stays on each card. */
export type KitPurpose = 'sections' | 'textfx' | 'backgrounds' | 'inputs' | 'feedback' | 'navigation' | 'ambient';
export type KitScreen = 'touch' | 'hover' | 'self';

export const KIT_PURPOSES: [KitPurpose, string][] = [
  ['sections', 'Sections'],
  ['textfx', 'Text effects'],
  ['backgrounds', 'Backgrounds'],
  ['inputs', 'Inputs'],
  ['feedback', 'Feedback'],
  ['navigation', 'Navigation'],
  ['ambient', 'Ambient'],
];

const PURPOSE_OF: Record<string, KitPurpose> = {
  'label-input': 'inputs', 'one-time-code': 'inputs', 'search': 'inputs',
  'signature-pad': 'inputs', 'wake-slider': 'inputs', 'time-scrubber': 'inputs',
  'assignees': 'inputs', 'magnetic-select': 'inputs', 'aspect-ratio': 'inputs',
  'voice-note': 'inputs', 'todo-tower': 'inputs', 'checklist': 'inputs',
  'create-menu': 'inputs', 'slingshot': 'inputs', 'slide-to-confirm': 'inputs',
  'pull-to-refresh': 'inputs', 'dragging-ball': 'inputs', 'generate': 'inputs',
  'liquid-toggle': 'inputs',
  'like': 'feedback', 'emoji-reactions': 'feedback', 'toast-stack': 'feedback',
  'rolling-counter': 'feedback', 'palette': 'feedback', 'asset-swap': 'feedback',
  'image-compare': 'feedback', 'folding-bill': 'feedback', 'glass-bubble': 'feedback',
  'card-swap': 'navigation', 'carousel': 'navigation', 'image-accordion': 'navigation',
  'magnifying-dock': 'navigation', 'action-node': 'navigation', 'step-player': 'navigation',
  'now-playing': 'navigation', 'huddle': 'navigation',
  'particles': 'ambient', 'ascii-wake': 'ambient', 'eye-tracker': 'ambient',
  'heat-map': 'ambient', 'tilt-card': 'ambient', 'stacked-bars': 'ambient',
  'context-meter': 'ambient',
  'rb-split-text': 'textfx', 'rb-blur-text': 'textfx', 'rb-shiny-text': 'textfx', 'rb-gradient-text': 'textfx', 'rb-scramble-text': 'textfx', 'rb-rotating-text': 'textfx', 'rb-circular-text': 'textfx', 'rb-true-focus': 'textfx',
  'rb-aurora': 'backgrounds', 'rb-squares': 'backgrounds', 'rb-dot-grid': 'backgrounds', 'rb-waves': 'backgrounds', 'rb-beams': 'backgrounds', 'rb-lightning': 'backgrounds',
  'rb-decrypted-text': 'feedback', 'rb-animated-list': 'feedback',

};

const SELF_RUNNING = new Set(['particles', 'ascii-wake', 'carousel', 'now-playing']);

export const kitPurposeOf = (id: string): KitPurpose => PURPOSE_OF[id] ?? 'ambient';

export const kitScreensOf = (b: BenchoBlock): KitScreen[] =>
  b.screens ??
  (b.cat === 'hover'
    ? (SELF_RUNNING.has(b.id) ? ['hover', 'self'] : ['hover'])
    : (SELF_RUNNING.has(b.id) ? ['touch', 'self'] : ['touch']));

/* blocks.so sections drop as live iframe blocks (same frame path as LandingKit),
   with a card behind as the loading placeholder. */
export function buildBlockssoNodes(
  tokens: DesignTokens, c: { x: number; y: number }, block: BenchoBlock,
): SceneNode[] {
  const fam = block.cat;
  const base = buildCardNodes(tokens, c, {
    kitId: 'blocksso-section',
    eyebrow: 'BLOCKS.SO \u00b7 ' + fam.toUpperCase(),
    title: block.name,
    subtitle: 'blocks.so \u00b7 MIT',
    action: 'BLOCKS.SO \u2192',
  });
  const W = 420;
  const H = 262;
  return base.map((n) => ({
    ...n,
    width: W,
    height: H,
    x: Math.round(c.x - W / 2),
    y: Math.round(c.y - H / 2),
    bsId: block.id.replace(/^bs-/, ''),
    cornerRadius: 10,
  }));
}

export function buildBeuiNodes(
  tokens: DesignTokens, c: { x: number; y: number }, block: BenchoBlock,
): SceneNode[] {
  const fam = block.cat;
  const base = buildCardNodes(tokens, c, {
    kitId: 'beui-block',
    eyebrow: 'BEUI \u00b7 ' + fam.toUpperCase(),
    title: block.name,
    subtitle: 'beui.dev \u00b7 MIT',
    action: 'BEUI \u2192',
  });
  const W = 420;
  const H = 262;
  return base.map((n) => ({
    ...n,
    width: W,
    height: H,
    x: Math.round(c.x - W / 2),
    y: Math.round(c.y - H / 2),
    buId: block.id.replace(/^be-/, ''),
    /* Drop-as-default: BEUI blocks land as editable groups the same way
       Landkit items do (the mounted page reports its atoms once). */
    lkExplode: true,
    cornerRadius: 10,
  }));
}
