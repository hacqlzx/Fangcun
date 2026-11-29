/**
 * 全部工具卡的 13 张场景插画与六组色板。
 * 直接取自 docs/2-设计稿/设计终稿.html 的 CARD_ART，静态标记串只在本文件内联渲染。
 */

export interface ToolArt {
  readonly palette: string
  readonly svg: string
}

export const toolArt: Partial<Record<string, ToolArt>> = {
  wallpaper: {
    palette: 'blue',
    svg: '<rect x="16" y="37" width="128" height="81" rx="8" fill="var(--art-deep)"/><path d="M80 118v13m-19 0h38" stroke="var(--art-ink)" stroke-width="3"/><circle cx="55" cy="77" r="29" fill="var(--art-dark)"/><g stroke="var(--art-light)" stroke-width=".8" opacity=".8" fill="none"><circle cx="55" cy="77" r="23"/><circle cx="55" cy="77" r="18"/><circle cx="55" cy="77" r="13"/></g><circle cx="55" cy="77" r="8" fill="var(--art-light)"/><path d="M96 57h24m-24 15h35m-35 15h24m-24 15h24" stroke="var(--art-light)" stroke-width="3"/><path d="M96 72h35" stroke="var(--art-paper)" stroke-width="3"/>',
  },
  phone: {
    palette: 'blue',
    svg: '<rect x="68" y="36" width="72" height="94" rx="7" fill="var(--art-paper)" stroke="var(--art-ink)"/><rect x="80" y="54" width="47" height="22" rx="4" fill="var(--art-mid)"/><rect x="80" y="84" width="47" height="31" rx="4" fill="var(--art-light)"/><rect x="23" y="17" width="61" height="127" rx="13" fill="var(--art-ink)"/><rect x="28" y="22" width="51" height="117" rx="9" fill="var(--art-light)"/><path d="M28 93Q56 78 79 52v78q0 9-9 9H37q-9 0-9-9Z" fill="var(--art-mid)"/><path d="M28 110q23-23 51-12v32q0 9-9 9H37q-9 0-9-9Z" fill="var(--art-ink)" opacity=".7"/><path d="M45 30h17" stroke="var(--art-ink)" stroke-width="4"/>',
  },
  servers: {
    palette: 'sand',
    svg: '<rect x="17" y="36" width="126" height="91" rx="8" fill="var(--art-paper)" stroke="var(--art-ink)"/><path d="M17 55h126M53 55v72" stroke="var(--art-ink)" opacity=".7"/><rect x="25" y="64" width="20" height="7" rx="3" fill="var(--art-mid)"/><g fill="var(--art-ink)"><path d="M65 65h10l4 4h10v13H65Z"/><path d="M65 85h10l4 4h10v13H65Z"/><path d="M65 105h10l4 4h10v13H65Z"/></g><path d="M99 75h27m-27 20h27m-27 20h27" stroke="var(--art-ink)" stroke-width="3"/><rect x="103" y="19" width="47" height="31" rx="7" fill="var(--art-ink)"/><path d="M113 34h27m-20-6-6 6 6 6m13-12 6 6-6 6" stroke="var(--art-paper)" fill="none" stroke-width="2"/>',
  },
  clipboard: {
    palette: 'lavender',
    svg: '<rect x="34" y="22" width="85" height="119" rx="9" fill="var(--art-mid)"/><rect x="27" y="29" width="85" height="111" rx="8" fill="var(--art-paper)" stroke="var(--art-ink)"/><rect x="49" y="21" width="41" height="17" rx="5" fill="var(--art-ink)"/><path d="M59 21v-3a10 10 0 0 1 21 0v3" fill="none" stroke="var(--art-ink)" stroke-width="3"/><g fill="var(--art-light)"><rect x="38" y="48" width="63" height="24" rx="4"/><rect x="38" y="79" width="63" height="19" rx="4"/><rect x="38" y="105" width="63" height="19" rx="4"/></g><path d="M47 56h39m-39 8h26m-26 23h44m-44 26h34" stroke="var(--art-ink)" stroke-width="2.5"/><rect x="108" y="94" width="38" height="38" rx="9" fill="var(--art-ink)"/><path d="m127 103 3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1Z" fill="var(--art-paper)"/>',
  },
  network: {
    palette: 'teal',
    svg: '<path d="M80 49v24M36 100V82h88v18M80 82v18" fill="none" stroke="var(--art-ink)" stroke-width="2.5"/><rect x="43" y="23" width="74" height="43" rx="7" fill="var(--art-paper)" stroke="var(--art-ink)"/><path d="M66 40q14-15 28 0M72 46q8-8 16 0" fill="none" stroke="var(--art-ink)" stroke-width="2.5"/><circle cx="80" cy="52" r="2.5" fill="var(--art-ink)"/><g fill="var(--art-light)" stroke="var(--art-ink)"><rect x="16" y="101" width="39" height="29" rx="5"/><rect x="61" y="101" width="39" height="29" rx="5"/><rect x="106" y="101" width="39" height="29" rx="5"/></g><path d="M23 109h25v13H23zm45 0h25v13H68zm45 0h25v13h-25z" fill="var(--art-paper)"/><circle cx="80" cy="82" r="4" fill="var(--art-ink)"/>',
  },
  monitor: {
    palette: 'sage',
    svg: '<rect x="16" y="27" width="128" height="100" rx="9" fill="var(--art-paper)" stroke="var(--art-ink)"/><path d="M16 45h128" stroke="var(--art-ink)"/><g fill="var(--art-light)"><rect x="25" y="54" width="56" height="31" rx="4"/><rect x="88" y="54" width="47" height="31" rx="4"/><rect x="25" y="93" width="110" height="25" rx="4"/></g><path d="M32 75h9l6-12 8 15 7-7h11m-43 40 12-5 12 4 15-12 15 8 13-5 12 7 19-11" stroke="var(--art-ink)" fill="none" stroke-width="2.3"/><circle cx="111" cy="69" r="10" fill="none" stroke="var(--art-mid)" stroke-width="5"/><path d="M111 59a10 10 0 0 1 9 14" fill="none" stroke="var(--art-ink)" stroke-width="5"/><path d="M80 127v10m-20 0h40" stroke="var(--art-ink)" stroke-width="3"/>',
  },
  transfer: {
    palette: 'blue',
    svg: '<rect x="15" y="37" width="89" height="66" rx="7" fill="var(--art-paper)" stroke="var(--art-ink)"/><rect x="23" y="45" width="73" height="50" rx="3" fill="var(--art-light)"/><path d="M12 108h95l-7 8H19Z" fill="var(--art-ink)"/><rect x="110" y="64" width="34" height="71" rx="7" fill="var(--art-ink)"/><rect x="114" y="69" width="26" height="60" rx="4" fill="var(--art-light)"/><path d="M122 75h10" stroke="var(--art-ink)" stroke-width="2.5"/><rect x="66" y="57" width="49" height="33" rx="6" fill="var(--art-deep)"/><path d="M76 68h29m-6-5 6 5-6 5M105 80H76m6-5-6 5 6 5" fill="none" stroke="var(--art-paper)" stroke-width="2.2"/>',
  },
  automation: {
    palette: 'lavender',
    svg: '<path d="M80 46v17m0 22v15M80 90H40v15m40-15h40v15" fill="none" stroke="var(--art-ink)" stroke-width="2.3"/><rect x="50" y="16" width="60" height="33" rx="7" fill="var(--art-deep)"/><path d="m75 25 13 8-13 8Z" fill="var(--art-paper)"/><rect x="56" y="63" width="48" height="24" rx="6" fill="var(--art-paper)" stroke="var(--art-ink)"/><path d="M65 75h30" stroke="var(--art-ink)" stroke-width="2.5"/><g fill="var(--art-light)" stroke="var(--art-ink)"><rect x="22" y="105" width="36" height="33" rx="6"/><rect x="62" y="105" width="36" height="33" rx="6"/><rect x="102" y="105" width="36" height="33" rx="6"/></g><path d="m30 121 7 7 13-14m20 7 7 7 13-14m20 7 7 7 13-14" stroke="var(--art-ink)" fill="none" stroke-width="2.3"/>',
  },
  capture: {
    palette: 'sand',
    svg: '<rect x="20" y="28" width="119" height="99" rx="8" fill="var(--art-paper)" stroke="var(--art-ink)"/><rect x="30" y="40" width="99" height="76" rx="3" fill="var(--art-light)"/><circle cx="105" cy="57" r="10" fill="var(--art-mid)"/><path d="m30 107 31-36 23 25 15-16 30 27v9H30Z" fill="var(--art-mid)"/><path d="M40 63V49h14m53 0h14v14m0 34v13h-14m-53 0H40V97" fill="none" stroke="var(--art-deep)" stroke-width="3"/><rect x="91" y="104" width="55" height="36" rx="7" fill="var(--art-deep)"/><path d="m102 130 9-17 9 17m-15-5h12m6-7h13m-13 7h13" fill="none" stroke="var(--art-paper)" stroke-width="2"/>',
  },
  devtools: {
    palette: 'slate',
    svg: '<rect x="15" y="32" width="130" height="97" rx="8" fill="var(--art-deep)"/><path d="M15 51h130" stroke="var(--art-light)" opacity=".5"/><g fill="var(--art-light)"><circle cx="25" cy="42" r="2.4"/><circle cx="34" cy="42" r="2.4"/><circle cx="43" cy="42" r="2.4"/></g><path d="M52 63h-6v15l-6 4 6 4v15h6m56-38h6v15l6 4-6 4v15h-6" fill="none" stroke="var(--art-paper)" stroke-width="3"/><path d="M63 68h28M68 79h24M63 90h32m-27 11h19" stroke="var(--art-light)" stroke-width="3"/><path d="M63 68h12m-7 11h7m-12 11h12" stroke="var(--art-mid)" stroke-width="3"/>',
  },
  services: {
    palette: 'teal',
    svg: '<rect x="17" y="29" width="126" height="102" rx="8" fill="var(--art-paper)" stroke="var(--art-ink)"/><path d="M17 47h126" stroke="var(--art-ink)"/><g fill="var(--art-light)"><rect x="27" y="57" width="48" height="27" rx="5"/><rect x="85" y="57" width="48" height="27" rx="5"/><rect x="27" y="94" width="48" height="27" rx="5"/><rect x="85" y="94" width="48" height="27" rx="5"/></g><g fill="var(--art-ink)"><rect x="34" y="65" width="15" height="12" rx="2"/><rect x="92" y="65" width="15" height="12" rx="2"/><rect x="34" y="102" width="15" height="12" rx="2"/><rect x="92" y="102" width="15" height="12" rx="2"/><circle cx="65" cy="70" r="3"/><circle cx="123" cy="70" r="3"/><circle cx="65" cy="107" r="3"/><circle cx="123" cy="107" r="3"/></g>',
  },
  notes: {
    palette: 'sage',
    svg: '<rect x="43" y="31" width="92" height="111" rx="9" fill="var(--art-mid)" opacity=".72"/><rect x="24" y="21" width="92" height="112" rx="9" fill="var(--art-paper)" stroke="var(--art-ink)" stroke-width="2.5"/><path d="M43 21v112" stroke="var(--art-ink)" stroke-width="1.5" opacity=".5"/><path d="M99 21v33l-8-6-8 6V21Z" fill="var(--art-deep)"/><rect x="53" y="58" width="47" height="28" rx="4" fill="var(--art-light)"/><path d="M61 68h31M61 76h21" stroke="var(--art-ink)" stroke-width="2.3"/><path d="M53 99h47M53 109h32M53 119h40" stroke="var(--art-ink)" stroke-width="2.5" opacity=".8"/><g transform="rotate(14 129 95)"><rect x="121" y="58" width="13" height="63" rx="3" fill="var(--art-deep)"/><path d="M121 121h13l-6.5 13Z" fill="var(--art-paper)" stroke="var(--art-ink)" stroke-width="2"/><path d="M121 71h13" stroke="var(--art-light)" stroke-width="2"/></g>',
  },
  reader: {
    palette: 'slate',
    svg: '<rect x="22" y="25" width="115" height="112" rx="8" fill="var(--art-paper)" stroke="var(--art-ink)"/><path d="M22 44h115M53 44v93" stroke="var(--art-ink)" opacity=".7"/><path d="M30 55h15m-15 11h11m-11 11h15m-15 11h10" stroke="var(--art-mid)" stroke-width="3"/><path d="M64 61h50" stroke="var(--art-deep)" stroke-width="4"/><path d="M64 75h61m-61 9h47" stroke="var(--art-ink)" stroke-width="2.5"/><rect x="63" y="94" width="63" height="30" rx="4" fill="var(--art-light)"/><path d="m75 102-5 6 5 6m16-12 5 6-5 6m-7-12-3 12" fill="none" stroke="var(--art-ink)" stroke-width="2"/><rect x="101" y="12" width="45" height="30" rx="6" fill="var(--art-deep)"/><path d="M108 33V21l6 7 6-7v12m6-6 5 5 5-5m-5-7v12" fill="none" stroke="var(--art-paper)" stroke-width="2"/>',
  },
}
