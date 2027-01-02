"use client";

import { useId } from "react";

const CITIES = [
  { name: "Manila", x: 226, y: 108 },
  { name: "Bagiuo", x: 212, y: 76 },
  { name: "Cebu", x: 268, y: 274 },
  { name: "Iloilo", x: 215, y: 264 },
  { name: "Davao", x: 302, y: 386 },
  { name: "Cagayan de Oro", x: 274, y: 346 },
];

const ROUTES = [
  "M226 108 Q245 170 268 274",
  "M226 108 Q180 210 215 264",
  "M268 274 Q292 320 302 386",
  "M215 264 Q240 300 274 346",
];

export function PhilippinesMapMotion({ className }: { className?: string }) {
  const uid = useId().replace(/:/g, "");
  const glow = `ph-glow-${uid}`;
  const island = `ph-island-${uid}`;
  const land = `ph-land-${uid}`;

  return (
    <svg
      viewBox="0 0 420 480"
      fill="none"
      role="img"
      aria-label="Animated map of the Philippines archipelago"
      className={className}
    >
      <defs>
        <radialGradient id={glow} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#5eead4" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#5eead4" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={land} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#a7f3d0" />
          <stop offset="55%" stopColor="#34d399" />
          <stop offset="100%" stopColor="#059669" />
        </linearGradient>
        <linearGradient id={island} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fef3c7" stopOpacity="0.9" />
          <stop offset="100%" stopColor="#fbbf24" stopOpacity="0.2" />
        </linearGradient>
      </defs>

      <circle cx="245" cy="250" r="205" fill={`url(#${glow})`} className="ph-pulse-slow" />

      <g className="ph-orbit">
        <ellipse
          cx="245"
          cy="250"
          rx="168"
          ry="196"
          stroke="#5eead4"
          strokeOpacity="0.22"
          strokeWidth="1"
          strokeDasharray="4 10"
        />
        <ellipse
          cx="245"
          cy="250"
          rx="125"
          ry="150"
          stroke="#a7f3d0"
          strokeOpacity="0.14"
          strokeWidth="1"
          strokeDasharray="2 12"
        />
      </g>

      {ROUTES.map((d, index) => (
        <path
          key={d}
          d={d}
          stroke="#5eead4"
          strokeOpacity="0.55"
          strokeWidth="1.5"
          strokeDasharray="5 9"
          className="ph-route"
          style={{ animationDelay: `${index * 0.45}s` }}
        />
      ))}

      <g className="ph-float" style={{ animationDelay: "0s" }}>
        <path
          d="M204 42 C216 36 234 40 244 52 C254 60 262 58 270 66 C276 74 268 86 276 94 C286 100 292 112 284 124 C278 134 284 144 276 154 C268 162 264 174 268 186 C272 196 286 202 294 210 C300 216 296 224 288 222 C276 218 264 210 254 198 C246 188 242 178 234 172 C224 166 214 166 206 158 C196 148 198 136 204 126 C210 116 206 104 198 96 C190 86 192 72 198 62 Z"
          fill={`url(#${land})`}
          stroke="#d1fae5"
          strokeOpacity="0.75"
          strokeWidth="1.4"
          className="ph-island-in"
        />
        <path
          d="M214 54 C224 48 238 52 246 62 M210 112 C222 118 234 116 242 108 M244 144 C252 150 260 156 266 166"
          stroke="#ecfdf5"
          strokeOpacity="0.35"
          strokeWidth="1"
          strokeLinecap="round"
        />
      </g>

      <g className="ph-float" style={{ animationDelay: "-1.1s" }}>
        <path
          d="M120 196 C128 190 138 196 142 208 C148 224 156 240 164 256 C172 272 178 288 174 302 C170 314 158 322 152 316 C146 308 150 294 144 282 C136 266 126 248 120 230 C116 218 114 202 120 196 Z"
          fill={`url(#${land})`}
          stroke="#d1fae5"
          strokeOpacity="0.65"
          strokeWidth="1.3"
          className="ph-island-in"
          style={{ animationDelay: "0.2s" }}
        />
      </g>

      <g className="ph-float" style={{ animationDelay: "-2s" }}>
        <path
          d="M196 242 C206 236 222 238 230 248 C236 256 228 268 216 272 C204 276 192 268 190 258 C188 250 190 246 196 242 Z"
          fill={`url(#${land})`}
          stroke="#d1fae5"
          strokeOpacity="0.65"
          strokeWidth="1.2"
          className="ph-island-in"
          style={{ animationDelay: "0.35s" }}
        />
        <path
          d="M236 252 C244 246 256 248 260 258 C264 268 256 282 248 294 C242 304 236 314 228 312 C222 310 220 300 224 288 C228 276 228 260 236 252 Z"
          fill={`url(#${land})`}
          stroke="#d1fae5"
          strokeOpacity="0.65"
          strokeWidth="1.2"
          className="ph-island-in"
          style={{ animationDelay: "0.45s" }}
        />
        <path
          d="M266 256 C274 250 284 252 288 262 C292 272 286 286 278 296 C272 304 264 302 262 294 C260 284 260 264 266 256 Z"
          fill={`url(#${land})`}
          stroke="#d1fae5"
          strokeOpacity="0.65"
          strokeWidth="1.2"
          className="ph-island-in"
          style={{ animationDelay: "0.55s" }}
        />
        <path
          d="M296 224 C308 216 324 216 336 224 C346 230 348 244 340 254 C332 264 320 266 308 262 C296 258 288 246 290 236 C290 230 292 226 296 224 Z"
          fill={`url(#${land})`}
          stroke="#d1fae5"
          strokeOpacity="0.65"
          strokeWidth="1.2"
          className="ph-island-in"
          style={{ animationDelay: "0.25s" }}
        />
      </g>

      <g className="ph-float" style={{ animationDelay: "-0.6s" }}>
        <path
          d="M236 330 C248 320 266 320 282 326 C296 330 310 328 322 336 C334 344 340 358 334 372 C328 386 336 400 328 414 C320 428 306 438 292 436 C280 434 272 424 260 422 C246 420 234 426 224 418 C214 410 216 398 224 390 C232 382 232 372 224 364 C216 356 218 342 228 336 Z"
          fill={`url(#${land})`}
          stroke="#d1fae5"
          strokeOpacity="0.75"
          strokeWidth="1.4"
          className="ph-island-in"
          style={{ animationDelay: "0.65s" }}
        />
        <path
          d="M196 346 C208 340 222 344 226 354 C230 364 222 374 212 374 C202 374 192 366 190 358 Z"
          fill={`url(#${land})`}
          stroke="#d1fae5"
          strokeOpacity="0.6"
          strokeWidth="1.1"
          className="ph-island-in"
          style={{ animationDelay: "0.75s" }}
        />
      </g>

      {CITIES.map((city, index) => (
        <g key={city.name} className="ph-city" style={{ animationDelay: `${0.9 + index * 0.16}s` }}>
          <circle cx={city.x} cy={city.y} r="9" fill="#fbbf24" opacity="0.28" className="ph-pin-pulse" />
          <circle cx={city.x} cy={city.y} r="3.5" fill="#fef3c7" stroke="#f59e0b" strokeWidth="1.5" />
        </g>
      ))}

      <path
        d="M170 440 C210 452 270 456 320 440"
        stroke={`url(#${island})`}
        strokeWidth="2"
        strokeLinecap="round"
        opacity="0.6"
        className="ph-wave"
      />
    </svg>
  );
}
