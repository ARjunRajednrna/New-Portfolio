/** A bottle with a message in it, standing up. The style sheet sets it afloat. */
export default function Bottle() {
  return (
    <svg className="bottle__glass" viewBox="0 0 200 440" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="bottle-wall" x1="38" y1="0" x2="162" y2="0" gradientUnits="userSpaceOnUse">
          <stop stopColor="#d9fff8" stopOpacity=".62" />
          <stop offset=".09" stopColor="#7fe3d8" stopOpacity=".26" />
          <stop offset=".34" stopColor="#3d9aa5" stopOpacity=".10" />
          <stop offset=".72" stopColor="#2b8792" stopOpacity=".16" />
          <stop offset=".93" stopColor="#8df1e2" stopOpacity=".36" />
          <stop offset="1" stopColor="#e6fffb" stopOpacity=".7" />
        </linearGradient>
        <linearGradient id="bottle-paper" x1="70" y1="0" x2="131" y2="0" gradientUnits="userSpaceOnUse">
          <stop stopColor="#8f7a50" />
          <stop offset=".2" stopColor="#e3d0a1" />
          <stop offset=".5" stopColor="#fbeecb" />
          <stop offset=".82" stopColor="#dcc794" />
          <stop offset="1" stopColor="#7d6841" />
        </linearGradient>
        <linearGradient id="bottle-cork" x1="82" y1="0" x2="118" y2="0" gradientUnits="userSpaceOnUse">
          <stop stopColor="#6d4a2b" />
          <stop offset=".38" stopColor="#c99a66" />
          <stop offset="1" stopColor="#5d3d23" />
        </linearGradient>
        <radialGradient id="bottle-foot" cx="100" cy="418" r="66" gradientUnits="userSpaceOnUse" gradientTransform="matrix(1 0 0 .34 0 276)">
          <stop stopColor="#bffff1" stopOpacity=".5" />
          <stop offset="1" stopColor="#bffff1" stopOpacity="0" />
        </radialGradient>
        <path id="bottle-shape" d="M84 46h32c4 0 5 3 5 7s-2 6-4 7v58c0 24 45 34 45 82v196c0 18-14 28-31 28H69c-17 0-31-10-31-28V200c0-48 45-58 45-82V60c-2-1-4-3-4-7s1-7 5-7z" />
      </defs>

      <use href="#bottle-shape" fill="#0b3a48" fillOpacity=".34" />

      {/* The message, rolled up and tied. */}
      <g transform="rotate(6 100 290)">
        <path d="M70 188c0-7 61-7 61 0v196c0 8-61 8-61 0z" fill="url(#bottle-paper)" />
        <ellipse cx="100.500" cy="188" rx="30.500" ry="6" fill="#cdb681" />
        <path d="M100 184c12 0 21 2 21 4.500s-9 4-19 4-15-1.600-15-3.700 6-3.200 12-3.200 9 1 9 2.200" stroke="#7a6540" strokeWidth="1.400" />
        <path d="M80 226h38M79 243h40M80 260h31M80 330h38M79 347h34" stroke="#8a7347" strokeOpacity=".42" strokeWidth="2.200" strokeLinecap="round" />
        <path d="M69 290c18 6 44 6 63 0v11c-19 6-45 6-63 0z" fill="#c4513c" />
        <path d="M97 300c-9 9-13 20-14 31l8-4 6 8c2-13 5-23 8-31M104 300c7 8 11 17 13 28l-7-3-6 7c-1-11-3-21-6-29" fill="#a83f2d" />
      </g>

      <path d="M83 18c0-5 34-5 34 0l-1 34c0 4-32 4-32 0z" fill="url(#bottle-cork)" />
      <path d="M89 26h7M103 33h8M92 41h5M106 21h5" stroke="#4d3119" strokeOpacity=".6" strokeWidth="2" strokeLinecap="round" />

      {/* The glass itself lies over what is in it. */}
      <use href="#bottle-shape" fill="url(#bottle-wall)" stroke="#d3fff6" strokeOpacity=".58" strokeWidth="1.600" />
      <path d="M79 53c10 4 32 4 42 0M82 62c10 3 26 3 36 0" stroke="#e9fffb" strokeOpacity=".5" strokeWidth="1.400" />
      <ellipse cx="100" cy="409" rx="54" ry="12" fill="url(#bottle-foot)" />
      <path d="M52 214c0-26 14-38 26-50 9-9 13-20 13-34V72" stroke="#fff" strokeOpacity=".62" strokeWidth="4.500" strokeLinecap="round" />
      <path d="M50 236v104" stroke="#fff" strokeOpacity=".7" strokeWidth="7" strokeLinecap="round" />
      <path d="M50 356v14" stroke="#fff" strokeOpacity=".55" strokeWidth="6" strokeLinecap="round" />
      <path d="M150 218v150" stroke="#c9fff4" strokeOpacity=".32" strokeWidth="3.500" strokeLinecap="round" />
    </svg>
  );
}
