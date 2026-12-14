/* MODE 0x4D4F4445
   Per-IP execution mode flags.

   H  toggle hovermode   — directional instructions modify delta relatively
                           instead of setting it absolutely: > < ^ v h l add to
                           the delta, and _ | m add whatever the instruction they
                           pick would (the instructions themselves check
                           ip._hovermode, in interpreter.js; H only flips it)
   I  toggle invertmode  — values pushed to stack go to bottom instead of top
   Q  toggle queuemode   — values popped from stack come from bottom instead of top
   S  toggle switchmode  — paired instructions ([/], {/}, (/) overwrite themselves
                           with their partner when executed */
FP_REGISTRY.push(function(libs) {
  libs.set(0x4D4F4445, {
    72: ip => { ip._hovermode  = !ip._hovermode;  },                     // H hovermode
    73: ip => { ip._invertmode = !ip._invertmode; },                     // I invertmode
    81: ip => { ip._queuemode  = !ip._queuemode;  },                     // Q queuemode
    83: ip => { ip._switchmode = !ip._switchmode; },                     // S switchmode
  });
});