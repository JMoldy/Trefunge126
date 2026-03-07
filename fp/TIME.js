/* TIME 0x54494D45
   Current time of day. All values are from the system clock.
   Use G to switch to UTC, L to switch back to local time.
   The GMT/local flag is per-fingerprint-instance (shared across all IPs).

   D  day of month  (1-31)
   F  day of year   (0-365, zero-indexed)
   G  use GMT/UTC from now on
   H  hours         (0-23)
   L  use local time from now on
   M  minutes       (0-59)
   O  month         (1-12)
   S  seconds       (0-59)
   W  day of week   (ISO 8601: 1=Monday, 7=Sunday)
   Y  year          (e.g. 2025) */
FP_REGISTRY.push(function(libs) {
  let useGMT = false;

  // Returns an object of accessor functions pointing at either UTC or local time.
  const _d = () => useGMT ? {
    D: () => new Date().getUTCDate(),
    F: () => { const n = new Date(); return Math.floor((n - new Date(n.getUTCFullYear(), 0, 0)) / 864e5) - 1; },
    H: () => new Date().getUTCHours(),
    M: () => new Date().getUTCMinutes(),
    O: () => new Date().getUTCMonth() + 1,
    S: () => new Date().getUTCSeconds(),
    W: () => (new Date().getUTCDay() + 6) % 7 + 1,  // ISO 8601: Mon=1 Sun=7
    Y: () => new Date().getUTCFullYear(),
  } : {
    D: () => new Date().getDate(),
    F: () => { const n = new Date(); return Math.floor((n - new Date(n.getFullYear(), 0, 0)) / 864e5) - 1; },
    H: () => new Date().getHours(),
    M: () => new Date().getMinutes(),
    O: () => new Date().getMonth() + 1,
    S: () => new Date().getSeconds(),
    W: () => (new Date().getDay() + 6) % 7 + 1,     // ISO 8601: Mon=1 Sun=7
    Y: () => new Date().getFullYear(),
  };

  libs.set(0x54494D45, {
    68: ip => ip.toss.push(_d().D()),   // D day of month
    70: ip => ip.toss.push(_d().F()),   // F day of year (0-indexed)
    71: () => { useGMT = true; },       // G use UTC
    72: ip => ip.toss.push(_d().H()),   // H hours
    76: () => { useGMT = false; },      // L use local
    77: ip => ip.toss.push(_d().M()),   // M minutes
    79: ip => ip.toss.push(_d().O()),   // O month
    83: ip => ip.toss.push(_d().S()),   // S seconds
    87: ip => ip.toss.push(_d().W()),   // W day of week (ISO 8601: 1=Mon, 7=Sun)
    89: ip => ip.toss.push(_d().Y()),   // Y year
  });
});
