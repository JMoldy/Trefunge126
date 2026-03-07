/* ROMA 0x524F4D41
   Roman numeral constants. Each instruction pushes its value.
   Instructions: C=100 D=500 I=1 L=50 M=1000 V=5 X=10 */
FP_REGISTRY.push(function(libs) {
  libs.set(0x524F4D41, {
    67: ip => ip.toss.push(100),
    68: ip => ip.toss.push(500),
    73: ip => ip.toss.push(1),
    76: ip => ip.toss.push(50),
    77: ip => ip.toss.push(1000),
    86: ip => ip.toss.push(5),
    88: ip => ip.toss.push(10),
  });
});
