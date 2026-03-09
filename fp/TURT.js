/* TURT 0x54555254
   Turtle graphics. Requires #turtCanvas, #turtPanel, #turtPos,
   #turtHeading, #turtPen elements in the HTML.
   F  ( n -- )     Forward n
   B  ( n -- )     Back n
   L  ( n -- )     Turn left n degrees
   R  ( n -- )     Turn right n degrees
   H  ( n -- )     Set heading to n degrees
   P  ( n -- )     Pen down if n!=0, up if 0
   C  ( n -- )     Set color (0xRRGGBB)
   W  ( n -- )     Set pen width
   N  ( y x -- )   Teleport to (x,y)
   D  ( n -- )     Show panel if n!=0, hide if 0
   E  ( -- n )     Query pen (1=down, 0=up)
   A  ( -- n )     Query heading (degrees)
   Q  ( -- y x )   Query position (push y then x)
   U  ( -- 0 0 0 0 ) Bounds (stub)
   I  ( -- )       Print (no-op)
   T  ( -- )       Multi-turtle (reflects, unsupported)
   X  ( -- )       Clear canvas and reset state */
FP_REGISTRY.push(function(libs) {
  let tx = 0, ty = 0, th = 0;
  let tpen = true, tcolor = '#ffffff', twidth = 1;
  const CX = 250, CY = 200;
  const d2r = d => d * Math.PI / 180;
  const tc = () => { const c = document.getElementById('turtCanvas'); return c ? c.getContext('2d') : null; };
  const statusUpdate = () => {
    const ep = document.getElementById('turtPos'); if (ep) ep.textContent = `${tx|0}, ${ty|0}`;
    const eh = document.getElementById('turtHeading'); if (eh) eh.textContent = `${((th%360)+360)%360|0}`;
    const en = document.getElementById('turtPen'); if (en) { en.textContent = tpen ? 'down' : 'up'; en.style.color = tpen ? 'var(--in-color)' : 'var(--text-muted)'; }
  };
  const move = (dist, draw) => {
    const ctx = tc();
    const nx = tx + dist * Math.cos(d2r(th));
    const ny = ty - dist * Math.sin(d2r(th));
    if (draw && tpen && ctx) {
      ctx.strokeStyle = tcolor; ctx.lineWidth = twidth; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(CX + tx, CY + ty); ctx.lineTo(CX + nx, CY + ny); ctx.stroke();
    }
    tx = nx; ty = ny; statusUpdate();
  };
  libs.set(0x54555254, {
    70: ip => { move(ip.toss.pop(), true); },                            // F forward
    66: ip => { move(-ip.toss.pop(), true); },                           // B back
    76: ip => { th += ip.toss.pop(); statusUpdate(); },                  // L turn left
    82: ip => { th -= ip.toss.pop(); statusUpdate(); },                  // R turn right
    72: ip => { th = ip.toss.pop(); statusUpdate(); },                   // H set heading
    80: ip => { tpen = ip.toss.pop() !== 0; statusUpdate(); },          // P pen up/down
    67: ip => { const v = ip.toss.pop(); tcolor = '#' + v.toString(16).padStart(6, '0'); }, // C color
    87: ip => { twidth = Math.max(1, ip.toss.pop()); },                  // W pen width
    78: ip => { ty = ip.toss.pop(); tx = ip.toss.pop(); statusUpdate(); }, // N teleport
    68: ip => { const el = document.getElementById('turtPanel'); if (el) { if (ip.toss.pop() !== 0) el.classList.add('open'); else el.classList.remove('open'); } }, // D show/hide
    69: ip => { ip.toss.push(tpen ? 1 : 0); },                          // E query pen
    65: ip => { ip.toss.push(((th % 360) + 360) % 360 | 0); },         // A query angle
    81: ip => { ip.toss.push(tx | 0); ip.toss.push(ty | 0); },         // Q query pos
    85: ip => { ip.toss.push(0); ip.toss.push(0); ip.toss.push(0); ip.toss.push(0); }, // U bounds stub
    73: ip => {},                                                          // I print no-op
    84: ip => { ty = ip.toss.pop(); tx = ip.toss.pop(); statusUpdate(); }, // T teleport (pop y, x)
    88: ip => { const ctx = tc(); if (ctx) ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height); tx = 0; ty = 0; th = 0; tpen = true; tcolor = '#ffffff'; twidth = 1; statusUpdate(); }, // X clear
  });
});