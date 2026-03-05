
// ── Fingerprint library builder ───────────────────────────────
// Called once per InstructionExecutor instance.
// `self` is the InstructionExecutor (provides this._reflect, this.I, etc.)
// Returns the libs Map used by ( and ) to load/unload fingerprints.

function buildLibs(self) {
  const libs=new Map();
  const nul={};for(let c=65;c<=90;c++)nul[c]=ip=>self._reflect(ip);libs.set(0x4E554C4C,nul);
  libs.set(0x524F4D41,{67:ip=>ip.toss.push(100),68:ip=>ip.toss.push(500),73:ip=>ip.toss.push(1),76:ip=>ip.toss.push(50),77:ip=>ip.toss.push(1000),86:ip=>ip.toss.push(5),88:ip=>ip.toss.push(10)});
  libs.set(0x4D4F4455,{
    77:ip=>{const b=ip.toss.pop(),a=ip.toss.pop();ip.toss.push(b?((a%b)+b)%b:0)},  // M floored
    82:ip=>{const b=ip.toss.pop(),a=ip.toss.pop();ip.toss.push(b?(a%b)|0:0)},       // R C99 signed
    85:ip=>{const b=ip.toss.pop(),a=ip.toss.pop();if(!b){ip.toss.push(0);return}const r=a%b;ip.toss.push(r<0?(r+Math.abs(b))|0:r|0)} // U always non-negative
  });
  libs.set(0x424F4F4C,{65:ip=>{const b=ip.toss.pop(),a=ip.toss.pop();ip.toss.push(a&b)},78:ip=>{ip.toss.push(~ip.toss.pop())},79:ip=>{const b=ip.toss.pop(),a=ip.toss.pop();ip.toss.push(a|b)},88:ip=>{const b=ip.toss.pop(),a=ip.toss.pop();ip.toss.push(a^b)}});
  const hs=Date.now(),hm=new Map();
  libs.set(0x48525449,{69:ip=>hm.delete(ip.id),71:ip=>ip.toss.push(1),77:ip=>hm.set(ip.id,performance.now()*1000|0),83:ip=>ip.toss.push(((Date.now()-hs)/1000)|0),84:ip=>{const m=hm.get(ip.id);if(m==null){self._reflect(ip);return}ip.toss.push((performance.now()*1000|0)-m)}});
  // ── Helper closures shared across fingerprints ──────────
  const popStr=ip=>{const d=ip.toss.d,i=d.lastIndexOf(0);let chars;if(i<0){chars=d.splice(0);}else{chars=d.splice(i+1);d.pop();}return chars.reverse().map(c=>String.fromCharCode(c)).join('');};
  const pushStr=(ip,s)=>{ip.toss.push(0);for(let i=s.length-1;i>=0;i--)ip.toss.push(s.charCodeAt(i));};
  
  // BASE 0x42415345 — I/O in other bases
  libs.set(0x42415345,{
    66:ip=>{const n=ip.toss.pop();self.output+=(n>>>0).toString(2)+' ';},          // B binary
    72:ip=>{const n=ip.toss.pop();self.output+=(n>>>0).toString(16).toUpperCase()+' ';}, // H hex
    73:ip=>{const b=ip.toss.pop();const s=self._readLine().trim();const v=parseInt(s,b);ip.toss.push(isNaN(v)?0:v);}, // I read
    78:ip=>{const b=ip.toss.pop(),n=ip.toss.pop();if(b<2||b>36){self._reflect(ip);return}self.output+=(n<0?'-':'')+Math.abs(n).toString(b).toUpperCase()+' ';},
    79:ip=>{const n=ip.toss.pop();self.output+=(n>>>0).toString(8)+' ';},          // O octal
  });
  
  // FRTH 0x46525448 — Forth stack ops
  libs.set(0x46525448,{
    68:ip=>{ip.toss.push(ip.toss.d.length);},                                       // D depth
    76:ip=>{const n=ip.toss.pop(),d=ip.toss.d;                                      // L roll
      if(n===0)return;
      if(n>0){const item=d.splice(d.length-1-n,1)[0]??0;d.push(item);}
      else{const item=d.pop()??0;d.splice(Math.max(0,d.length+n),0,item);}},
    79:ip=>{const b=ip.toss.pop(),a=ip.toss.pop();ip.toss.push(a);ip.toss.push(b);ip.toss.push(a);}, // O over
    80:ip=>{const n=ip.toss.pop();if(n<0){self._reflect(ip);return}                 // P pick
      ip.toss.push(ip.toss.d[ip.toss.d.length-1-n]??0);},
    82:ip=>{const c=ip.toss.pop(),b=ip.toss.pop(),a=ip.toss.pop();                 // R rot
      ip.toss.push(b);ip.toss.push(c);ip.toss.push(a);},
  });
  
  // IMTH 0x494d5448 — Integer math
  libs.set(0x494d5448,{
    65:ip=>{const n=ip.toss.pop();if(n<0){self._reflect(ip);return}                 // A average
      let s=0;for(let i=0;i<n;i++)s+=ip.toss.pop();ip.toss.push(n?Math.round(s/n):0);},
    66:ip=>{ip.toss.push(Math.abs(ip.toss.pop()));},                                 // B abs
    67:ip=>{ip.toss.push(ip.toss.pop()*100);},                                       // C *100
    68:ip=>{const n=ip.toss.pop();ip.toss.push(n>0?n-1:n<0?n+1:0);},               // D decrease toward 0
    69:ip=>{ip.toss.push(ip.toss.pop()*10000);},                                     // E *10000
    70:ip=>{let n=ip.toss.pop(),f=1;if(n<0){self._reflect(ip);return}               // F factorial
      for(let i=2;i<=n;i++)f*=i;ip.toss.push(f|0);},
    71:ip=>{const n=ip.toss.pop();ip.toss.push(n>0?1:n<0?-1:0);},                  // G sign
    72:ip=>{ip.toss.push(ip.toss.pop()*1000);},                                      // H *1000
    73:ip=>{const n=ip.toss.pop();ip.toss.push(n>0?n+1:n<0?n-1:0);},               // I increase away from 0
    76:ip=>{const c=ip.toss.pop(),n=ip.toss.pop();ip.toss.push(c>=0?n<<c:n>>(-c));}, // L shift left
    78:ip=>{const n=ip.toss.pop();if(n<=0){self._reflect(ip);return}                // N min
      let m=ip.toss.pop();for(let i=1;i<n;i++){const v=ip.toss.pop();if(v<m)m=v;}ip.toss.push(m);},
    82:ip=>{const c=ip.toss.pop(),n=ip.toss.pop();ip.toss.push(c>=0?n>>c:n<<(-c));}, // R shift right
    83:ip=>{const n=ip.toss.pop();if(n<0){self._reflect(ip);return}                 // S sum
      let s=0;for(let i=0;i<n;i++)s+=ip.toss.pop();ip.toss.push(s|0);},
    84:ip=>{ip.toss.push(ip.toss.pop()*10);},                                        // T *10
    85:ip=>{const n=ip.toss.pop()>>>0;self.output+=n+' ';},                          // U unsigned print
    88:ip=>{const n=ip.toss.pop();if(n<=0){self._reflect(ip);return}                // X max
      let m=ip.toss.pop();for(let i=1;i<n;i++){const v=ip.toss.pop();if(v>m)m=v;}ip.toss.push(m);},
    90:ip=>{ip.toss.push(-ip.toss.pop());},                                           // Z negate
  });
  
  // STCK 0x5354434b — Stack manipulation
  libs.set(0x5354434b,{
    66:ip=>{const n=ip.toss.pop(),v=ip.toss.pop(),d=ip.toss.d;                      // B bury
      if(n>=0){if(n>d.length){self._reflect(ip);return}d.splice(d.length-n,0,v);}
      else{for(let i=0;i<-n;i++)d.push(0);d.push(v);}},
    67:ip=>{ip.toss.push(ip.toss.d.length);},                                        // C count
    68:ip=>{const n=ip.toss.pop(),d=ip.toss.d,orig=d.slice();                       // D dup top n
      for(let i=0;i<n;i++)d.push(orig[orig.length-n+i]??0);},
    78:ip=>{const n=ip.toss.pop(),d=ip.toss.d;                                      // N reverse n
      const seg=d.splice(d.length-n).reverse();seg.forEach(v=>d.push(v));},
    82:ip=>{ip.toss.d.reverse();},                                                    // R reverse all
    83:ip=>{const d=ip.toss.d;if(d.length<2)return;                                 // S dup second
      const b=d[d.length-1],a=d[d.length-2];d.splice(d.length-1,0,a);},
    84:ip=>{const d=ip.toss.d;if(d.length<3)return;                                 // T swap 2nd+3rd
      const tmp=d[d.length-2];d[d.length-2]=d[d.length-3];d[d.length-3]=tmp;},
    85:ip=>{const d=ip.toss.d,n=ip.toss.pop();let dropped=0;                        // U drop until n
      while(d.length&&d[d.length-1]!==n){d.pop();dropped++;}
      if(!d.length){self._reflect(ip);return}ip.toss.push(dropped);},
  });
  
  // STRN 0x5354524E — String functions
  libs.set(0x5354524E,{
    65:ip=>{const a=popStr(ip),b=popStr(ip);pushStr(ip,a+b);},                      // A append
    67:ip=>{const a=popStr(ip),b=popStr(ip);ip.toss.push(a<b?-1:a>b?1:0);},        // C compare
    68:ip=>{self.output+=popStr(ip);},                                                // D display
    70:ip=>{const hay=popStr(ip),needle=popStr(ip);                                  // F find (top=haystack, second=needle)
      const i=hay.indexOf(needle);
      if(i<0){ip.toss.push(0);return;}pushStr(ip,hay.slice(i));},
    71:ip=>{const v=self._popCoords(ip);let s='',x=v.x+ip.sx,y=v.y+ip.sy,z=v.z+ip.sz,ch,lim=0;
      while((ch=self.space.get(x,y,z))!==0&&lim++<65536){s+=String.fromCharCode(ch);x++;}pushStr(ip,s);},
    73:ip=>{pushStr(ip,self._readLine());},                                           // I input
    76:ip=>{const n=ip.toss.pop(),s=popStr(ip);pushStr(ip,s.slice(0,Math.max(0,n)));}, // L left n
    77:ip=>{const n=ip.toss.pop(),start=ip.toss.pop(),s=popStr(ip);                 // M mid
      if(start<0||start>s.length){self._reflect(ip);return}
      pushStr(ip,s.slice(start,start+Math.max(0,n)));},
    78:ip=>{const s=popStr(ip);pushStr(ip,s);ip.toss.push(s.length);},              // N length
    80:ip=>{const v=self._popCoords(ip),s=popStr(ip);                               // P: consume string, write to space
      const ox=v.x+ip.sx,oy=v.y+ip.sy,oz=v.z+ip.sz;
      for(let i=0;i<s.length;i++)self.space.set(ox+i,oy,oz,s.charCodeAt(i));
      self.space.set(ox+s.length,oy,oz,0);},
    82:ip=>{const n=ip.toss.pop(),s=popStr(ip);pushStr(ip,s.slice(Math.max(0,s.length-n)));}, // R right n
    83:ip=>{pushStr(ip,''+ip.toss.pop());},                                           // S number to string
    86:ip=>{const s=popStr(ip);ip.toss.push(parseInt(s,10)||0);},                   // V value from string
  });
  
  // TIME 0x54494D45 — Time functions
  {
    let _timeGMT=false;
    const _d=()=>_timeGMT?{
      D:()=>new Date().getUTCDate(),F:()=>{const n=new Date();return Math.floor((n-new Date(n.getUTCFullYear(),0,0))/864e5)-1;},
      H:()=>new Date().getUTCHours(),M:()=>new Date().getUTCMinutes(),
      O:()=>new Date().getUTCMonth()+1,S:()=>new Date().getUTCSeconds(),
      W:()=>new Date().getUTCDay()||7,Y:()=>new Date().getUTCFullYear(),
    }:{
      D:()=>new Date().getDate(),F:()=>{const n=new Date();return Math.floor((n-new Date(n.getFullYear(),0,0))/864e5)-1;},
      H:()=>new Date().getHours(),M:()=>new Date().getMinutes(),
      O:()=>new Date().getMonth()+1,S:()=>new Date().getSeconds(),
      W:()=>new Date().getDay()||7,Y:()=>new Date().getFullYear(),
    };
    libs.set(0x54494D45,{
      68:ip=>{ip.toss.push(_d().D());},   // D day of month
      70:ip=>{ip.toss.push(_d().F());},   // F day of year
      71:ip=>{_timeGMT=true;},            // G set GMT
      72:ip=>{ip.toss.push(_d().H());},   // H hours
      76:ip=>{_timeGMT=false;},           // L set local
      77:ip=>{ip.toss.push(_d().M());},   // M minutes
      79:ip=>{ip.toss.push(_d().O());},   // O month
      83:ip=>{ip.toss.push(_d().S());},   // S seconds
      87:ip=>{ip.toss.push(_d().W());},   // W day of week (1=Sun)
      89:ip=>{ip.toss.push(_d().Y());},   // Y year
    });
  }
  
  // DATE 0x44415445 — Date arithmetic
  {
    // Proleptic Gregorian, historical year numbering (no year 0: -1=1BC)
    // Convert to astronomical before JD math, back after
    const toJD=(y,m,d)=>{const ay=y<0?y+1:y;const a=Math.floor((14-m)/12),yr=ay+4800-a,mo=m+12*a-3;return d+Math.floor((153*mo+2)/5)+365*yr+Math.floor(yr/4)-Math.floor(yr/100)+Math.floor(yr/400)-32045;};
    const fromJD=jd=>{const a=jd+32044,b=Math.floor((4*a+3)/146097),c=a-Math.floor(146097*b/4);const dd=Math.floor((4*c+3)/1461),e=c-Math.floor(1461*dd/4),m=Math.floor((5*e+2)/153);let y=100*b+dd-4800+Math.floor(m/10);if(y<=0)y--;return{y,m:m+3-12*Math.floor(m/10),d:e-Math.floor((153*m+2)/5)+1};};
    // Leap year check using astronomical year
    const isLeap=y=>{const ay=y<0?y+1:y;return ay%4===0&&(ay%100!==0||ay%400===0);};
    const daysInMonth=(y,m)=>{if(m<1||m>12)return 0;return[0,31,isLeap(y)?29:28,31,30,31,30,31,31,30,31,30,31][m];};
    const validDate=(y,m,d)=>y!==0&&m>=1&&m<=12&&d>=1&&d<=daysInMonth(y,m);
    libs.set(0x44415445,{
      65:ip=>{const days=ip.toss.pop(),d=ip.toss.pop(),m=ip.toss.pop(),y=ip.toss.pop();
        const r=fromJD(toJD(y,m,d)+days);ip.toss.push(r.y);ip.toss.push(r.m);ip.toss.push(r.d);},
      67:ip=>{const r=fromJD(ip.toss.pop());ip.toss.push(r.y);ip.toss.push(r.m);ip.toss.push(r.d);},
      68:ip=>{const d1=ip.toss.pop(),m1=ip.toss.pop(),y1=ip.toss.pop(),d2=ip.toss.pop(),m2=ip.toss.pop(),y2=ip.toss.pop();ip.toss.push(toJD(y2,m2,d2)-toJD(y1,m1,d1));},
      74:ip=>{const d=ip.toss.pop(),m=ip.toss.pop(),y=ip.toss.pop();if(!validDate(y,m,d)){self._reflect(ip);return}ip.toss.push(toJD(y,m,d));},
      84:ip=>{const doy=ip.toss.pop(),y=ip.toss.pop();if(y===0){self._reflect(ip);return}const jan1=toJD(y,1,1),maxDoy=toJD(y,12,31)-jan1+1;if(doy<1||doy>maxDoy){self._reflect(ip);return}const r=fromJD(jan1+doy);ip.toss.push(r.y);ip.toss.push(r.m);ip.toss.push(r.d);},
      87:ip=>{const d=ip.toss.pop(),m=ip.toss.pop(),y=ip.toss.pop();ip.toss.push(toJD(y,m,d)%7);},
      89:ip=>{const d=ip.toss.pop(),m=ip.toss.pop(),y=ip.toss.pop();if(!validDate(y,m,d)){self._reflect(ip);return}ip.toss.push(toJD(y,m,d)-toJD(y,1,1));},
    });
  }
  
  {const refc=[];libs.set(0x52454643,{
    82:ip=>{const v=self._popCoords(ip);refc.push(v);ip.toss.push(refc.length-1);},
    68:ip=>{const id=ip.toss.pop();if(!refc[id]){self._reflect(ip);return}const v=refc[id];ip.toss.push(v.x);ip.toss.push(v.y);if(self.I.dims>=3)ip.toss.push(v.z);}
  });}
  return libs;
  
}
