class InstructionExecutor{
  constructor(interp){
    this.I=interp;
    this.libs=this._buildLibs();
    // 256-slot LUT for hot-path instructions (no Map/switch overhead)
    const lut=this.lut=new Array(256).fill(null);
    // digits 0-9
    for(let c=48;c<=57;c++){const v=c-48;lut[c]=ip=>ip.toss.push(v);}
    // hex a-f
    for(let c=97;c<=102;c++){const v=c-87;lut[c]=ip=>ip.toss.push(v);}
    // stack ops
    lut[36]=ip=>ip.toss.pop();
    lut[58]=ip=>{const s=ip.toss,v=s.pop();s.push(v);s.push(v)};
    lut[92]=ip=>{const s=ip.toss,b=s.pop(),a=s.pop();s.push(b);s.push(a)};
    lut[110]=ip=>{ip.toss.d.length=0};
    // arithmetic
    lut[43]=ip=>{const s=ip.toss,b=s.pop(),a=s.pop();s.push(a+b)};
    lut[45]=ip=>{const s=ip.toss,b=s.pop(),a=s.pop();s.push(a-b)};
    lut[42]=ip=>{const s=ip.toss,b=s.pop(),a=s.pop();s.push(a*b)};
    lut[47]=ip=>{const s=ip.toss,b=s.pop(),a=s.pop();s.push(b===0?0:Math.trunc(a/b))};
    lut[37]=ip=>{const s=ip.toss,b=s.pop(),a=s.pop();s.push(b===0?0:a%b)};
    lut[96]=ip=>{const s=ip.toss,b=s.pop(),a=s.pop();s.push(a>b?1:0)};
    lut[33]=ip=>{const s=ip.toss;s.push(s.pop()===0?1:0)};
    // I/O
    lut[44]=ip=>this.I.emit(String.fromCharCode(ip.toss.pop()));
    lut[46]=ip=>this.I.emit(ip.toss.pop().toString(10)+' ');
  }
  _reflect(ip){ip.dx=-ip.dx;ip.dy=-ip.dy;ip.dz=-ip.dz}
  // Bare single-step with wrap but NO space-skipping — used by # (trampoline)
  _stepRaw(ip){ip.x+=ip.dx;ip.y+=ip.dy;ip.z+=ip.dz;this.I._wrap(ip);}
  // Step + skip spaces — used by j, ', s
  _step1(ip){const S=this.I.space;ip.x+=ip.dx;ip.y+=ip.dy;ip.z+=ip.dz;this.I._wrap(ip);let g=0;while(S.get(ip.x,ip.y,ip.z)===32&&g++<1e5){ip.x+=ip.dx;ip.y+=ip.dy;ip.z+=ip.dz;this.I._wrap(ip);}}
  // Find the "next instruction" that k would execute:
  // Scan forward from ip, skipping spaces AND ; skip-overs.
  // Does NOT modify ip permanently — uses temp coords but borrows ip for _wrap().
  _findNextOp(ip){
    const S=this.I.space;
    let tx=ip.x,ty=ip.y,tz=ip.z;
    // Helper: one raw step + wrap using temp coords
    const step=()=>{
      tx+=ip.dx;ty+=ip.dy;tz+=ip.dz;
      const ox=ip.x,oy=ip.y,oz=ip.z;
      ip.x=tx;ip.y=ty;ip.z=tz;this.I._wrap(ip);
      tx=ip.x;ty=ip.y;tz=ip.z;ip.x=ox;ip.y=oy;ip.z=oz;
    };
    step(); // move off k
    let g=0;
    while(g++<1e5){
      const c=S.get(tx,ty,tz);
      if(c===32){step();continue;}
      if(c===59){
        // execute a ; skip: advance until we find the closing ;
        let g2=0;do{step();if(g2++>1e5)break;}while(S.get(tx,ty,tz)!==59);
        step(); // move past closing ;
        continue;
      }
      break; // found real instruction
    }
    return{x:tx,y:ty,z:tz,code:S.get(tx,ty,tz)};
  }
  // Pop 3 coords regardless of dims (internal fingerprint use)
  _popVec(ip){const z=ip.toss.pop(),y=ip.toss.pop(),x=ip.toss.pop();return{x,y,z}}
  // Pop the right number of coords for current dims (g/p/x)
  _popCoords(ip){
    const d=this.I.dims;
    if(d>=3){const z=ip.toss.pop(),y=ip.toss.pop(),x=ip.toss.pop();return{x,y,z};}
    if(d>=2){const y=ip.toss.pop(),x=ip.toss.pop();return{x,y,z:0};}
    return{x:ip.toss.pop(),y:0,z:0};
  }
  get space(){return this.I.space;}
  get output(){return this.I.output;}
  set output(v){this.I.output=v;}
  _readLine(){
    const I=this.I;
    let s='',c;
    while((c=I.readChar())!==null&&c!==10)s+=String.fromCharCode(c);
    return s;
  }
  _buildLibs(){
    const libs=new Map();
    const nul={};for(let c=65;c<=90;c++)nul[c]=ip=>this._reflect(ip);libs.set(0x4E554C4C,nul);
    libs.set(0x524F4D41,{67:ip=>ip.toss.push(100),68:ip=>ip.toss.push(500),73:ip=>ip.toss.push(1),76:ip=>ip.toss.push(50),77:ip=>ip.toss.push(1000),86:ip=>ip.toss.push(5),88:ip=>ip.toss.push(10)});
    libs.set(0x4D4F4455,{
      77:ip=>{const b=ip.toss.pop(),a=ip.toss.pop();ip.toss.push(b?((a%b)+b)%b:0)},  // M floored
      82:ip=>{const b=ip.toss.pop(),a=ip.toss.pop();ip.toss.push(b?(a%b)|0:0)},       // R C99 signed
      85:ip=>{const b=ip.toss.pop(),a=ip.toss.pop();if(!b){ip.toss.push(0);return}const r=a%b;ip.toss.push(r<0?(r+Math.abs(b))|0:r|0)} // U always non-negative
    });
    libs.set(0x424F4F4C,{65:ip=>{const b=ip.toss.pop(),a=ip.toss.pop();ip.toss.push(a&b)},78:ip=>{ip.toss.push(~ip.toss.pop())},79:ip=>{const b=ip.toss.pop(),a=ip.toss.pop();ip.toss.push(a|b)},88:ip=>{const b=ip.toss.pop(),a=ip.toss.pop();ip.toss.push(a^b)}});
    const hs=Date.now(),hm=new Map();
    libs.set(0x48525449,{69:ip=>hm.delete(ip.id),71:ip=>ip.toss.push(1),77:ip=>hm.set(ip.id,performance.now()*1000|0),83:ip=>ip.toss.push(((Date.now()-hs)/1000)|0),84:ip=>{const m=hm.get(ip.id);if(m==null){this._reflect(ip);return}ip.toss.push((performance.now()*1000|0)-m)}});
    // ── Helper closures shared across fingerprints ──────────
    const popStr=ip=>{const d=ip.toss.d,i=d.lastIndexOf(0);let chars;if(i<0){chars=d.splice(0);}else{chars=d.splice(i+1);d.pop();}return chars.reverse().map(c=>String.fromCharCode(c)).join('');};
    const pushStr=(ip,s)=>{ip.toss.push(0);for(let i=s.length-1;i>=0;i--)ip.toss.push(s.charCodeAt(i));};

    // BASE 0x42415345 — I/O in other bases
    libs.set(0x42415345,{
      66:ip=>{const n=ip.toss.pop();this.output+=(n>>>0).toString(2)+' ';},          // B binary
      72:ip=>{const n=ip.toss.pop();this.output+=(n>>>0).toString(16).toUpperCase()+' ';}, // H hex
      73:ip=>{const b=ip.toss.pop();const s=this._readLine().trim();const v=parseInt(s,b);ip.toss.push(isNaN(v)?0:v);}, // I read
      78:ip=>{const b=ip.toss.pop(),n=ip.toss.pop();if(b<2||b>36){this._reflect(ip);return}this.output+=(n<0?'-':'')+Math.abs(n).toString(b).toUpperCase()+' ';},
      79:ip=>{const n=ip.toss.pop();this.output+=(n>>>0).toString(8)+' ';},          // O octal
    });

    // FRTH 0x46525448 — Forth stack ops
    libs.set(0x46525448,{
      68:ip=>{ip.toss.push(ip.toss.d.length);},                                       // D depth
      76:ip=>{const n=ip.toss.pop(),d=ip.toss.d;                                      // L roll
        if(n===0)return;
        if(n>0){const item=d.splice(d.length-1-n,1)[0]??0;d.push(item);}
        else{const item=d.pop()??0;d.splice(Math.max(0,d.length+n),0,item);}},
      79:ip=>{const b=ip.toss.pop(),a=ip.toss.pop();ip.toss.push(a);ip.toss.push(b);ip.toss.push(a);}, // O over
      80:ip=>{const n=ip.toss.pop();if(n<0){this._reflect(ip);return}                 // P pick
        ip.toss.push(ip.toss.d[ip.toss.d.length-1-n]??0);},
      82:ip=>{const c=ip.toss.pop(),b=ip.toss.pop(),a=ip.toss.pop();                 // R rot
        ip.toss.push(b);ip.toss.push(c);ip.toss.push(a);},
    });

    // IMTH 0x494d5448 — Integer math
    libs.set(0x494d5448,{
      65:ip=>{const n=ip.toss.pop();if(n<0){this._reflect(ip);return}                 // A average
        let s=0;for(let i=0;i<n;i++)s+=ip.toss.pop();ip.toss.push(n?Math.round(s/n):0);},
      66:ip=>{ip.toss.push(Math.abs(ip.toss.pop()));},                                 // B abs
      67:ip=>{ip.toss.push(ip.toss.pop()*100);},                                       // C *100
      68:ip=>{const n=ip.toss.pop();ip.toss.push(n>0?n-1:n<0?n+1:0);},               // D decrease toward 0
      69:ip=>{ip.toss.push(ip.toss.pop()*10000);},                                     // E *10000
      70:ip=>{let n=ip.toss.pop(),f=1;if(n<0){this._reflect(ip);return}               // F factorial
        for(let i=2;i<=n;i++)f*=i;ip.toss.push(f|0);},
      71:ip=>{const n=ip.toss.pop();ip.toss.push(n>0?1:n<0?-1:0);},                  // G sign
      72:ip=>{ip.toss.push(ip.toss.pop()*1000);},                                      // H *1000
      73:ip=>{const n=ip.toss.pop();ip.toss.push(n>0?n+1:n<0?n-1:0);},               // I increase away from 0
      76:ip=>{const c=ip.toss.pop(),n=ip.toss.pop();ip.toss.push(c>=0?n<<c:n>>(-c));}, // L shift left
      78:ip=>{const n=ip.toss.pop();if(n<=0){this._reflect(ip);return}                // N min
        let m=ip.toss.pop();for(let i=1;i<n;i++){const v=ip.toss.pop();if(v<m)m=v;}ip.toss.push(m);},
      82:ip=>{const c=ip.toss.pop(),n=ip.toss.pop();ip.toss.push(c>=0?n>>c:n<<(-c));}, // R shift right
      83:ip=>{const n=ip.toss.pop();if(n<0){this._reflect(ip);return}                 // S sum
        let s=0;for(let i=0;i<n;i++)s+=ip.toss.pop();ip.toss.push(s|0);},
      84:ip=>{ip.toss.push(ip.toss.pop()*10);},                                        // T *10
      85:ip=>{const n=ip.toss.pop()>>>0;this.output+=n+' ';},                          // U unsigned print
      88:ip=>{const n=ip.toss.pop();if(n<=0){this._reflect(ip);return}                // X max
        let m=ip.toss.pop();for(let i=1;i<n;i++){const v=ip.toss.pop();if(v>m)m=v;}ip.toss.push(m);},
      90:ip=>{ip.toss.push(-ip.toss.pop());},                                           // Z negate
    });

    // STCK 0x5354434b — Stack manipulation
    libs.set(0x5354434b,{
      66:ip=>{const n=ip.toss.pop(),v=ip.toss.pop(),d=ip.toss.d;                      // B bury
        if(n>=0){if(n>d.length){this._reflect(ip);return}d.splice(d.length-n,0,v);}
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
        if(!d.length){this._reflect(ip);return}ip.toss.push(dropped);},
    });

    // STRN 0x5354524E — String functions
    libs.set(0x5354524E,{
      65:ip=>{const a=popStr(ip),b=popStr(ip);pushStr(ip,a+b);},                      // A append
      67:ip=>{const a=popStr(ip),b=popStr(ip);ip.toss.push(a<b?-1:a>b?1:0);},        // C compare
      68:ip=>{this.output+=popStr(ip);},                                                // D display
      70:ip=>{const hay=popStr(ip),needle=popStr(ip);                                  // F find (top=haystack, second=needle)
        const i=hay.indexOf(needle);
        if(i<0){ip.toss.push(0);return;}pushStr(ip,hay.slice(i));},
      71:ip=>{const v=this._popCoords(ip);let s='',x=v.x+ip.sx,y=v.y+ip.sy,z=v.z+ip.sz,ch,lim=0;
        while((ch=this.space.get(x,y,z))!==0&&lim++<65536){s+=String.fromCharCode(ch);x++;}pushStr(ip,s);},
      73:ip=>{pushStr(ip,this._readLine());},                                           // I input
      76:ip=>{const n=ip.toss.pop(),s=popStr(ip);pushStr(ip,s.slice(0,Math.max(0,n)));}, // L left n
      77:ip=>{const n=ip.toss.pop(),start=ip.toss.pop(),s=popStr(ip);                 // M mid
        if(start<0||start>s.length){this._reflect(ip);return}
        pushStr(ip,s.slice(start,start+Math.max(0,n)));},
      78:ip=>{const s=popStr(ip);pushStr(ip,s);ip.toss.push(s.length);},              // N length
      80:ip=>{const v=this._popCoords(ip),s=popStr(ip);                               // P: consume string, write to space
        const ox=v.x+ip.sx,oy=v.y+ip.sy,oz=v.z+ip.sz;
        for(let i=0;i<s.length;i++)this.space.set(ox+i,oy,oz,s.charCodeAt(i));
        this.space.set(ox+s.length,oy,oz,0);},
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
        74:ip=>{const d=ip.toss.pop(),m=ip.toss.pop(),y=ip.toss.pop();if(!validDate(y,m,d)){this._reflect(ip);return}ip.toss.push(toJD(y,m,d));},
        84:ip=>{const doy=ip.toss.pop(),y=ip.toss.pop();if(y===0){this._reflect(ip);return}const jan1=toJD(y,1,1),maxDoy=toJD(y,12,31)-jan1+1;if(doy<1||doy>maxDoy){this._reflect(ip);return}const r=fromJD(jan1+doy);ip.toss.push(r.y);ip.toss.push(r.m);ip.toss.push(r.d);},
        87:ip=>{const d=ip.toss.pop(),m=ip.toss.pop(),y=ip.toss.pop();ip.toss.push(toJD(y,m,d)%7);},
        89:ip=>{const d=ip.toss.pop(),m=ip.toss.pop(),y=ip.toss.pop();if(!validDate(y,m,d)){this._reflect(ip);return}ip.toss.push(toJD(y,m,d)-toJD(y,1,1));},
      });
    }



    // PAWS 0x50415753 — millisecond IP pause
    libs.set(0x50415753,{
      81:ip=>{                                                          // Q: zero delta for N ms, then restore
        const n=ip.toss.pop();
        const dx=ip.dx,dy=ip.dy,dz=ip.dz;
        ip.dx=0;ip.dy=0;ip.dz=0;    // zero actual delta
        setTimeout(()=>{                                                 // restore only active dims
          ip.dx=dx;
          if(this.I.dims>=2)ip.dy=dy;
          if(this.I.dims>=3)ip.dz=dz;
        },Math.max(0,n));
        ip.x+=dx;ip.y+=dy;ip.z+=dz; // manually advance using saved delta
        ip._skipAdvance=true;        // suppress post-execute advance
      },
    });
    // TURT 0x54555254 — Turtle graphics
    {
      let tx=0,ty=0,th=0; // position, heading (degrees, 0=east, CCW)
      let tpen=true,tcolor='#ffffff',twidth=1;
      const CX=250,CY=200; // canvas center
      const d2r=d=>d*Math.PI/180;
      const tc=()=>{const c=document.getElementById('turtCanvas');return c?c.getContext('2d'):null;};
      const statusUpdate=()=>{
        const ep=document.getElementById('turtPos');if(ep)ep.textContent=`${tx|0}, ${ty|0}`;
        const eh=document.getElementById('turtHeading');if(eh)eh.textContent=`${((th%360)+360)%360|0}`;
        const en=document.getElementById('turtPen');if(en){en.textContent=tpen?'down':'up';en.style.color=tpen?'var(--in-color)':'var(--text-muted)';}
      };
      const move=(dist,draw)=>{
        const ctx=tc();
        const nx=tx+dist*Math.cos(d2r(th));
        const ny=ty-dist*Math.sin(d2r(th)); // canvas Y flipped
        if(draw&&tpen&&ctx){
          ctx.strokeStyle=tcolor;ctx.lineWidth=twidth;ctx.lineCap='round';
          ctx.beginPath();ctx.moveTo(CX+tx,CY+ty);ctx.lineTo(CX+nx,CY+ny);ctx.stroke();
        }
        tx=nx;ty=ny;statusUpdate();
      };
      libs.set(0x54555254,{
        70:ip=>{move(ip.toss.pop(),true);},                           // F: forward
        66:ip=>{move(-ip.toss.pop(),true);},                          // B: back
        76:ip=>{th+=ip.toss.pop();statusUpdate();},                   // L: turn left
        82:ip=>{th-=ip.toss.pop();statusUpdate();},                   // R: turn right
        72:ip=>{th=ip.toss.pop();statusUpdate();},                    // H: set heading
        80:ip=>{tpen=ip.toss.pop()!==0;statusUpdate();},             // P: pen up/down
        67:ip=>{const v=ip.toss.pop();tcolor='#'+v.toString(16).padStart(6,'0');}, // C: color (0xRRGGBB)
        87:ip=>{twidth=Math.max(1,ip.toss.pop());},                   // W: pen width
        78:ip=>{ty=ip.toss.pop();tx=ip.toss.pop();statusUpdate();},  // N: teleport (pop y,x)
        68:ip=>{                                                        // D: show/hide display
          const vis=ip.toss.pop()!==0;
          const el=document.getElementById('turtPanel');
          if(el){if(vis)el.classList.add('open');else el.classList.remove('open');}
        },
        69:ip=>{ip.toss.push(tpen?1:0);},                            // E: query pen
        65:ip=>{ip.toss.push(((th%360)+360)%360|0);},               // A: query angle
        81:ip=>{ip.toss.push(ty|0);ip.toss.push(tx|0);},            // Q: query pos (push y,x)
        85:ip=>{ip.toss.push(0);ip.toss.push(0);ip.toss.push(0);ip.toss.push(0);}, // U: bounds (stub)
        73:ip=>{},                                                     // I: print (no-op)
        84:ip=>{this._reflect(ip);},                                  // T: multi-turtle (unsupported)
        88:ip=>{                                                        // X: clear canvas (extension)
          const ctx=tc();if(ctx)ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
          tx=0;ty=0;th=0;tpen=true;tcolor='#ffffff';twidth=1;statusUpdate();
        },
      });
    }

    // MUSE 0x4D555345 — Web Audio sound
    {
      let _ac=null,_gain=null,_osc=null,_vol=0.3,_wave='sine';
      const ac=()=>{
        if(!_ac){
          _ac=new(window.AudioContext||window.webkitAudioContext)();
          _gain=_ac.createGain();_gain.gain.value=_vol;_gain.connect(_ac.destination);
        }
        return _ac;
      };
      const stop=()=>{if(_osc){try{_osc.stop();}catch(e){}}_osc=null;};
      window._museStop=stop;
      const play=(freq,dur)=>{
        const a=ac();stop();
        const o=a.createOscillator();o.type=_wave;
        o.frequency.value=Math.max(1,freq);o.connect(_gain);o.start();_osc=o;
        if(dur>0)setTimeout(()=>{if(_osc===o)stop();},dur);
      };
      libs.set(0x4D555345,{
        78:ip=>{const dur=ip.toss.pop()*10,freq=ip.toss.pop();play(freq,dur);}, // N: note (pop dur-cs, freq)
        84:ip=>{play(ip.toss.pop(),0);},                                          // T: tone on (pop freq)
        83:ip=>{stop();},                                                          // S: stop
        86:ip=>{_vol=ip.toss.pop()/100;if(_gain)_gain.gain.value=_vol;},         // V: volume 0-100
        87:ip=>{const t=['sine','square','sawtooth','triangle'];_wave=t[ip.toss.pop()%4]||'sine';}, // W: waveform 0-3
        66:ip=>{play(440,200);},                                                   // B: beep (440hz, 200ms)
        67:ip=>{const f=ip.toss.pop();play(f,ip.toss.pop()*10);},                // C: chord placeholder (same as N reversed)
        80:ip=>{                                                                    // P: play note by MIDI number
          const dur=ip.toss.pop()*10,midi=ip.toss.pop();
          play(440*Math.pow(2,(midi-69)/12),dur);
        },
      });
    }

    // QUAT 0x51554154 — IP rotation axis control
    // Sets the axis used by [ and ] for 90° turns
    {
      const norm=(x,y,z)=>{const m=Math.sqrt(x*x+y*y+z*z)||1;return{x:Math.round(x/m),y:Math.round(y/m),z:Math.round(z/m)};};
      libs.set(0x51554154,{
        73:ip=>{ip.rotAxis={x:1,y:0,z:0};},   // I — X axis (pitch plane: YZ turns)
        74:ip=>{ip.rotAxis={x:0,y:1,z:0};},   // J — Y axis (roll plane: XZ turns)
        75:ip=>{ip.rotAxis={x:0,y:0,z:1};},   // K — Z axis (yaw plane: XY turns, default)
        86:ip=>{                               // V — pop (z,y,x), set as rotation axis
          const x=ip.toss.pop(),y=ip.toss.pop(),z=ip.toss.pop();
          ip.rotAxis=norm(x,y,z);
        },
        81:ip=>{                               // Q — push current axis (z,y,x)
          ip.toss.push(ip.rotAxis.z);
          ip.toss.push(ip.rotAxis.y);
          ip.toss.push(ip.rotAxis.x);
        },
      });
    }

    {const refc=[];libs.set(0x52454643,{
      82:ip=>{const v=this._popCoords(ip);refc.push(v);ip.toss.push(refc.length-1);},
      68:ip=>{const id=ip.toss.pop();if(!refc[id]){this._reflect(ip);return}const v=refc[id];ip.toss.push(v.x);ip.toss.push(v.y);if(this.I.dims>=3)ip.toss.push(v.z);}
    });}
    return libs;

  }
  run(code,ip){
    const I=this.I,S=I.space,t=ip.toss;
    // Control chars: no-op per spec
    if((code>0&&code<32)||code===127){return;}
    // LUT fast path: handles digits, hex, stack ops, arithmetic, I/O
    const fn=this.lut[code];
    if(fn){fn(ip);return;}
    // A-Z: per-IP fingerprint cache (one array lookup)
    if(code>=65&&code<=90){
      const h=ip.fpCache[code-65];
      if(h){h(ip);return;}
      this._reflect(ip);return;
    }
    switch(code){
      // (stack/arith/IO now handled by LUT — only complex instructions remain)
      case 126:{const c=I.readChar();if(c===null)this._reflect(ip);else t.push(c)}break;
      case 38:{const v=I.readInt();if(v===null)this._reflect(ip);else t.push(v)}break;
      case 62:ip.dx=1;ip.dy=0;ip.dz=0;break;case 60:ip.dx=-1;ip.dy=0;ip.dz=0;break;
      case 118:ip.dx=0;ip.dy=1;ip.dz=0;break;case 94:ip.dx=0;ip.dy=-1;ip.dz=0;break;
      // h/l: only meaningful in 3D — reflect in lower dims
      case 104:if(I.dims>=3){ip.dx=0;ip.dy=0;ip.dz=1;}else this._reflect(ip);break;
      case 108:if(I.dims>=3){ip.dx=0;ip.dy=0;ip.dz=-1;}else this._reflect(ip);break;
      case 114:this._reflect(ip);break;case 122:break;
      // ?: random direction limited to current dims
      case 63:{
        const pool=I.dims>=3
          ?[{x:1,y:0,z:0},{x:-1,y:0,z:0},{x:0,y:1,z:0},{x:0,y:-1,z:0},{x:0,y:0,z:1},{x:0,y:0,z:-1}]
          :I.dims>=2?[{x:1,y:0,z:0},{x:-1,y:0,z:0},{x:0,y:1,z:0},{x:0,y:-1,z:0}]
          :[{x:1,y:0,z:0},{x:-1,y:0,z:0}];
        const d=pool[Math.floor(Math.random()*pool.length)];ip.dx=d.x;ip.dy=d.y;ip.dz=d.z;
      }break;
      case 95:{const v=t.pop();ip.dx=v?-1:1;ip.dy=0;ip.dz=0}break;case 124:{const v=t.pop();ip.dx=0;ip.dy=v?-1:1;ip.dz=0}break;case 109:{const v=t.pop();ip.dx=0;ip.dy=0;ip.dz=v?1:-1}break;
      case 119:{const b=t.pop(),a=t.pop();if(a>b){const nx=-ip.dy,ny=ip.dx;ip.dx=nx;ip.dy=ny}else if(a<b){const nx=ip.dy,ny=-ip.dx;ip.dx=nx;ip.dy=ny}}break;
      case 91:case 93:{
        // 90° rotation of velocity around ip.rotAxis
        // [ = left (n*(n·v) - n×v),  ] = right (n*(n·v) + n×v)
        const{x:nx,y:ny,z:nz}=ip.rotAxis;
        const dot=nx*ip.dx+ny*ip.dy+nz*ip.dz;
        const crx=ny*ip.dz-nz*ip.dy, cry=nz*ip.dx-nx*ip.dz, crz=nx*ip.dy-ny*ip.dx;
        const sign=e.which===91?-1:1; // [ subtracts cross, ] adds
        ip.dx=(nx*dot)+sign*crx|0;
        ip.dy=(ny*dot)+sign*cry|0;
        ip.dz=(nz*dot)+sign*crz|0;
      }break;
      // x: set delta — dims-aware pop
      case 120:{const v=this._popCoords(ip);ip.dx=v.x;ip.dy=v.y;ip.dz=v.z}break;
      // #: trampoline — skip exactly one cell, NO space-skipping
      case 35:this._stepRaw(ip);break;
      case 59:this._reflect(ip);break;
      // j: jump n cells in delta direction — counts LITERAL cells (no space skipping)
      // IP lands on the target cell; _advance in step() then carries it forward normally.
      case 106:{
        const n=t.pop();
        if(n===0)break;
        if(n<0){
          // jump backward: reverse delta, step |n| raw cells, restore delta
          const od=ip.dx,oe=ip.dy,of=ip.dz;
          ip.dx=-od;ip.dy=-oe;ip.dz=-of;
          for(let i=0;i<-n;i++)this._stepRaw(ip);
          ip.dx=od;ip.dy=oe;ip.dz=of;
        }else{
          for(let i=0;i<n;i++)this._stepRaw(ip);
        }
      }break;
      // k: Iterate — execute next instruction n times AT k (not at operand cell).
      // Spaces and ; blocks are skipped to find the operand.
      // n=0: advance IP to operand cell (so normal advance skips it).
      // n>0: execute opCode n times at k; IP stays at k; normal _advance then
      //      carries IP forward to the operand, which executes once more naturally.
      // n<0: reflect.
      case 107:{
        const n=t.pop();
        if(n<0){this._reflect(ip);break;}
        const{x:opX,y:opY,z:opZ,code:opCode}=this._findNextOp(ip);
        if(n===0){
          // Skip operand: land on it so _advance moves past it
          ip.x=opX;ip.y=opY;ip.z=opZ;
          break;
        }
        // Execute n times AT the k cell (ip position unchanged between runs
        // unless the instruction itself moves ip, e.g. #)
        for(let i=0;i<n;i++)this.run(opCode,ip);
        // DO NOT advance to operand — leave IP at k (or wherever the
        // instruction moved it). Normal _advance in step() handles movement.
      }break;
      case 34:ip.stringMode=!ip.stringMode;break;
      // ' fetch: land on the LITERAL next cell (no space-skipping)
      case 39:{this._stepRaw(ip);t.push(S.get(ip.x,ip.y,ip.z))}break;
      // s store: write to the LITERAL next cell (no space-skipping)
      case 115:{const c=t.pop();this._stepRaw(ip);S.set(ip.x,ip.y,ip.z,c)}break;
      // g: pop coords (dims-aware), push cell value
      case 103:{const v=this._popCoords(ip);const gx=v.x+ip.sx,gy=v.y+ip.sy,gz=v.z+ip.sz;if(!I.allowNeg&&(gx<0||gy<0||gz<0)){t.push(0);break;}t.push(S.get(gx,gy,gz));I.pgFlash.push({x:gx,y:gy,z:gz,type:'g',ttl:8});}break;
      // p: pop coords (dims-aware), then pop value, write cell
      case 112:{const v=this._popCoords(ip);const px=v.x+ip.sx,py=v.y+ip.sy,pz=v.z+ip.sz;const c=t.pop();if(!I.allowNeg&&(px<0||py<0||pz<0))break;S.set(px,py,pz,c);I.pgFlash.push({x:px,y:py,z:pz,type:'p',ttl:8});}break;
      // { Begin Block
      // Spec order:
      //   1. Pop n.
      //   2. Push new stack onto stack-stack (old TOSS becomes SOSS).
      //   3a. If n>0: transfer n items from SOSS to new TOSS.
      //   3b. If n<0: push |n| zeros onto SOSS (old TOSS).
      //   4. Push storage offset onto SOSS.
      //   5. Update storage offset to cell after {.
      case 123:{
        const n=t.pop(), ot=ip.toss;
        // 1. If n>0, capture the top n items from old TOSS before we touch it
        const xfer=[];
        if(n>0){for(let i=0;i<n;i++)xfer.unshift(ot.pop());}
        // 2. If n<0, push |n| zeros onto old TOSS (it becomes SOSS)
        if(n<0){for(let i=0;i<-n;i++)ot.push(0);}
        // 3. Push storage offset onto old TOSS (becomes SOSS)
        ot.push(ip.sx);
        if(I.dims>=2)ot.push(ip.sy);
        if(I.dims>=3)ot.push(ip.sz);
        // 4. Old TOSS becomes SOSS; new empty TOSS is current
        ip.soss.push(ot);ip.toss=new Stack();
        // 5. Transfer captured items to new TOSS
        xfer.forEach(v=>ip.toss.push(v));
        // 6. Advance storage offset to cell after {
        ip.sx=ip.x+ip.dx;
        ip.sy=I.dims>=2?ip.y+ip.dy:0;
        ip.sz=I.dims>=3?ip.z+ip.dz:0;
      }break;
      // } End Block
      // Reverse of {: restore old TOSS, restore SO, transfer items.
      case 125:{
        if(!ip.soss.length){this._reflect(ip);break;}
        const n=ip.toss.pop();
        // 1. Capture n items from new TOSS to transfer to old TOSS
        const xfer=[];
        if(n>0)for(let i=0;i<n;i++)xfer.unshift(ip.toss.pop());
        // 2. Restore old TOSS
        const ot=ip.soss.pop();
        // 3. Pop SO — { pushed sx first, then sy, then sz (if dims allow)
        //    so top of stack is sz (if 3D), then sy, then sx
        if(I.dims>=3)ip.sz=ot.pop();else ip.sz=0;
        if(I.dims>=2)ip.sy=ot.pop();else ip.sy=0;
        ip.sx=ot.pop();
        // 4. If n<0: pop |n| items from the now-restored TOSS
        if(n<0)for(let i=0;i<-n;i++)ot.pop();
        // 5. Make old TOSS current, then push transferred items
        ip.toss=ot;
        xfer.forEach(v=>ot.push(v));
      }break;
      case 117:{if(!ip.soss.length){this._reflect(ip);break}const n=ip.toss.pop(),ss=ip.soss[ip.soss.length-1];if(n>0){for(let i=0;i<n;i++)ip.toss.push(ss.len?ss.pop():0)}else if(n<0){for(let i=0;i<-n;i++)ss.push(ip.toss.pop())}}break;
      case 116:ip._fork=ip.fork();break;
      case 64:ip.alive=false;break;
      case 113:{const rc=t.pop();I.halted=true;I.ips.forEach(p=>p.alive=false);if(I.onHalt)I.onHalt(rc)}break;
      // y: system info — dims-aware, correct stack reporting
      case 121:{
        const n=t.pop(), b=S.getBounds(), now=new Date(), d=I.dims;
        // sys[0] = topmost item (flags). Build top-to-bottom.
        const sys=[];
        const vec=(x,y,z)=>{if(d>=3)sys.push(z);if(d>=2)sys.push(y);sys.push(x);};
        sys.push(1);             // [0]  flags: only t (concurrent) is implemented
        sys.push(4);             // [1]  bytes per cell
        sys.push(0x54524636);    // [2]  handprint "TRF6"
        sys.push(1);             // [3]  version
        sys.push(0);             // [4]  operating paradigm (0 = unavailable)
        sys.push(47);            // [5]  path separator '/'
        sys.push(d);             // [6]  dimensions (scalars per vector)
        sys.push(ip.id);         // [7]  unique IP id
        sys.push(0);             // [8]  team number
        vec(ip.x,ip.y,ip.z);    // [9..]  IP position
        vec(ip.dx,ip.dy,ip.dz); //        IP delta
        vec(ip.sx,ip.sy,ip.sz); //        storage offset
        vec(b.x0,b.y0,b.z0);    //        least point (absolute)
        vec(b.x1-b.x0,b.y1-b.y0,b.z1-b.z0); // greatest point RELATIVE to least
        // date: (year-1900)*256*256 + month*256 + day   (note: spec date first, time second)
        sys.push((now.getFullYear()-1900)*65536+(now.getMonth()+1)*256+now.getDate());
        sys.push(now.getHours()*65536+now.getMinutes()*256+now.getSeconds());
        // stack info: count on top, then TOSS size, then SOSS top-to-bottom
        sys.push(ip.soss.length + 1);        // total stack count
        sys.push(ip.toss.len);               // TOSS (top of stack-stack) size
        for(let i=ip.soss.length-1;i>=0;i--) sys.push(ip.soss[i].len); // SOSS top→bottom
        // null-terminated command line args (just null null for us)
        sys.push(0); sys.push(0);
        // null-terminated env vars (just a terminating null)
        sys.push(0);
      
        if(n>0){
          // Push everything, pick nth from top (may reach pre-y stack), clean up
          const before=t.d.length;
          for(let i=sys.length-1;i>=0;i--) t.push(sys[i]); // sys[0] on top
          const pick = t.d[t.d.length - n] ?? 0;
          t.d.length = before;
          t.push(pick);
        } else {
          // 0y or negative: push all, sys[0] ends up on top → push in reverse
          for(let i=sys.length-1;i>=0;i--) t.push(sys[i]);
        }
      }break;
      case 40:{const n=t.pop();let id=0;for(let i=0;i<n;i++)id=(id*256+t.pop())|0;const lib=this.libs.get(id);if(!lib){this._reflect(ip);break}for(let c=65;c<=90;c++)if(lib[c]){if(!ip.fp.has(c))ip.fp.set(c,[]);ip.fp.get(c).push(lib[c]);ip.fpCache[c-65]=lib[c];}t.push(id);t.push(1)}break;
      case 41:{const n=t.pop();let id=0;for(let i=0;i<n;i++)id=(id*256+t.pop())|0;const lib=this.libs.get(id);if(!lib){this._reflect(ip);break}for(let c=65;c<=90;c++){const s=ip.fp.get(c);if(s&&s.length&&lib[c]){s.pop();ip.fpCache[c-65]=s.length?s[s.length-1]:null;}}}break;
      case 61:case 105:case 111:this._reflect(ip);break;
      case 32:break;
      default:this._reflect(ip);break;
    }
  }
}
class Interpreter{
  constructor(){this.space=new FungeSpace();this.ips=[];this.deadIps=[];this.tick=0;this.halted=false;this.paused=false;this.output='';this.inputBuf='';this.inputPos=0;this.dims=3;this.allowNeg=false;this.traceGlobal=false;this.breakpoints=[];this.exec=new InstructionExecutor(this);this.onHalt=null;this.onOut=null;this.onBreak=null;
    this.heatmap=new Map();   // cellKey → Map(ipId → visitCount)
    this.pgFlash=[];          // [{x,y,z,type:'p'|'g',ttl}]
  }
  init(){_uid=0;this.ips=[new IP()];this.deadIps=[];this.tick=0;this.halted=false;this.output='';}
  _wrap(ip){
    const b=this.space.getBounds();
    const an=this.allowNeg;
    const x0=an?b.x0:Math.max(0,b.x0),x1=b.x1,y0=an?b.y0:Math.max(0,b.y0),y1=b.y1,z0=an?b.z0:Math.max(0,b.z0),z1=b.z1;
    if(ip.x>=x0&&ip.x<=x1&&ip.y>=y0&&ip.y<=y1&&ip.z>=z0&&ip.z<=z1)return;
    // Cardinal delta: per-axis modulo is correct and O(1)
    if(ip.dy===0&&ip.dz===0){const w=x1-x0+1;ip.x=x0+((ip.x-x0)%w+w)%w;return;}
    if(ip.dx===0&&ip.dz===0){const w=y1-y0+1;ip.y=y0+((ip.y-y0)%w+w)%w;return;}
    if(ip.dx===0&&ip.dy===0){const w=z1-z0+1;ip.z=z0+((ip.z-z0)%w+w)%w;return;}
    // Non-cardinal: walk backwards to find the ray's re-entry point
    ip.x-=ip.dx;ip.y-=ip.dy;ip.z-=ip.dz;
    let g=0;while(g++<1e6){const nx=ip.x-ip.dx,ny=ip.y-ip.dy,nz=ip.z-ip.dz;if(nx<x0||nx>x1||ny<y0||ny>y1||nz<z0||nz>z1)break;ip.x=nx;ip.y=ny;ip.z=nz;}
  }
  _advance(ip){
    const b=this.space.getBounds();
    const an=this.allowNeg;
    const x0=an?b.x0:Math.max(0,b.x0),x1=b.x1,y0=an?b.y0:Math.max(0,b.y0),y1=b.y1,z0=an?b.z0:Math.max(0,b.z0),z1=b.z1;
    const w=(ip)=>{
      if(ip.x>=x0&&ip.x<=x1&&ip.y>=y0&&ip.y<=y1&&ip.z>=z0&&ip.z<=z1)return;
      if(ip.dy===0&&ip.dz===0){const s=x1-x0+1;ip.x=x0+((ip.x-x0)%s+s)%s;return;}
      if(ip.dx===0&&ip.dz===0){const s=y1-y0+1;ip.y=y0+((ip.y-y0)%s+s)%s;return;}
      if(ip.dx===0&&ip.dy===0){const s=z1-z0+1;ip.z=z0+((ip.z-z0)%s+s)%s;return;}
      ip.x-=ip.dx;ip.y-=ip.dy;ip.z-=ip.dz;
      let g=0;while(g++<1e6){const nx=ip.x-ip.dx,ny=ip.y-ip.dy,nz=ip.z-ip.dz;if(nx<x0||nx>x1||ny<y0||ny>y1||nz<z0||nz>z1)break;ip.x=nx;ip.y=ny;ip.z=nz;}
    };
    ip.x+=ip.dx;ip.y+=ip.dy;ip.z+=ip.dz;w(ip);
    if(ip.stringMode)return;
    const S=this.space;let g=0;
    while(g++<1e5){
      const c=S.get(ip.x,ip.y,ip.z);
      if(c===32){ip.x+=ip.dx;ip.y+=ip.dy;ip.z+=ip.dz;w(ip);}
      else if(c===59){let g2=0;do{ip.x+=ip.dx;ip.y+=ip.dy;ip.z+=ip.dz;w(ip);if(g2++>1e5)break;}while(S.get(ip.x,ip.y,ip.z)!==59);ip.x+=ip.dx;ip.y+=ip.dy;ip.z+=ip.dz;w(ip);}
      else break;
    }
  }
  // Instructions that cause direction change: classify cause
  static _dirCause(c){
    // Direct cardinal/diagonal: ><^vhl↘↗↙↖⊕z⊖z and r
    if([62,60,94,118,104,108].includes(c))return'cmd';
    // x: set delta from stack
    if(c===120)return'x';
    // branch: |_m w
    if([124,95,109,119].includes(c))return'branch';
    // ? random
    if(c===63)return'rand';
    return null;
  }
  static _shouldTrace(c){
    // Skip spaces and ;
    return c!==32&&c!==59;
  }
  step(){
    if(this.halted||this.paused)return;
    const next=[];
    // Skip BP pre-pass once after a resume so we don't immediately re-hit same BP
    const skipBp=this._skipBpOnce;this._skipBpOnce=false;
    for(const ip of this.ips){
      if(!ip.alive)continue;
      const c=this.space.get(ip.x,ip.y,ip.z);
      const doTrace=(this.traceGlobal||ip.tracing)&&Interpreter._shouldTrace(c);
      // — Breakpoint check (before tick increment so tick matches display) —
      let bpHit=null;
      if(!skipBp)for(const bp of this.breakpoints){
        if(!bp.enabled)continue;
        if(bp.x!==ip.x||bp.y!==ip.y||bp.z!==ip.z)continue;
        const{cond,act}=bp;
        if(cond.vel&&(cond.dx!==ip.dx||cond.dy!==ip.dy||cond.dz!==ip.dz))continue;
        if(cond.top!==null&&ip.toss.d[ip.toss.d.length-1]!==cond.top)continue;
        if(cond.tick){const t=this.tick;if(cond.tick.op==='<'&&!(t<cond.tick.n))continue;if(cond.tick.op==='>'&&!(t>cond.tick.n))continue;if(cond.tick.op==='='&&t!==cond.tick.n)continue;}
        bpHit=bp;break;
      }
      if(bpHit){
        const{act}=bpHit;
        if(act.inject){act.inject.split(',').forEach(s=>{const t=s.trim();if(t==='$'){ip.toss.pop();}else{const n=parseInt(t,10);if(!isNaN(n))ip.toss.push(n);}});}
        if(act.trace){if(act.traceTarget==='all')this.ips.forEach(i=>i.tracing=act.traceOn);else ip.tracing=act.traceOn;}
        if(act.break&&!act.logOnly){this.paused=true;this._skipBpOnce=true;if(this.onBreak)this.onBreak(ip,bpHit);}
      }
      if(this.paused){next.push(...this.ips.filter(i=>i.alive));break;}
    }
    if(this.paused)return;
    this.tick++;
    // Age p/g flashes
    this.pgFlash=this.pgFlash.filter(f=>{f.ttl--;return f.ttl>0;});
    for(const ip of this.ips){
      if(!ip.alive)continue;

      const c=this.space.get(ip.x,ip.y,ip.z);
      // Heatmap
      const hk=`${ip.x}|${ip.y}|${ip.z}`;
      if(!this.heatmap.has(hk))this.heatmap.set(hk,new Map());
      const ipMap=this.heatmap.get(hk);ipMap.set(ip.id,(ipMap.get(ip.id)||0)+1);
      const doTrace=(this.traceGlobal||ip.tracing)&&Interpreter._shouldTrace(c);
      // — Trace pre —
      let tracePre=null;
      if(doTrace){
        tracePre={ddx:ip.dx,ddy:ip.dy,ddz:ip.dz};
        ip.toss._rec={popped:[],pushed:[]};
      }
      // — Execute —
      if(ip.stringMode){
        if(c===34){ip.stringMode=false;} // closing " — falls through to trace post below
        else if(c===32){
          ip.toss.push(32); // push happens here, _rec will capture it if set
          this._advance(ip);
          let g=0;
          while(this.space.get(ip.x,ip.y,ip.z)===32&&g++<1e5){
            ip.x+=ip.dx;ip.y+=ip.dy;ip.z+=ip.dz;this._wrap(ip);
          }
          // Emit trace entry for the space push before continuing
          if(tracePre){
            const rec=ip.toss._rec||{popped:[],pushed:[]};ip.toss._rec=null;
            ip.traceLog.push({tick:this.tick,ipId:ip.id,x:ip.x,y:ip.y,z:ip.z,code:c,popped:rec.popped,pushed:rec.pushed,dir:null,fullStack:null});
            if(ip.traceLog.length>10000)ip.traceLog.shift();
          }
          if(ip.alive){
            if(ip._fork){this._advance(ip._fork);next.push(ip._fork);ip._fork=null;}
            next.push(ip);
          }else this.deadIps.push(ip);
          continue;
        }
        else{ip.toss.push(c);}
      }else{
        this.exec.run(c,ip);
      }
      // — Trace post —
      if(tracePre){
        const rec=ip.toss._rec||{popped:[],pushed:[]};
        ip.toss._rec=null;
        const entry={
          tick:this.tick,ipId:ip.id,
          x:ip.x,y:ip.y,z:ip.z,
          code:c,
          popped:rec.popped,pushed:rec.pushed,
          dir:null,
          fullStack:null
        };
        // Direction change?
        if(ip.dx!==tracePre.ddx||ip.dy!==tracePre.ddy||ip.dz!==tracePre.ddz){
          entry.dir={
            from:{dx:tracePre.ddx,dy:tracePre.ddy,dz:tracePre.ddz},
            to:{dx:ip.dx,dy:ip.dy,dz:ip.dz},
            by:Interpreter._dirCause(c)||'?'
          };
        }
        if(doTrace){
          ip.traceLog.push(entry);
          if(ip.traceLog.length>10000)ip.traceLog.shift();
        }
      }
      if(ip.alive){
        if(ip._skipAdvance){ip._skipAdvance=false;}else{this._advance(ip);}
        if(ip._fork){this._advance(ip._fork);next.push(ip._fork);ip._fork=null;}
        next.push(ip);
      }else this.deadIps.push(ip);
    }
    this.ips=next;
    if(!next.length&&!this.halted){this.halted=true;if(this.onHalt)this.onHalt(0);}
  }
  emit(s){this.output+=s;if(this.onOut)this.onOut(s);}
  readChar(){if(this.inputPos>=this.inputBuf.length)return null;return this.inputBuf.charCodeAt(this.inputPos++);}
  readInt(){const s=this.inputBuf.substring(this.inputPos);const m=s.match(/([+\-]?\d+)/);if(!m){this.inputPos=this.inputBuf.length;return null;}const idx=s.indexOf(m[0]);this.inputPos+=idx+m[0].length;return parseInt(m[0],10);}
  feedInput(s){this.inputBuf+=s+'\n';}
  clearInput(){this.inputBuf='';this.inputPos=0;}
  get inputRemaining(){return Math.max(0,this.inputBuf.length-this.inputPos);}
  get inputPreview(){return this.inputBuf.slice(this.inputPos);}
}

/* ═══════════════════════════════════════════════════════════
   THEMES
   ═══════════════════════════════════════════════════════════ */
