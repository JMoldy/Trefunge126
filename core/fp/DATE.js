/* DATE 0x44415445
   Date arithmetic using Julian Day Numbers (JDN).
   All dates use the proleptic Gregorian calendar with historical
   year numbering: there is no year 0 (year -1 = 1 BC).

   Internally we convert to astronomical year numbering before
   JDN math (astronomical adds year 0, so astro(-1) = hist(-1)+1 = 0),
   then convert back for output.

   Stack convention: dates are pushed/popped as (y, m, d) with
   y on bottom — so d is on top when popping.

   A  add days    — (y m d n -- y' m' d')  add n days to date
   C  from JDN    — (jdn -- y m d)  convert Julian Day Number to date
   D  difference  — (y1 m1 d1 y2 m2 d2 -- n)  days between dates: first (deeper) date
                    minus second (top) date. Jan 10 then Jan 1 gives 9.
   J  to JDN      — (y m d -- jdn)  convert date to Julian Day Number; reflects if invalid
   T  from day-of-year — (y doy -- y m d)  0-indexed like Y (Jan 1 = 0); reflects if year=0 or doy out of range
   W  day of week — (y m d -- n)  0=Monday through 6=Sunday (raw JDN mod 7)
   Y  day of year — (y m d -- n)  0-indexed; reflects if invalid date */
FP_REGISTRY.push(function(libs) {

  // Convert (historical year, month, day) to Julian Day Number.
  // Uses astronomical year internally (hist year -1 -> astro year 0).
  const toJD = (y, m, d) => {
    const ay = y < 0 ? y + 1 : y; // historical -> astronomical
    const a = Math.floor((14 - m) / 12);
    const yr = ay + 4800 - a;
    const mo = m + 12 * a - 3;
    return d + Math.floor((153 * mo + 2) / 5) + 365 * yr
      + Math.floor(yr / 4) - Math.floor(yr / 100) + Math.floor(yr / 400) - 32045;
  };

  // Convert Julian Day Number back to (historical year, month, day).
  const fromJD = jd => {
    const a  = jd + 32044;
    const b  = Math.floor((4 * a + 3) / 146097);
    const c  = a - Math.floor(146097 * b / 4);
    const dd = Math.floor((4 * c + 3) / 1461);
    const e  = c - Math.floor(1461 * dd / 4);
    const m  = Math.floor((5 * e + 2) / 153);
    let y = 100 * b + dd - 4800 + Math.floor(m / 10);
    if (y <= 0) y--; // astronomical -> historical (skip year 0)
    return { y, m: m + 3 - 12 * Math.floor(m / 10), d: e - Math.floor((153 * m + 2) / 5) + 1 };
  };

  // Leap year test using astronomical year.
  const isLeap = y => { const ay = y < 0 ? y + 1 : y; return ay % 4 === 0 && (ay % 100 !== 0 || ay % 400 === 0); };

  const daysInMonth = (y, m) => {
    if (m < 1 || m > 12) return 0;
    return [0, 31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m];
  };

  const validDate = (y, m, d) => y !== 0 && m >= 1 && m <= 12 && d >= 1 && d <= daysInMonth(y, m);

  libs.set(0x44415445, {
    65: ip => {                                                           // A add days
      const days = ip.toss.pop(), d = ip.toss.pop(), m = ip.toss.pop(), y = ip.toss.pop();
      const r = fromJD(toJD(y, m, d) + days);
      ip.toss.push(r.y); ip.toss.push(r.m); ip.toss.push(r.d);
    },
    67: ip => {                                                           // C from JDN
      const r = fromJD(ip.toss.pop());
      ip.toss.push(r.y); ip.toss.push(r.m); ip.toss.push(r.d);
    },
    68: ip => {
     const d2 = ip.toss.pop(), m2 = ip.toss.pop(), y2 = ip.toss.pop(); // top date
     const d1 = ip.toss.pop(), m1 = ip.toss.pop(), y1 = ip.toss.pop(); // bottom date
      ip.toss.push(toJD(y1, m1, d1) - toJD(y2, m2, d2));               // bottom - top
    },
    74: ip => {                                                           // J to JDN
      const d = ip.toss.pop(), m = ip.toss.pop(), y = ip.toss.pop();
      if (!validDate(y, m, d)) { this._reflect(ip); return; }
      ip.toss.push(toJD(y, m, d));
    },
    84: ip => {                                                           // T from day-of-year (0-indexed, inverse of Y)
      const doy = ip.toss.pop(), y = ip.toss.pop();
      if (y === 0) { this._reflect(ip); return; }
      const jan1   = toJD(y, 1, 1);
      const yearLen = toJD(y, 12, 31) - jan1 + 1;     // 365 or 366
      if (doy < 0 || doy >= yearLen) { this._reflect(ip); return; }
      const r = fromJD(jan1 + doy); // doy is 0-indexed (Jan 1 = 0), JDN is absolute
      ip.toss.push(r.y); ip.toss.push(r.m); ip.toss.push(r.d);
    },
    87: ip => {                                                           // W day of week (0=Mon)
      const d = ip.toss.pop(), m = ip.toss.pop(), y = ip.toss.pop();
      ip.toss.push(toJD(y, m, d) % 7);
    },
    89: ip => {                                                           // Y day of year (0-indexed)
      const d = ip.toss.pop(), m = ip.toss.pop(), y = ip.toss.pop();
      if (!validDate(y, m, d)) { this._reflect(ip); return; }
      ip.toss.push(toJD(y, m, d) - toJD(y, 1, 1));
    },
  });
});
