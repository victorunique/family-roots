// Botanical plate. Fixed coordinates keep artwork stable across renders and locales.
export function Grove() {
  const crowns = [
    [124, 214, 78],
    [183, 129, 75],
    [315, 80, 74],
    [400, 133, 91],
    [497, 207, 67],
    [434, 220, 85],
    [265, 140, 111],
    [138, 200, 65],
    [345, 149, 95],
  ] as const;
  const greens = [
    "#7fa353",
    "#94b65f",
    "#a8ba53",
    "#54884b",
    "#69954d",
    "#40784a",
    "#699844",
    "#417a50",
    "#4b8244",
  ];
  return (
    <svg className="grove" viewBox="0 0 620 460" fill="none" aria-hidden="true">
      <circle cx="480" cy="100" r="52" fill="#f3bf52" />
      <g stroke="#658560" strokeWidth="3" strokeLinecap="round">
        <path d="M66 107q9-2 15 7 1-10 10-13M104 74q8-1 12 6 3-10 11-10M546 142q9-3 15 5 2-9 10-11" />
      </g>
      <path d="M5 366Q84 282 188 324T406 323Q550 250 615 366Z" fill="#b3c58a" />
      <path d="M432 353l70-44 64 37" fill="#598563" />
      <path d="M464 343v-45l27-19 25 19v45" fill="#fff1ce" />
      <path d="M457 301l33-30 41 2 24 28h-42l-23-20-24 20" fill="#bc6437" />
      <path d="M514 301h34v42h-34" fill="#e1ae6d" />
      <path d="M483 338v-24h13v24M522 309h11v12h-11" fill="#435e46" />
      <path d="M11 364Q144 301 343 343T610 361Q390 433 11 364" fill="#7fa650" />
      <path d="M27 372Q430 312 607 363Q435 443 27 372" fill="#538850" />
      <path d="M103 382Q356 339 554 380Q455 433 103 382" fill="#386e4d" />
      {crowns.map(([x, y, r], i) => (
        <g key={i} fill={greens[i]}>
          <circle cx={x} cy={y} r={r} />
          {Array.from({ length: 12 }, (_, j) => (
            <circle
              key={j}
              cx={x + Math.cos(j * 0.524) * r * 0.82}
              cy={y + Math.sin(j * 0.524) * r * 0.82}
              r={r * (0.2 + 0.07 * (j % 3))}
            />
          ))}
        </g>
      ))}
      <g fill="#624431">
        <path d="M224 373Q300 358 285 273L271 116Q300 174 306 251L350 123Q338 194 323 272Q306 359 389 374Q342 376 320 362L327 387 296 366 263 387 278 363Q250 377 224 373" />
        <path d="M301 316Q252 263 148 242L98 213Q162 237 198 238L156 167Q196 215 227 241L287 269 210 119Q245 160 296 243M302 310Q347 229 438 185L471 145 456 189 507 185Q416 192 381 252L500 221Q425 266 358 273L306 330" />
        <path d="M279 207Q238 152 288 74L270 136 291 165M333 199Q387 157 374 85L391 144 447 118 380 167 330 222" />
      </g>
      <path
        d="M280 355Q306 334 299 248M316 286L351 214M238 250L188 229"
        stroke="#a67847"
        strokeWidth="4"
        strokeLinecap="round"
      />
      {Array.from({ length: 255 }, (_, i) => {
        const a = i * 2.4,
          r = Math.sqrt(i / 255),
          x = 303 + Math.cos(a) * r * 253,
          y = 156 + Math.sin(a) * r * 121;
        if (x > 271 && x < 347 && y > 195) return null;
        return (
          <path
            key={i}
            d="M0 0Q-10-12 0-18Q10-8 0 0"
            transform={
              "translate(" +
              x +
              " " +
              y +
              ") rotate(" +
              (((i * 137) % 180) - 90) +
              ") scale(" +
              (0.45 + (i % 7) * 0.1) +
              ")"
            }
            fill={
              [
                "#bed365",
                "#306c40",
                "#a2bd4b",
                "#f2ca59",
                "#236247",
                "#87b351",
              ][i % 6]
            }
          />
        );
      })}
      <path d="M144 241v76m42-67v67" stroke="#66442c" strokeWidth="2" />
      <rect x="137" y="315" width="56" height="7" rx="3" fill="#c17d3b" />
      {Array.from({ length: 59 }, (_, i) => {
        const x = 77 + i * 8,
          y = 380 + Math.sin(i * 0.3) * 10 - ((x - 310) / 47) ** 2;
        return (
          <g key={i} transform={"translate(" + x + " " + y + ")"}>
            <path
              d="M0 7Q-8 0 -7 -8L0 0Q1-9 6-12L0 7"
              fill={i % 2 ? "#99b84f" : "#397151"}
            />
            {i % 3 === 0 && (
              <circle cy="-10" r="4" fill={i % 2 ? "#ffcd59" : "#fff4cd"} />
            )}
          </g>
        );
      })}
    </svg>
  );
}
