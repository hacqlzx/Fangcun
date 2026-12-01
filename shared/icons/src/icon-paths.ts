/** 方寸图标母版：24 格网格、1.7 描边、圆角端点，路径仅使用仓库内静态 SVG。 */

export const iconPaths = {
  logo: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><rect x="9" y="9" width="6" height="6" rx="1.5" fill="currentColor" stroke="none"/>',
  home: '<path d="m3.5 10 7-5.7a2.4 2.4 0 0 1 3 0l7 5.7"/><path d="M5.5 8.5v10a2 2 0 0 0 2 2H10v-6h4v6h2.5a2 2 0 0 0 2-2v-10"/>',
  star: '<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.9Z"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.3 15.3 4.7 4.7"/>',
  sun: '<circle cx="12" cy="12" r="3.5"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7m10 10 1.4 1.4m0-12.8L17 7M7 17l-1.4 1.4"/>',
  moon: '<path d="M20 14.3A8.5 8.5 0 0 1 9.7 4a8.5 8.5 0 1 0 10.3 10.3Z"/>',
  settings:
    '<path d="M4 7.5h7m6 0h3M4 16.5h3m6 0h7"/><circle cx="14" cy="7.5" r="3"/><circle cx="10" cy="16.5" r="3"/>',
  menu: '<path d="M4.5 6.5h15M4.5 12h15M4.5 17.5h15"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  arrowLeft: '<path d="M20 12H4m6-6-6 6 6 6"/>',
  arrowUp: '<path d="M12 20V4m-6 6 6-6 6 6"/>',
  arrowDown: '<path d="M12 4v16m-6-6 6 6 6-6"/>',
  chevron: '<path d="m6.5 9 5.5 5.5L17.5 9"/>',
  chevronRight: '<path d="m9 6.5 5.5 5.5L9 17.5"/>',
  chevronLeft: '<path d="m15 6.5-5.5 5.5 5.5 5.5"/>',
  chevronUp: '<path d="m6.5 15 5.5-5.5 5.5 5.5"/>',
  disc: '<circle cx="12" cy="12" r="8.5" fill="currentColor" fill-opacity=".06"/><circle cx="12" cy="12" r="2.5"/><path d="M12 6.5a5.5 5.5 0 0 1 5.5 5.5M6.5 12a5.5 5.5 0 0 0 5.5 5.5"/>',
  phone:
    '<rect x="6.5" y="3" width="11" height="18" rx="3" fill="currentColor" fill-opacity=".06"/><path d="M10 5.5h4M10.5 18h3"/>',
  folder:
    '<path d="M3.5 7a2 2 0 0 1 2-2H9l2 2h7.5a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/><path d="M3.5 10h17"/>',
  folderOpen:
    '<path d="M3.5 10V7a2 2 0 0 1 2-2H9l2 2h7.5a2 2 0 0 1 2 2v1"/><path d="M3.5 10h17l-1.9 8.4a2 2 0 0 1-2 1.6H7.4a2 2 0 0 1-2-1.6Z"/>',
  folderPlus:
    '<path d="M3.5 7a2 2 0 0 1 2-2H9l2 2h7.5a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/><path d="M9 13.5h6M12 10.5v6"/>',
  server:
    '<rect x="3.5" y="4" width="17" height="6" rx="2" fill="currentColor" fill-opacity=".06"/><rect x="3.5" y="14" width="17" height="6" rx="2" fill="currentColor" fill-opacity=".06"/><path d="M12 7h5M12 17h5"/><g fill="currentColor" stroke="none"><circle cx="7" cy="7" r="1"/><circle cx="7" cy="17" r="1"/></g>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2.5"/><rect x="9.5" y="9.5" width="5" height="5" rx="1" fill="currentColor" fill-opacity=".1"/><path d="M9 3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3"/>',
  desktop:
    '<rect x="3" y="4" width="18" height="12.5" rx="2.5" fill="currentColor" fill-opacity=".06"/><path d="M12 16.5V21M8 21h8"/>',
  activity: '<path d="M3 12h4l2.5-7 5 14 2.5-7h4"/>',
  code: '<path d="m7.5 8-4 4 4 4m9-8 4 4-4 4M14 4l-4 16"/>',
  network:
    '<rect x="9" y="3.5" width="6" height="5" rx="1.5"/><rect x="3" y="15.5" width="6" height="5" rx="1.5"/><rect x="15" y="15.5" width="6" height="5" rx="1.5"/><path d="M12 8.5V12m-6 3.5V14a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1.5"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
  history: '<path d="M4 4v5h5"/><path d="M4.5 9a8 8 0 1 1-.3 5.5"/><path d="M12 7.5V12l3 2"/>',
  wifi: '<path d="M3 8.5a14 14 0 0 1 18 0M6.3 12a9 9 0 0 1 11.4 0m-8.1 3.5a4 4 0 0 1 4.8 0"/><circle cx="12" cy="19" r="1" fill="currentColor" stroke="none"/>',
  grid: '<rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1.7"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="1.7"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="1.7"/><rect x="14" y="14" width="6.5" height="6.5" rx="1.7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  zap: '<path d="m13.5 3-9 11h6.8l-.8 7 9-11h-6.8Z"/>',
  refresh:
    '<path d="M20 4.5V10h-5.5M4 19.5V14h5.5"/><path d="M19.5 10A7.8 7.8 0 0 0 6 6.5L4 9m16 6-2 2.5A7.8 7.8 0 0 1 4.5 14"/>',
  check: '<path d="m5 12 4.5 4.5L19 7"/>',
  copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 5.5A2 2 0 0 0 13.5 3.5h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2"/>',
  file: '<path d="M13.5 3.5h-7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-9Z"/><path d="M13.5 3.5v6h6M8.5 13h7m-7 3.5h5"/>',
  play: '<path d="m8 4.8 11.5 7.2L8 19.2Z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="3"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  upload:
    '<path d="M12 15V3.5M7.5 8 12 3.5 16.5 8"/><path d="M4 15v3.5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V15"/>',
  download:
    '<path d="M12 3.5V15m-4.5-4.5L12 15l4.5-4.5"/><path d="M4 15v3.5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V15"/>',
  link: '<path d="m9 15 6-6M8 9l-2 2a4.2 4.2 0 0 0 6 6l2-2M10 9l2-2a4.2 4.2 0 0 1 6 6l-2 2"/>',
  minus: '<path d="M5 12h14"/>',
  maximize: '<rect x="5" y="5" width="14" height="14" rx="1.5"/>',
  restore:
    '<rect x="4" y="8" width="12" height="12" rx="1.5"/><path d="M8 4h10.5A1.5 1.5 0 0 1 20 5.5V16"/>',
  close: '<path d="m6.5 6.5 11 11m0-11-11 11"/>',
  trash: '<path d="M4.5 7h15M9 7V4.5h6V7m-8.5 0 1 13h9l1-13M10 11v5M14 11v5"/>',
  transfer: '<path d="M3.5 7h17m-4-4 4 4-4 4M20.5 17h-17m4-4-4 4 4 4"/>',
  workflow:
    '<rect x="3.5" y="3.5" width="6" height="6" rx="1.5"/><rect x="14.5" y="14.5" width="6" height="6" rx="1.5" fill="currentColor" fill-opacity=".1"/><path d="M9.5 6.5h6a2 2 0 0 1 2 2v6m-11-5v6a2 2 0 0 0 2 2h6"/>',
  book: '<path d="M12 5.5C9.5 3.8 6 3.4 3.5 4.5v14c2.5-1.1 6-.7 8.5 1 2.5-1.7 6-2.1 8.5-1v-14c-2.5-1.1-6-.7-8.5 1Zm0 0v14"/><path d="M6.5 8.5c.9-.1 1.7 0 2.5.3m6 0c.8-.3 1.6-.4 2.5-.3"/>',
  note: '<path d="M7 3.5h12v17H7A2.5 2.5 0 0 1 4.5 18V6A2.5 2.5 0 0 1 7 3.5Z" fill="currentColor" fill-opacity=".06"/><path d="M8 3.5v17M12 8h3.5M12 11.5h3.5"/>',
  lock: '<rect x="4.5" y="10" width="15" height="10.5" rx="2.5" fill="currentColor" fill-opacity=".06"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3"/>',
  unlock:
    '<rect x="4.5" y="10" width="15" height="10.5" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 7.5-2M12 14v3"/>',
  sparkle:
    '<path d="M10 3.5c.7 5 2 6.3 7 7-5 .7-6.3 2-7 7-.7-5-2-6.3-7-7 5-.7 6.3-2 7-7Z"/><path d="M18 14.5c.3 2.5 1 3.2 3.5 3.5-2.5.3-3.2 1-3.5 3.5-.3-2.5-1-3.2-3.5-3.5 2.5-.3 3.2-1 3.5-3.5Z"/>',
  imagegen:
    '<path d="M11.5 5.5h-6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-6"/><path d="m3.5 17 5-5 5 5 2.5-2.5 4.5 4"/><circle cx="8" cy="9" r="1" fill="currentColor" stroke="none"/><path d="M17.5 2.5c.4 3.2 1.3 4.1 4.5 4.5-3.2.4-4.1 1.3-4.5 4.5-.4-3.2-1.3-4.1-4.5-4.5 3.2-.4 4.1-1.3 4.5-4.5Z"/>',
  eye: '<path d="M2.5 12c2.5-4 5.7-6 9.5-6s7 2 9.5 6c-2.5 4-5.7 6-9.5 6s-7-2-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/>',
  eyeOff:
    '<path d="m4 4 16 16M9.5 6.3A10.6 10.6 0 0 1 12 6c3.8 0 7 2 9.5 6a19 19 0 0 1-2.5 3.2M6.2 7.5A18.5 18.5 0 0 0 2.5 12c2.5 4 5.7 6 9.5 6 1.5 0 2.9-.3 4.2-.9M9.6 11.3a2.5 2.5 0 0 0 3.1 3.1"/>',
  external:
    '<path d="M13.5 4h6.5v6.5M20 4l-9 9"/><path d="M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  clipboard:
    '<path d="M8.5 5.5H7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-11a2 2 0 0 0-2-2h-1.5"/><rect x="8.5" y="3" width="7" height="5" rx="1.5"/><path d="M9 12h6m-6 4h4"/>',
  more: '<g fill="currentColor" stroke="none"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></g>',
  edit: '<path d="m14.5 5 4.5 4.5M4 20l1-5L16 4a2 2 0 0 1 2.8 0L20 5.2a2 2 0 0 1 0 2.8L9 19Z"/>',
  send: '<path d="m3.5 10 17-6.5-6.5 17-3-7.5Z"/><path d="m11 13 9.5-9.5"/>',
  receive: '<path d="m20.5 14-17 6.5 6.5-17 3 7.5Z"/><path d="m13 11-9.5 9.5"/>',
  qr: '<rect x="3.5" y="3.5" width="6" height="6" rx="1"/><rect x="14.5" y="3.5" width="6" height="6" rx="1"/><rect x="3.5" y="14.5" width="6" height="6" rx="1"/><path d="M14.5 14.5h2v2h-2zM20.5 14.5v3M14.5 20.5h3m3-1v1"/>',
  text: '<path d="M4.5 5h15M4.5 9.5h15M4.5 14h15M4.5 18.5h10"/>',
  device: '<rect x="3.5" y="5" width="17" height="12" rx="2.5"/><path d="M8.5 21h7M12 17v4"/>',
  pip: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><rect x="12" y="11.5" width="6" height="5" rx="1" fill="currentColor" stroke="none"/>',
  tasks:
    '<rect x="4" y="4" width="16" height="5.5" rx="1.5"/><rect x="4" y="13" width="16" height="5.5" rx="1.5"/><path d="M8 21.5h8"/>',
  volumeUp:
    '<path d="M10.5 4.5 5.5 9H3v6h2.5l5 4.5Z"/><path d="M15 8.5a5 5 0 0 1 0 7m3-10a9 9 0 0 1 0 13"/>',
  volumeDown: '<path d="M10.5 4.5 5.5 9H3v6h2.5l5 4.5Z"/><path d="M15 8.5a5 5 0 0 1 0 7"/>',
  volumeOff: '<path d="M10.5 4.5 5.5 9H3v6h2.5l5 4.5Z"/><path d="m16 9 5 6m0-6-5 6"/>',
  rotate:
    '<rect x="8" y="4" width="8" height="16" rx="2"/><path d="M4 9V4m0 5h3.5M20 15v5m0-5h-3.5"/>',
  log: '<rect x="4.5" y="3.5" width="15" height="17" rx="2.5"/><path d="M8.5 8h7m-7 4h7m-7 4H13"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5"/><circle cx="12" cy="7.5" r="1" fill="currentColor" stroke="none"/>',
  camera:
    '<path d="M8 6.5 9.5 4h5L16 6.5h2.5a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-10a2 2 0 0 1 2-2Z"/><circle cx="12" cy="13" r="3.5"/>',
  image:
    '<rect x="3.5" y="3.5" width="17" height="17" rx="2.5"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m3.5 17 5-5 5 5 2.5-2.5 4.5 4"/>',
  globe:
    '<circle cx="12" cy="12" r="8.5"/><ellipse cx="12" cy="12" rx="3.5" ry="8.5"/><path d="M3.5 12h17"/>',
  music:
    '<path d="M9 17V6l10-2v11M9 9l10-2"/><ellipse cx="6" cy="17.5" rx="3" ry="2.5"/><ellipse cx="16" cy="15.5" rx="3" ry="2.5"/>',
  calendar:
    '<rect x="4" y="5.5" width="16" height="15" rx="2.5"/><path d="M8 3v5M16 3v5M4 10.5h16M8 14.5h2m4 0h2m-8 3h2"/>',
  cloudSun:
    '<path d="M4 11a4 4 0 1 1 7-5M3 4l1.5 1.5M8 2v1M2 9h1"/><path d="M8.5 20a4 4 0 0 1-.2-8 5.5 5.5 0 0 1 10.4 1 3.5 3.5 0 0 1-.2 7Z"/>',
  message:
    '<path d="M20.5 14.5a2 2 0 0 1-2 2h-9l-5 4v-4a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z"/><path d="M7 8h9m-9 4h6"/>',
  map: '<path d="m9 4-6 2v14l6-2 6 2 6-2V4l-6 2Zm0 0v14m6-12v14"/>',
  signal: '<path d="M4 20v-3m5 3v-7m5 7V9m5 11V5" stroke-width="2.5"/>',
  wifiFull: '<path d="M3.5 8.5a13.5 13.5 0 0 1 17 0L12 19Z" fill="currentColor" stroke="none"/>',
  battery:
    '<rect x="2.5" y="7" width="17" height="10" rx="2.5"/><path d="M22 10.5v3"/><rect x="5" y="9.5" width="11" height="5" rx="1" fill="currentColor" stroke="none"/>',
  scan: '<path d="M8 3.5H5.5a2 2 0 0 0-2 2V8m13-4.5h2.5a2 2 0 0 1 2 2V8M3.5 16v2.5a2 2 0 0 0 2 2H8m8 0h2.5a2 2 0 0 0 2-2V16M7 12h10"/>',
  router:
    '<rect x="3.5" y="11" width="17" height="9" rx="2.5"/><path d="M7 11V4M17 11V4M8 15.5h.01M12 15.5h4"/>',
  printer:
    '<path d="M7 8V3.5h10V8M7 17H5.5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h13a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2H17"/><path d="M7 14h10v6.5H7zM16.5 11h.01"/>',
  database:
    '<ellipse cx="12" cy="6" rx="7.5" ry="3"/><path d="M4.5 6v12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6M4.5 12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3"/>',
  gauge:
    '<path d="M5.6 18.4a9 9 0 1 1 12.8 0M7 18.5h10M12 12l4-4M6 12H5m14 0h-1M12 5v1"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
  plug: '<path d="M8.5 3.5v5m7-5v5m-9 0h11V12a5.5 5.5 0 0 1-11 0ZM12 17.5v4"/>',
  alert:
    '<path d="M10.3 4.5a2 2 0 0 1 3.4 0l7 12.5a2 2 0 0 1-1.7 3H5a2 2 0 0 1-1.7-3Z"/><path d="M12 9v4"/><circle cx="12" cy="16.5" r="1" fill="currentColor" stroke="none"/>',
  braces:
    '<path d="M9 3.5H7.5a2 2 0 0 0-2 2V9c0 1.5-1 3-2.5 3 1.5 0 2.5 1.5 2.5 3v3.5a2 2 0 0 0 2 2H9m6-17h1.5a2 2 0 0 1 2 2V9c0 1.5 1 3 2.5 3-1.5 0-2.5 1.5-2.5 3v3.5a2 2 0 0 1-2 2H15"/>',
  regex:
    '<path d="M15.5 3.5v9M11.5 6l8 4m0-4-8 4"/><circle cx="6" cy="17.5" r="1.5" fill="currentColor" stroke="none"/>',
  diff: '<path d="M4 4.5h7m-7 4h5M4 16h7m-7 4h5M17 4v6m-3-3h6M14 18h6"/>',
  expand: '<path d="M9 3.5H3.5V9M15 3.5h5.5V9M9 20.5H3.5V15M15 20.5h5.5V15"/>',
  collapse: '<path d="M3.5 9H9V3.5M20.5 9H15V3.5M3.5 15H9v5.5M20.5 15H15v5.5"/>',
  memory:
    '<rect x="3" y="6.5" width="18" height="11" rx="2"/><path d="M7 10v4m5-4v4m5-4v4M7 17.5V21m5-3.5V21m5-3.5V21M7 3v3.5m5-3.5v3.5M17 3v3.5"/>',
  disk: '<rect x="4" y="3.5" width="16" height="17" rx="2.5"/><circle cx="12" cy="11" r="4.5"/><path d="m12 11 4 4M7.5 17.5h.01"/>',
  gpu: '<rect x="3.5" y="5" width="17" height="13" rx="2"/><circle cx="9" cy="11.5" r="3"/><path d="M15 8.5h2M15 11.5h2M15 14.5h2M7 18v3M11 18v3M15 18v3"/>',
  key: '<circle cx="8" cy="15.5" r="4.5"/><path d="m11.2 12.3 9.3-9.3M16.5 7l3 3M19 4.5l2 2"/>',
  terminal: '<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="m7 9 3 3-3 3m7 0h3"/>',
  pin: '<path d="M9 3.5h6v6l3 4v2H6v-2l3-4Z"/><path d="M12 15.5v6"/>',
  panelLeft:
    '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M9 4.5v15M6 8.5h.01M6 12h.01"/>',
  filePdf:
    '<path d="M13.5 3.5h-7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-9Z"/><path d="M13.5 3.5v6h6M8 17v-5h1.5a1.5 1.5 0 0 1 0 3H8m5-3h3m-3 0v5m0-2.5h2.5"/>',
  zoomIn: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.3 15.3 4.7 4.7M7.5 10.5h6m-3-3v6"/>',
  zoomOut: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.3 15.3 4.7 4.7M7.5 10.5h6"/>',
  bold: '<path d="M7 4h6a4 4 0 0 1 0 8H7Zm0 8h7a4 4 0 0 1 0 8H7Z"/>',
  italic: '<path d="M10 4h8M6 20h8M15 4 9 20"/>',
  strikethrough:
    '<path d="M17 6c-1-1.5-2.8-2.5-5-2.5-3 0-5 1.5-5 4 0 1 .4 1.8 1.2 2.5M4 12h16m-4 2c.7.7 1 1.4 1 2.5 0 2.5-2 4-5 4-2.2 0-4-1-5-2.5"/>',
  list: '<path d="M9 5h11M9 12h11M9 19h11"/><g fill="currentColor" stroke="none"><circle cx="4" cy="5" r="1.2"/><circle cx="4" cy="12" r="1.2"/><circle cx="4" cy="19" r="1.2"/></g>',
  listOrdered:
    '<path d="M10 5h10M10 12h10M10 19h10M3 3.5h1.5v5M3 12a1.5 1.5 0 0 1 3 0c0 1-3 2.5-3 4h3M3 19h2a1 1 0 0 1 0 2H3"/>',
  listCheck:
    '<path d="m3 5 1.5 1.5L7 4m3 1.5h10M3 12l1.5 1.5L7 11m3 1.5h10M3 19l1.5 1.5L7 18m3 1.5h10"/>',
  checkSquare: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="m7.5 12 3 3 6-6"/>',
  checkCircle: '<circle cx="12" cy="12" r="8.5"/><path d="m8 12 2.5 2.5L16 9"/>',
  help: '<circle cx="12" cy="12" r="8.5"/><path d="M9.5 9a2.5 2.5 0 1 1 4 2c-1 .7-1.5 1-1.5 2"/><circle cx="12" cy="16.5" r="1" fill="currentColor" stroke="none"/>',
  save: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H16l4 4v10.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5Z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
  filter: '<path d="M3.5 5h17l-6.5 8v6l-4 2v-8Z"/>',
  sort: '<path d="M7 4v16m-3-3 3 3 3-3M13 5h7M13 10h5M13 15h3"/>',
  bell: '<path d="M5 16.5h14l-2-3V9a5 5 0 0 0-10 0v4.5ZM10 20a2.5 2.5 0 0 0 4 0"/>',
  shield:
    '<path d="m12 3 8 3.5V12c0 4.5-3.5 7.5-8 9-4.5-1.5-8-4.5-8-9V6.5Z"/><path d="m8.5 11.5 2.5 2.5 4.5-4.5"/>',
  power: '<path d="M12 3v8M7 5.5a8 8 0 1 0 10 0"/>',
  grip: '<g fill="currentColor" stroke="none"><circle cx="9" cy="5" r="1.2"/><circle cx="15" cy="5" r="1.2"/><circle cx="9" cy="12" r="1.2"/><circle cx="15" cy="12" r="1.2"/><circle cx="9" cy="19" r="1.2"/><circle cx="15" cy="19" r="1.2"/></g>',
  google:
    '<path d="M20.5 12.2c0-.7-.1-1.3-.2-1.9H12v3.6h4.8a4.1 4.1 0 0 1-1.8 2.7v2.3h2.9c1.7-1.6 2.6-3.9 2.6-6.7z"/><path d="M12 21c2.4 0 4.5-.8 5.9-2.1l-2.9-2.3c-.8.5-1.8.9-3 .9-2.3 0-4.3-1.6-5-3.7H4v2.4A9 9 0 0 0 12 21z"/><path d="M7 13.8a5.4 5.4 0 0 1 0-3.5V7.9H4a9 9 0 0 0 0 8.2z"/><path d="M12 6.4c1.3 0 2.5.5 3.4 1.3l2.5-2.5A9 9 0 0 0 4 7.9l3 2.4c.7-2.1 2.7-3.9 5-3.9z"/>',
} as const

export type IconName = keyof typeof iconPaths
export const iconNames = Object.keys(iconPaths) as IconName[]
