let sceneUid = 0;

const SCENES = {
  sunset: (u) => `
    <defs>
      <linearGradient id="${u}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F6C08A"/><stop offset=".45" stop-color="#EC7B52"/><stop offset="1" stop-color="#6B3340"/></linearGradient>
      <linearGradient id="${u}sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#C45B43"/><stop offset=".4" stop-color="#3F3B4A"/><stop offset="1" stop-color="#131C27"/></linearGradient>
    </defs>
    <rect width="400" height="240" fill="url(#${u}sky)"/>
    <circle cx="250" cy="112" r="64" fill="#FFD9A6" opacity=".14"/>
    <circle cx="250" cy="112" r="40" fill="#FFDCAE"/>
    <path d="M0 142 C70 138 130 146 200 142 C280 137 340 143 400 139 V240 H0Z" fill="url(#${u}sea)"/>
    <path d="M0 142 C80 136 150 148 230 143 C300 139 350 143 400 140 V148 C330 150 280 147 220 150 C140 154 80 146 0 150Z" fill="#2B2635" opacity=".6"/>
    <g fill="#FFD9A6">
      <rect x="232" y="153" width="36" height="3" rx="1.5" opacity=".85"/>
      <rect x="240" y="163" width="28" height="2.4" rx="1.2" opacity=".6"/>
      <rect x="224" y="175" width="46" height="3" rx="1.5" opacity=".48"/>
      <rect x="244" y="190" width="26" height="2.2" rx="1.1" opacity=".38"/>
      <rect x="210" y="206" width="48" height="2.6" rx="1.3" opacity=".26"/>
      <rect x="252" y="221" width="22" height="2" rx="1" opacity=".2"/>
    </g>
    <path d="M0 240 V178 C34 166 70 168 104 186 C136 203 160 216 190 240Z" fill="#12161C"/>
    <path d="M400 240 V154 C366 158 344 170 322 188 C306 202 298 220 294 240Z" fill="#141A21"/>
    <path d="M314 86 q7 -7 14 0 M328 79 q6 -6 12 0 M298 94 q5 -5 10 0" stroke="#422A35" stroke-width="2" fill="none" stroke-linecap="round"/>
  `,
  forest: (u) => `
    <defs>
      <linearGradient id="${u}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#DCE6DD"/><stop offset=".6" stop-color="#EDF0E4"/><stop offset="1" stop-color="#C9D6C9"/></linearGradient>
      <linearGradient id="${u}mist" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F4F5EC" stop-opacity="0"/><stop offset=".5" stop-color="#F4F5EC" stop-opacity=".85"/><stop offset="1" stop-color="#F4F5EC" stop-opacity="0"/></linearGradient>
    </defs>
    <rect width="400" height="240" fill="url(#${u}sky)"/>
    <circle cx="292" cy="62" r="30" fill="#FBF6E8" opacity=".85"/>
    <path d="M0 170 C60 138 110 150 160 160 C220 172 270 142 330 154 C360 160 384 166 400 162 V240 H0Z" fill="#A9BFB2"/>
    <g fill="#7E9B8D">
      <path d="M28 200 L48 116 L68 200Z"/><path d="M74 200 L96 98 L118 200Z"/><path d="M128 204 L146 132 L164 204Z"/><path d="M278 200 L300 104 L322 200Z"/><path d="M330 204 L350 124 L370 204Z"/>
    </g>
    <rect x="0" y="146" width="400" height="58" fill="url(#${u}mist)"/>
    <g fill="#3F6457">
      <path d="M6 240 L30 128 L54 240Z"/><path d="M44 240 L72 96 L100 240Z"/><path d="M94 240 L116 142 L138 240Z"/><path d="M144 240 L170 110 L196 240Z"/><path d="M188 240 L210 154 L232 240Z"/><path d="M238 240 L266 118 L294 240Z"/><path d="M286 240 L312 100 L338 240Z"/><path d="M332 240 L356 136 L380 240Z"/><path d="M370 240 L392 150 L414 240Z"/>
    </g>
    <g fill="#27483D">
      <path d="M-8 240 L16 170 L40 240Z"/><path d="M72 240 L92 168 L112 240Z"/><path d="M196 240 L222 158 L248 240Z"/><path d="M310 240 L334 166 L358 240Z"/><path d="M386 240 L402 176 L418 240Z"/>
    </g>
    <g stroke="#DCE6DD" stroke-width="1.2" opacity=".38" fill="none"><path d="M40 182 H92"/><path d="M248 176 H298"/><path d="M140 192 H186"/></g>
    <path d="M0 240 H400 V218 C340 226 290 216 230 222 C170 228 90 218 0 226Z" fill="#1E382F"/>
  `,
  city: (u) => `
    <defs>
      <linearGradient id="${u}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0B1626"/><stop offset=".6" stop-color="#1E3550"/><stop offset="1" stop-color="#5B5A6E"/></linearGradient>
      <linearGradient id="${u}water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#263D58"/><stop offset="1" stop-color="#0A1320"/></linearGradient>
      <linearGradient id="${u}glow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFB067" stop-opacity=".35"/><stop offset="1" stop-color="#FFB067" stop-opacity="0"/></linearGradient>
    </defs>
    <rect width="400" height="240" fill="url(#${u}sky)"/>
    <circle cx="316" cy="54" r="20" fill="#F4E6C8"/>
    <circle cx="316" cy="54" r="34" fill="#F4E6C8" opacity=".12"/>
    <g fill="#14253A">
      <rect x="0" y="138" width="46" height="66"/><rect x="40" y="112" width="34" height="92"/><rect x="70" y="148" width="40" height="56"/><rect x="106" y="92" width="36" height="112"/><rect x="138" y="128" width="44" height="76"/><rect x="178" y="104" width="30" height="100"/><rect x="204" y="142" width="46" height="62"/><rect x="246" y="82" width="38" height="122"/><rect x="280" y="122" width="34" height="82"/><rect x="310" y="150" width="44" height="54"/><rect x="350" y="108" width="50" height="96"/>
    </g>
    <g fill="#223C58">
      <rect x="112" y="82" width="24" height="10"/><rect x="252" y="72" width="26" height="10"/><rect x="356" y="98" width="38" height="10"/>
    </g>
    <rect x="0" y="150" width="400" height="60" fill="url(#${u}glow)"/>
    <g fill="#FFC978">
      <rect x="112" y="106" width="5" height="6"/><rect x="122" y="106" width="5" height="6"/><rect x="132" y="106" width="5" height="6"/><rect x="112" y="120" width="5" height="6"/><rect x="126" y="120" width="5" height="6"/><rect x="112" y="134" width="5" height="6"/><rect x="132" y="134" width="5" height="6"/><rect x="112" y="148" width="5" height="6"/><rect x="122" y="148" width="5" height="6"/><rect x="256" y="96" width="5" height="6"/><rect x="266" y="96" width="5" height="6"/><rect x="256" y="112" width="5" height="6"/><rect x="270" y="112" width="5" height="6"/><rect x="260" y="128" width="5" height="6"/><rect x="256" y="144" width="5" height="6"/><rect x="366" y="122" width="5" height="6"/><rect x="378" y="122" width="5" height="6"/><rect x="366" y="138" width="5" height="6"/><rect x="384" y="138" width="5" height="6"/><rect x="52" y="128" width="5" height="6"/><rect x="62" y="144" width="5" height="6"/><rect x="84" y="160" width="5" height="6"/><rect x="190" y="120" width="5" height="6"/><rect x="196" y="136" width="5" height="6"/><rect x="222" y="158" width="5" height="6"/><rect x="236" y="158" width="5" height="6"/>
    </g>
    <g fill="#E8A65A" opacity=".7"><rect x="6" y="150" width="4" height="5"/><rect x="18" y="166" width="4" height="5"/><rect x="288" y="138" width="4" height="5"/><rect x="298" y="154" width="4" height="5"/><rect x="324" y="166" width="4" height="5"/></g>
    <rect x="0" y="204" width="400" height="36" fill="url(#${u}water)"/>
    <g fill="#F2B56B" opacity=".35"><rect x="110" y="212" width="30" height="2"/><rect x="250" y="214" width="34" height="2"/><rect x="360" y="220" width="28" height="2"/><rect x="46" y="222" width="24" height="2"/><rect x="184" y="226" width="26" height="2"/><rect x="318" y="230" width="30" height="2"/></g>
  `,
  dunes: (u) => `
    <defs>
      <linearGradient id="${u}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F7D9BA"/><stop offset=".55" stop-color="#F3B987"/><stop offset="1" stop-color="#E59768"/></linearGradient>
      <linearGradient id="${u}d1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#D68C5F"/><stop offset="1" stop-color="#B46745"/></linearGradient>
      <linearGradient id="${u}d2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#B96B47"/><stop offset="1" stop-color="#844732"/></linearGradient>
    </defs>
    <rect width="400" height="240" fill="url(#${u}sky)"/>
    <circle cx="288" cy="70" r="28" fill="#FFF0D6" opacity=".95"/>
    <path d="M0 148 C70 128 132 132 190 150 C250 168 310 150 400 128 V240 H0Z" fill="url(#${u}d1)"/>
    <path d="M0 148 C70 128 132 132 190 150 C250 168 310 150 400 128" fill="none" stroke="#F4C59B" stroke-width="1.5" opacity=".7"/>
    <path d="M0 186 C60 162 122 170 180 190 C242 212 316 200 400 168 V240 H0Z" fill="url(#${u}d2)"/>
    <path d="M0 186 C60 162 122 170 180 190 C242 212 316 200 400 168" fill="none" stroke="#E2A377" stroke-width="1.4" opacity=".55"/>
    <path d="M0 240 V214 C80 198 150 206 220 220 C290 234 346 228 400 210 V240Z" fill="#5E3226"/>
    <path d="M246 196 l5 -10 l6 3 l4 -9 l6 4 l5 -7 l5 5 l5 -4 l3 9 l5 2 l-4 8 l-12 1 l-10 2 l-14 -1Z" fill="#3A211B"/>
    <g fill="#FFE3C4" opacity=".5"><circle cx="70" cy="168" r="1.3"/><circle cx="92" cy="172" r="1"/><circle cx="132" cy="178" r="1.2"/><circle cx="318" cy="186" r="1.2"/></g>
  `,
  lake: (u) => `
    <defs>
      <linearGradient id="${u}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#B9D3E2"/><stop offset=".65" stop-color="#E8EFF0"/><stop offset="1" stop-color="#F5F0E4"/></linearGradient>
      <linearGradient id="${u}lake" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6E9AAA"/><stop offset="1" stop-color="#274B5A"/></linearGradient>
      <linearGradient id="${u}mtn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4F6F84"/><stop offset="1" stop-color="#7994A3"/></linearGradient>
    </defs>
    <rect width="400" height="240" fill="url(#${u}sky)"/>
    <circle cx="88" cy="56" r="22" fill="#FFF8EA" opacity=".9"/>
    <path d="M0 150 L64 92 L108 122 L168 58 L224 114 L262 86 L326 134 L400 96 V156 H0Z" fill="url(#${u}mtn)"/>
    <path d="M168 58 L190 82 L174 86 L162 78 L150 86 L138 78Z" fill="#F7FAF9"/>
    <path d="M64 92 L82 108 L68 112 L58 102 L46 108 L36 102Z" fill="#EAF1F2" opacity=".9"/>
    <path d="M262 86 L280 104 L266 106 L256 98 L246 104 L236 98Z" fill="#EAF1F2" opacity=".85"/>
    <rect x="0" y="146" width="400" height="94" fill="url(#${u}lake)"/>
    <g opacity=".25" fill="#E9F1F2"><path d="M168 146 L138 240 H204 L178 146Z"/><path d="M64 146 L40 240 H86 L72 146Z"/></g>
    <g fill="#173B45">
      <path d="M0 240 V196 L20 176 L40 198 L48 188 L62 204 L74 190 L88 210 L104 196 L118 214 L136 202 L152 222 L170 210 L186 226 L204 214 L222 230 L240 218 L258 232 L276 220 L294 234 L314 218 L334 232 L352 216 L372 232 L390 220 L400 226 V240Z"/>
    </g>
    <g stroke="#EAF1F2" stroke-width="1" opacity=".25"><path d="M40 170 H110"/><path d="M230 178 H300"/><path d="M140 190 H210"/></g>
  `,
  coffee: (u) => `
    <defs>
      <radialGradient id="${u}bg" cx=".35" cy=".3" r=".9"><stop offset="0" stop-color="#E7D2B8"/><stop offset="1" stop-color="#C5A583"/></radialGradient>
      <radialGradient id="${u}crema" cx=".5" cy=".5" r=".55"><stop offset="0" stop-color="#8A5230"/><stop offset=".6" stop-color="#5C321C"/><stop offset="1" stop-color="#3B1F12"/></radialGradient>
    </defs>
    <rect width="400" height="240" fill="url(#${u}bg)"/>
    <path d="M0 0 H132 L88 86 L0 118Z" fill="#F1E4D2" opacity=".55"/>
    <path d="M400 240 H286 L332 178 L400 160Z" fill="#8C6A4B" opacity=".35"/>
    <ellipse cx="204" cy="142" rx="112" ry="86" fill="#6C4F37" opacity=".22"/>
    <circle cx="194" cy="122" r="86" fill="#F3E7D8"/>
    <circle cx="194" cy="122" r="70" fill="#FBF4EA"/>
    <circle cx="194" cy="122" r="58" fill="#E6D6C3"/>
    <circle cx="194" cy="122" r="52" fill="url(#${u}crema)"/>
    <path d="M160 112 C172 90 212 86 232 104 C246 118 232 136 208 134 C186 132 170 142 156 128 C150 122 154 118 160 112Z" fill="#C98D5F" opacity=".55"/>
    <path d="M168 124 C184 112 206 112 220 122 C228 128 224 138 210 140 C194 142 180 136 168 132Z" fill="#E4B58C" opacity=".4"/>
    <path d="M272 112 C310 106 312 150 276 152" fill="none" stroke="#F1E5D5" stroke-width="12" stroke-linecap="round"/>
    <g transform="rotate(24 322 74)"><rect x="294" y="68" width="70" height="8" rx="4" fill="#D9C6AE"/><ellipse cx="366" cy="72" rx="10" ry="7" fill="#C9B397"/></g>
    <g fill="#4A2C1B"><ellipse cx="78" cy="184" rx="8" ry="5" transform="rotate(-24 78 184)"/><ellipse cx="94" cy="196" rx="8" ry="5" transform="rotate(18 94 196)"/><ellipse cx="70" cy="202" rx="7" ry="4.5" transform="rotate(44 70 202)"/></g>
    <g stroke="#4A2C1B" stroke-width="1.2" opacity=".4" fill="none"><path d="M78 184 q5 1 8 0"/><path d="M94 196 q5 -1 8 0"/></g>
  `,
  autumn: (u) => `
    <defs>
      <linearGradient id="${u}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F4DDB4"/><stop offset="1" stop-color="#E9B274"/></linearGradient>
      <linearGradient id="${u}road" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6B625B"/><stop offset="1" stop-color="#332F2C"/></linearGradient>
    </defs>
    <rect width="400" height="240" fill="url(#${u}sky)"/>
    <circle cx="200" cy="72" r="26" fill="#FFF1D2" opacity=".9"/>
    <path d="M0 120 C50 94 96 100 142 122 C120 146 90 160 0 168Z" fill="#B6532D"/>
    <path d="M400 112 C350 88 304 98 258 122 C284 148 320 162 400 172Z" fill="#C9682F"/>
    <path d="M0 142 C54 120 102 124 148 144 C114 172 62 186 0 192Z" fill="#8E3B22" opacity=".85"/>
    <path d="M400 136 C346 116 298 124 252 146 C288 176 340 188 400 196Z" fill="#9D4525" opacity=".85"/>
    <path d="M0 240 V200 C70 188 110 196 150 206 L140 240Z" fill="#4E2C1E" opacity=".65"/>
    <path d="M400 240 V200 C330 188 290 196 250 206 L260 240Z" fill="#4E2C1E" opacity=".65"/>
    <path d="M154 240 L184 118 C190 104 210 104 216 118 L252 240Z" fill="url(#${u}road)"/>
    <path d="M200 122 V132 M200 144 V166 M200 180 V214" stroke="#F4E4C4" stroke-width="4" stroke-linecap="round" stroke-dasharray="10 10"/>
    <g transform="translate(192 154)"><rect x="0" y="0" width="22" height="12" rx="4" fill="#F0E6D6"/><path d="M4 0 L7 -6 H16 L19 0Z" fill="#F0E6D6"/><rect x="6" y="-4" width="5" height="4" fill="#5E6F77"/><rect x="12" y="-4" width="5" height="4" fill="#5E6F77"/><circle cx="5" cy="12" r="3" fill="#1F1D1B"/><circle cx="17" cy="12" r="3" fill="#1F1D1B"/></g>
    <g fill="#D86A2F"><circle cx="36" cy="60" r="3"/><circle cx="70" cy="96" r="2.2"/><circle cx="348" cy="62" r="2.8"/><circle cx="316" cy="88" r="2"/><circle cx="120" cy="186" r="2.4"/><circle cx="286" cy="196" r="2.2"/></g>
  `,
  snow: (u) => `
    <defs>
      <linearGradient id="${u}sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#BFD5E2"/><stop offset=".65" stop-color="#E9F1F4"/><stop offset="1" stop-color="#F8FAF8"/></linearGradient>
      <linearGradient id="${u}snow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FBFDFD"/><stop offset="1" stop-color="#C9DBE4"/></linearGradient>
    </defs>
    <rect width="400" height="240" fill="url(#${u}sky)"/>
    <circle cx="84" cy="56" r="24" fill="#FFF8E8" opacity=".8"/>
    <path d="M0 158 C60 130 120 138 180 152 C250 168 320 138 400 146 V240 H0Z" fill="#D9E7EE"/>
    <g fill="#3E5D61">
      <path d="M46 190 L64 118 L82 190Z"/><path d="M82 190 L102 104 L122 190Z"/><path d="M300 190 L322 110 L344 190Z"/><path d="M336 192 L356 126 L376 192Z"/>
    </g>
    <g fill="#F4F9FA">
      <path d="M64 118 L72 146 L58 142 L70 160 L54 156 L64 176 L74 156 L60 160 L70 142Z"/>
      <path d="M102 104 L111 136 L96 132 L109 152 L92 148 L102 170 L114 148 L98 152 L109 132Z"/>
      <path d="M322 110 L331 140 L316 136 L329 156 L312 152 L322 174 L334 152 L318 156 L329 136Z"/>
    </g>
    <path d="M0 240 V202 C70 188 140 194 200 204 C270 216 340 206 400 190 V240Z" fill="url(#${u}snow)"/>
    <g>
      <rect x="160" y="142" width="96" height="62" fill="#6E4B38"/>
      <path d="M148 146 L208 106 L268 146Z" fill="#F7FAFA"/>
      <path d="M148 146 L208 106 L268 146 L260 148 L208 116 L156 148Z" fill="#B7CBD5"/>
      <rect x="188" y="166" width="24" height="38" fill="#3D2B22"/>
      <rect x="222" y="160" width="22" height="20" rx="2" fill="#F7C36E"/>
      <path d="M233 160 V180 M222 170 H244" stroke="#6E4B38" stroke-width="2"/>
      <rect x="250" y="122" width="10" height="24" fill="#5B4133"/>
      <path d="M252 118 q4 -8 8 0 q-2 4 -4 4 q-2 0 -4 -4Z" fill="#E8EEF0" opacity=".85"/>
    </g>
    <g fill="#FFFFFF" opacity=".85"><circle cx="42" cy="62" r="2"/><circle cx="142" cy="42" r="1.6"/><circle cx="196" cy="70" r="2.2"/><circle cx="288" cy="48" r="1.8"/><circle cx="352" cy="76" r="2"/><circle cx="110" cy="98" r="1.5"/><circle cx="322" cy="128" r="1.6"/><circle cx="232" cy="32" r="1.4"/></g>
    <g stroke="#7C99A3" stroke-width="1" opacity=".4" fill="none"><path d="M30 188 q22 -6 44 0"/><path d="M300 200 q28 -6 58 0"/></g>
  `,
  product: (u) => `
    <defs>
      <linearGradient id="${u}bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#E9E6E0"/><stop offset="1" stop-color="#C9C3BA"/></linearGradient>
      <linearGradient id="${u}wall" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#D7D1C8"/><stop offset="1" stop-color="#B7B0A5"/></linearGradient>
      <linearGradient id="${u}box" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F1EADF"/><stop offset="1" stop-color="#D5C6B3"/></linearGradient>
    </defs>
    <rect width="400" height="240" fill="url(#${u}bg)"/>
    <path d="M0 0 H400 V150 C300 170 120 170 0 142Z" fill="url(#${u}wall)"/>
    <ellipse cx="200" cy="202" rx="128" ry="22" fill="#7F776D" opacity=".28"/>
    <path d="M96 190 C96 176 304 176 304 190 V204 C304 220 96 220 96 204Z" fill="#EFEAE2"/>
    <ellipse cx="200" cy="190" rx="104" ry="17" fill="#FBF8F3"/>
    <g>
      <rect x="158" y="94" width="84" height="94" rx="6" fill="url(#${u}box)"/>
      <rect x="158" y="94" width="84" height="20" rx="6" fill="#C9B7A2"/>
      <rect x="188" y="94" width="24" height="94" fill="#E2542F"/>
      <rect x="170" y="130" width="60" height="34" rx="3" fill="#FBF7F0" opacity=".92"/>
      <rect x="180" y="139" width="40" height="4" rx="2" fill="#2B2824"/>
      <rect x="188" y="148" width="24" height="3" rx="1.5" fill="#A39A8D"/>
      <path d="M158 114 C134 108 128 126 146 132" fill="none" stroke="#2B2824" stroke-width="2"/>
    </g>
    <g transform="translate(272 158) rotate(8)"><rect x="0" y="0" width="46" height="34" rx="4" fill="#2F2B27"/><rect x="0" y="7" width="46" height="9" fill="#E2542F"/><circle cx="23" cy="24" r="5" fill="#F3EADF" opacity=".85"/></g>
    <path d="M300 70 C330 56 350 66 362 84" fill="none" stroke="#8B8276" stroke-width="1.4" opacity=".5"/>
    <path d="M322 52 l22 22 M344 52 l-22 22" stroke="#8B8276" stroke-width="1.2" opacity=".35"/>
    <g fill="#FFD8A8" opacity=".28"><circle cx="62" cy="52" r="34"/></g>
  `,
  floral: (u) => `
    <defs>
      <linearGradient id="${u}bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#27423C"/><stop offset="1" stop-color="#162A27"/></linearGradient>
      <linearGradient id="${u}vase" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F4E8D7"/><stop offset="1" stop-color="#C9B49D"/></linearGradient>
    </defs>
    <rect width="400" height="240" fill="url(#${u}bg)"/>
    <circle cx="300" cy="72" r="88" fill="#F0A57F" opacity=".12"/>
    <rect x="0" y="196" width="400" height="44" fill="#0F1F1D"/>
    <path d="M168 240 C154 204 170 188 200 188 C230 188 246 204 232 240Z" fill="#D9C5AF" opacity=".3"/>
    <path d="M178 156 C166 172 168 196 184 204 C194 209 206 209 216 204 C232 196 234 172 222 156Z" fill="url(#${u}vase)"/>
    <rect x="184" y="148" width="32" height="12" rx="4" fill="#E7D7C5"/>
    <g fill="none" stroke="#86A58F" stroke-width="3" stroke-linecap="round">
      <path d="M196 154 C184 124 160 112 144 88"/><path d="M204 154 C212 120 232 104 252 80"/><path d="M200 154 C200 122 202 96 198 66"/><path d="M206 154 C228 132 260 128 284 112"/><path d="M190 154 C164 138 132 132 110 122"/>
    </g>
    <g fill="#7F9B86"><ellipse cx="170" cy="126" rx="15" ry="6" transform="rotate(-36 170 126)"/><ellipse cx="232" cy="122" rx="15" ry="6" transform="rotate(32 232 122)"/><ellipse cx="222" cy="140" rx="13" ry="5" transform="rotate(18 222 140)"/><ellipse cx="172" cy="146" rx="13" ry="5" transform="rotate(-14 172 146)"/></g>
    <g>
      <circle cx="142" cy="84" r="24" fill="#E98964"/><circle cx="130" cy="76" r="12" fill="#F3B292"/><circle cx="152" cy="72" r="10" fill="#F6C4A9"/><circle cx="146" cy="92" r="11" fill="#C96143"/>
      <circle cx="256" cy="76" r="22" fill="#F2C5A8"/><circle cx="246" cy="66" r="10" fill="#FBE1CD"/><circle cx="266" cy="84" r="10" fill="#E6A17F"/><circle cx="256" cy="76" r="6" fill="#9C4A35"/>
      <circle cx="198" cy="60" r="20" fill="#E9B45E"/><circle cx="190" cy="52" r="9" fill="#F6D89D"/><circle cx="206" cy="66" r="8" fill="#C98D3C"/><circle cx="198" cy="60" r="5" fill="#7A4A25"/>
      <circle cx="286" cy="110" r="17" fill="#F1A47F"/><circle cx="278" cy="104" r="8" fill="#F9C8AE"/><circle cx="286" cy="110" r="4.5" fill="#8F4130"/>
      <circle cx="110" cy="120" r="16" fill="#F4D2B8"/><circle cx="104" cy="114" r="7" fill="#FBE7D6"/><circle cx="110" cy="120" r="4" fill="#B66B4B"/>
    </g>
    <g fill="#F6E7D6" opacity=".55"><circle cx="76" cy="48" r="2"/><circle cx="330" cy="150" r="2.4"/><circle cx="352" cy="42" r="1.8"/><circle cx="56" cy="160" r="1.6"/><circle cx="314" cy="196" r="2"/></g>
  `,
  wave: (u) => `
    <defs>
      <linearGradient id="${u}water" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#58B8B2"/><stop offset=".55" stop-color="#1E8E94"/><stop offset="1" stop-color="#0F5D70"/></linearGradient>
      <linearGradient id="${u}sand" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F4E3C6"/><stop offset="1" stop-color="#D9BC94"/></linearGradient>
    </defs>
    <rect width="400" height="240" fill="url(#${u}water)"/>
    <g fill="none" stroke="#B9E5DE" stroke-width="2" opacity=".3"><path d="M0 42 C60 28 120 56 180 42 C240 28 300 54 400 36"/><path d="M0 84 C70 68 130 94 200 80 C270 66 330 92 400 76"/><path d="M0 126 C60 112 140 136 210 122 C280 108 340 130 400 116"/></g>
    <path d="M0 240 V154 C54 134 108 140 154 162 C196 182 218 212 228 240Z" fill="url(#${u}sand)"/>
    <path d="M0 240 V188 C40 174 82 178 118 196 C148 212 166 226 176 240Z" fill="#EAD4B4"/>
    <path d="M400 240 V0 H318 C332 48 356 84 360 126 C364 168 340 198 322 240Z" fill="url(#${u}sand)"/>
    <path d="M318 0 C332 48 356 84 360 126 C364 168 340 198 322 240" fill="none" stroke="#FBF4E6" stroke-width="7" opacity=".75"/>
    <path d="M0 154 C54 134 108 140 154 162 C196 182 218 212 228 240" fill="none" stroke="#FBF4E6" stroke-width="6" opacity=".65"/>
    <path d="M400 240 V0 H342 C354 46 372 82 376 122 C380 162 358 194 340 240Z" fill="#2AA3A3" opacity=".55"/>
    <g fill="#F8F3E8" opacity=".8"><circle cx="262" cy="54" r="2.2"/><circle cx="240" cy="82" r="1.5"/><circle cx="286" cy="102" r="1.8"/><circle cx="212" cy="116" r="1.4"/></g>
    <g fill="#0E4E5C" opacity=".5"><ellipse cx="278" cy="170" rx="20" ry="4"/><ellipse cx="256" cy="188" rx="14" ry="3"/></g>
  `
};

function sceneSVG(name) {
  const fn = SCENES[name] || SCENES.wave;
  const uid = 'sc' + (++sceneUid) + '_';
  return '<svg viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">' + fn(uid) + '</svg>';
}

function hydrateScenes(root) {
  const scope = root || document;
  scope.querySelectorAll('.scene[data-scene]:not([data-ready])').forEach((el) => {
    el.innerHTML = sceneSVG(el.dataset.scene);
    el.dataset.ready = '1';
  });
}
