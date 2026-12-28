/* brain.js - what Limitless understands, picks and remembers. No screen code and no network:
   everything here is a plain function of what it is given, so test/brain.js can run it in Node.

     BRAIN.parse(text, ctx)   what a typed line means: a list of readings, best first
     BRAIN.pick(ctx)          what to do now, ranked, each with a reason
     BRAIN.ask(text, ctx)     an answer from the record, with what it was worked out from
     BRAIN.estimate(title, ctx)  how long that usually takes, or null

   Times are milliseconds. A "day" is a key like 2026-12-28. ctx.tz is a list of [ms, minutes east of
   UTC], so a day lived in New York stays that day after a flight. */
(function(root){
  "use strict";
  var MIN=60000, DAYMS=86400000;
  function pad(n){ return (n<10?"0":"")+n; }
  function hmin(m){ m=Math.max(0,Math.round(m||0)); var h=Math.floor(m/60); return h>0 ? (h+"h"+(m%60 ? " "+pad(m%60)+"m" : "")) : (m+" min"); }

  // ---------------- words ----------------
  function fold(s){
    s=String(s||"").toLowerCase().replace(/[\u2018\u2019\u02bc]/g,"'").replace(/[\u2013\u2014\u2212]/g,"-").replace(/\u0142/g,"l").replace(/\u00df/g,"ss");
    try{ s=s.normalize("NFD").replace(/[\u0300-\u036f]/g,""); }catch(e){}
    return s;
  }
  var STOP={}; ("a an the to for of on in with and or my your at is are was were be been it its this that these those up do did does i we me us from by as so some "+
    "about into out off just please again then than their his her he she they them our have has had will would can could should").split(" ").forEach(function(w){ STOP[w]=1; });
  var SAME={workout:"exercis", train:"exercis", gym:"exercis", mail:"email", inbox:"email", phon:"call", meditat:"meditat", mindful:"meditat"};
  function undouble(w){ return /([bcdfgkmnprtv])\1$/.test(w) ? w.slice(0,-1) : w; }
  function stem(w){
    if(w.length<=3 || /\d/.test(w)) return SAME[w]||w;
    if(/ies$/.test(w)) w=w.slice(0,-3)+"y";
    else if(/ied$/.test(w)) w=w.slice(0,-3)+"y";
    else if(/s$/.test(w) && !/(ss|us|is)$/.test(w)) w=w.slice(0,-1);
    if(/ing$/.test(w) && w.length>5) w=undouble(w.slice(0,-3));
    else if(/ed$/.test(w) && w.length>4 && !/eed$/.test(w)) w=undouble(w.slice(0,-2));
    if(/ion$/.test(w) && w.length>6) w=w.slice(0,-3);
    if(/e$/.test(w) && w.length>4) w=w.slice(0,-1);
    return SAME[w]||w;
  }
  function words(s){ return fold(s).replace(/'/g,"").split(/[^a-z0-9]+/).filter(Boolean); }
  var MEMO={}, MEMON=0;
  function tokens(s){
    s=String(s||""); var k="$"+s, got=MEMO[k]; if(got) return got;
    var all=words(s), t=all.filter(function(w){ return !STOP[w]; }), r=(t.length ? t : all).map(stem);
    if(++MEMON>4000){ MEMO={}; MEMON=1; }
    return (MEMO[k]=r);
  }
  function near(a,b){                                 // one letter off, in a word long enough for that to mean a typo
    if(Math.max(a.length,b.length)<5 || Math.min(a.length,b.length)<4 || Math.abs(a.length-b.length)>1) return false;
    var i=0; while(i<a.length && a[i]===b[i]) i++;
    if(a.length===b.length) return a.slice(i+1)===b.slice(i+1) || (a[i]===b[i+1] && a[i+1]===b[i] && a.slice(i+2)===b.slice(i+2));
    return a.length>b.length ? a.slice(i+1)===b.slice(i) : a.slice(i)===b.slice(i+1);
  }
  function hit(q, T){                                 // how well one word is found among many
    var best=0;
    for(var i=0;i<T.length;i++){ var t=T[i];
      if(t===q) return 1;
      if(q.length>=3 && t.indexOf(q)===0) best=Math.max(best,.85);
      else if(t.length>=4 && q.indexOf(t)===0 && q.length-t.length<=3) best=Math.max(best,.8);
      else if(near(q,t)) best=Math.max(best,.7);
    }
    return best;
  }
  function weight(w){ return Math.min(6, Math.max(2,w.length)); }
  function cover(Q, T){ var a=0,b=0,n=0; Q.forEach(function(q){ var w=weight(q), h=hit(q,T); b+=w; a+=w*h; if(h>0) n++; }); return {c:b?a/b:0, n:n}; }
  function same(a,b){ return words(a).join(" ")===words(b).join(" "); }
  function score(q, texts){
    var Q=tokens(q), best=0;
    if(!Q.length) return 0;
    texts.forEach(function(t){ if(!t) return;
      if(same(q,t)){ best=Math.max(best,1.2); return; }
      var T=tokens(t), c=cover(Q,T); if(c.c<.55) return;
      best=Math.max(best, c.c*.88 + .12*Math.min(1, Q.length/Math.max(1,T.length)));
    });
    return best;
  }
  function rank(q, list, texts){
    return list.map(function(x){ return {x:x, s:score(q, texts(x))}; }).filter(function(r){ return r.s>=.55; }).sort(function(a,b){ return b.s-a.s; });
  }
  function itemTexts(i){ return [i.label, i.name]; }
  // "3", "#3" or words -> list items. sure: nothing else comes close.
  function findItem(q, items){
    q=String(q||"").trim().replace(/^(the|my|number|item|no\.?|nr\.?)\s+/i,"");
    var m=/^#?(\d{1,3})$/.exec(q);
    if(m){ var hit0=items.filter(function(i){ return i.n===+m[1]; }); return {hits:hit0, sure:!!hit0.length, num:+m[1]}; }
    if(!q || !tokens(q).length) return {hits:[], sure:false};
    var r=rank(q, items, itemTexts);
    return {hits:r.map(function(z){ return z.x; }), top:r.length?r[0].s:0,
            sure: r.length>0 && (r[0].s>=1.2 || (r[0].s>=.7 && (r.length<2 || r[0].s-r[1].s>=.06)))};
  }

  // ---------------- days ----------------
  function keyOf(d){ return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate()); }
  function dayOf(key){ var p=key.split("-"); return new Date(+p[0], +p[1]-1, +p[2], 12); }      // noon: never on a clock change
  function addDays(key, n){ var d=dayOf(key); d.setDate(d.getDate()+n); return keyOf(d); }
  function daysBetween(a,b){ return Math.round((dayOf(b)-dayOf(a))/DAYMS); }
  var MON=["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
  var MONN=["January","February","March","April","May","June","July","August","September","October","November","December"];
  var WD=["sunday","monday","tuesday","wednesday","thursday","friday","saturday"], WDS=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
  var MRE="(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
  var WRE="(sunday|monday|tuesday|wednesday|thursday|friday|saturday)", WAB="(sun|mon|tues?|wed|thur?s?|fri|sat)";
  function wdOf(s){ s=s.slice(0,3); for(var i=0;i<7;i++) if(WD[i].slice(0,3)===s) return i; return -1; }
  function sayDay(key, now, long){
    var t=keyOf(new Date(now)), n=daysBetween(t,key), d=dayOf(key);
    if(n===0) return "today"; if(n===1) return "tomorrow"; if(n===-1) return "yesterday";
    var s=WDS[d.getDay()]+", "+MONN[d.getMonth()].slice(0,3)+" "+d.getDate();
    if(d.getFullYear()!==new Date(now).getFullYear() && Math.abs(n)>60) s+=" "+d.getFullYear();
    return s;
  }
  function ymd(y,m,d){ var x=new Date(y,m,d,12); return (x.getMonth()===m && x.getDate()===d) ? keyOf(x) : null; }
  function year4(y){ return y==null ? null : (+y<100 ? 2000+ +y : +y); }

  // The first date named in `text`, for something still to come. {key, rest, phrase} or null.
  function when(text, now){
    var today=keyOf(new Date(now)), dow=new Date(now).getDay(), src=" "+text+" ", f=fold(src);
    if(f.length!==src.length) f=src.toLowerCase();     // positions must line up with what was typed
    var PRE="(?:\\b(?:due|by|on|before|until|till|for|this|coming|starting|from)\\s+)*";
    function ahead(m,d,y){                             // a month and a day: this year, or next if it has passed
      var Y=new Date(now).getFullYear(); if(y!=null) return ymd(year4(y),m,d);
      var k=ymd(Y,m,d); if(k && daysBetween(k,today)>31) k=ymd(Y+1,m,d); return k; }
    var rules=[
      [PRE+"\\b(\\d{4})-(\\d{1,2})-(\\d{1,2})\\b", function(m){ return ymd(+m[1],+m[2]-1,+m[3]); }],
      [PRE+"\\b"+MRE+"\\s*(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s*(\\d{4}))?(?!:)", function(m){ return ahead(MON.indexOf(m[1].slice(0,3)),+m[2],m[3]); }],
      [PRE+"\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?"+MRE+"\\b(?:,?\\s*(\\d{4}))?", function(m){ return ahead(MON.indexOf(m[2].slice(0,3)),+m[1],m[3]); }],
      ["(?:(?:\\b(?:due|by|on|before|until|till)\\s+)+(?!24/7)(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?\\b|"+PRE+"\\b(\\d{1,2})/(\\d{1,2})/(\\d{2,4})\\b|\\b(?!24/7)(\\d{1,2})/(\\d{1,2})(?=\\s*$|\\s+(?:to|in)\\s+(?:need|should|next|later)\\b))", function(M){ var m=M[1]?[0,M[1],M[2],M[3]]:M[4]?[0,M[4],M[5],M[6]]:[0,M[7],M[8],null]; var a=+m[1], b=+m[2]; return a>12 ? ahead(b-1,a,m[3]) : ahead(a-1,b,m[3]); }],
      [PRE+"\\b(?:today|tonight|now)\\b(?=\\s*$|\\s+(?:to|in|at)\\b)", function(){ return today; }],
      [PRE+"\\b(?:today|tonight)\\b(?!')", function(){ return today; }],
      [PRE+"\\b(?:the )?day after tomorrow\\b", function(){ return addDays(today,2); }],
      [PRE+"\\b(?:tomorrow|tomorow|tommorow|tommorrow|tmrw|tmr|tmw)\\b", function(){ return addDays(today,1); }],
      [PRE+"\\bin\\s+(a|an|one|two|three|\\d{1,3})\\s+(day|week|month)s?\\b", function(m){ var n={a:1,an:1,one:1,two:2,three:3}[m[1]]||+m[1];
        if(m[2]==="month"){ var d=dayOf(today); d.setMonth(d.getMonth()+n); return keyOf(d); } return addDays(today, m[2]==="week"?7*n:n); }],
      [PRE+"\\b(?:the\\s+)?end of (?:the |this )?(week|month|year)\\b", function(m){ var d=new Date(now);
        return m[1]==="week" ? addDays(today,(5-dow+7)%7) : m[1]==="month" ? keyOf(new Date(d.getFullYear(),d.getMonth()+1,0,12)) : ymd(d.getFullYear(),11,31); }],
      [PRE+"\\b(eow|eom|eoy)\\b", function(m){ var d=new Date(now); return m[1]==="eow" ? addDays(today,(5-dow+7)%7) : m[1]==="eom" ? keyOf(new Date(d.getFullYear(),d.getMonth()+1,0,12)) : ymd(d.getFullYear(),11,31); }],
      [PRE+"\\bnext week\\b", function(){ return addDays(today, ((8-dow)%7)||7); }],
      [PRE+"\\bnext month\\b", function(){ var d=new Date(now); return keyOf(new Date(d.getFullYear(),d.getMonth()+1,1,12)); }],
      [PRE+"\\b(?:the\\s+)?weekend\\b", function(){ return addDays(today,(6-dow+7)%7); }],
      [PRE+"\\bnext\\s+"+WRE+"\\b", function(m){ return nextWd(wdOf(m[1]),true); }],
      [PRE+"\\b"+WRE+"\\b(?!')", function(m){ return nextWd(wdOf(m[1]),false); }],
      ["(?:\\b(?:due|by|on|before|until|till|this)\\s+)+"+WAB+"\\b", function(m){ return nextWd(wdOf(m[1]),false); }],
      ["\\bnext\\s+"+WAB+"\\b", function(m){ return nextWd(wdOf(m[1]),true); }],
      ["\\s"+WAB+"(?=\\s*$|\\s+(?:at\\s+)?\\d{1,2}(?::\\d\\d)?\\s*(?:am|pm)?\\s*$)", function(m){ return nextWd(wdOf(m[1]),false); }],
      ["(?:\\b(?:due|by|on|before|until|till)\\s+)+the\\s+(\\d{1,2})(?:st|nd|rd|th)\\b", function(m){ var d=new Date(now), k=ymd(d.getFullYear(),d.getMonth(),+m[1]);
        return k && k>=today ? k : ymd(d.getMonth()===11?d.getFullYear()+1:d.getFullYear(),(d.getMonth()+1)%12,+m[1]); }]
    ];
    function nextWd(w, next){ var n=(w-dow+7)%7||7; if(next){ var monday=(8-dow)%7||7; if(n<monday) n+=7; } return addDays(today,n); }
    for(var i=0;i<rules.length;i++){
      var re=new RegExp(rules[i][0]), m=re.exec(f); if(!m) continue;
      var key=rules[i][1](m); if(!key) continue;
      var rest=(src.slice(0,m.index)+" "+src.slice(m.index+m[0].length)).replace(/\s+/g," ").trim().replace(/\s+([,.;])/g,"$1").replace(/[,;]\s*$/,"").trim();
      return {key:key, rest:rest, phrase:src.slice(m.index,m.index+m[0].length).trim()};
    }
    return null;
  }

  // "45 min", "1h20", "half an hour" -> {min, rest}
  function duration(text){
    var t=" "+fold(text)+" ", m, n=null;
    var tries=[
      [/\b(?:an|one) hour and a half\b/, function(){ return 90; }],
      [/\bhalf an? hour\b|\bhalf hour\b/, function(){ return 30; }],
      [/\b(?:a )?quarter of an hour\b/, function(){ return 15; }],
      [/\b(\d{1,2})\s*(?:h|hrs?|hours?)\s*(?:and\s*)?(\d{1,2})\s*(?:m|mins?|minutes?)?\b/, function(x){ return +x[1]*60+ +x[2]; }],
      [/\b(\d{1,2}(?:[.,]\d+)?)\s*-?\s*(?:h|hrs?|hours?)\b/, function(x){ return Math.round(parseFloat(x[1].replace(",","."))*60); }],
      [/\b(?:an|one|a) hour\b/, function(){ return 60; }],
      [/\btwo hours\b/, function(){ return 120; }],
      [/\b(\d{1,3})\s*-?\s*(?:m|mins?|minutes?)\b/, function(x){ return +x[1]; }]];
    for(var i=0;i<tries.length;i++){ m=tries[i][0].exec(t); if(m){ n=tries[i][1](m); break; } }
    if(!n || n<1 || n>960) return null;
    var src=" "+text+" "; if(src.length!==t.length) src=t;
    return {min:n, rest:(src.slice(0,m.index)+" "+src.slice(m.index+m[0].length)).replace(/\s+/g," ").trim()};
  }
  function clock(h, mi, ap, now, after){              // a clock time that has already happened: the latest one before `now`
    h=+h; mi=+(mi||0); if(h>23||mi>59||(ap&&(h>12||h<1))) return null;
    var hs = ap ? [ap[0]==="p" ? (h%12)+12 : h%12] : (h<=12 && h>0 ? [h%12, h%12+12] : [h]), best=null;
    hs.forEach(function(H){ [0,-1].forEach(function(d){ var x=new Date(now); x.setDate(x.getDate()+d); x.setHours(H,mi,0,0); var t=x.getTime();
      if(t<=now+MIN && (after==null || t>after) && (best==null || t>best)) best=t; }); });
    return best;
  }
  function range(text, now, loose){                   // "7-8am", "from 14:00 to 14:40"
    var re=/\b(from\s+|between\s+)?(\d{1,2})(?::(\d\d))?\s*(am|pm)?\s*(?:-|to|until|till|and)\s*(\d{1,2})(?::(\d\d))?\s*(am|pm)?\b/, t=fold(text), m=re.exec(t); if(!m) return null;
    if(!(m[1] || m[3] || m[6] || m[4] || m[7] || loose)) return null;
    var ap1=m[4]||null, ap2=m[7]||null;
    if(!ap1 && ap2) ap1 = (+m[2]%12)<=(+m[5]%12) ? ap2 : (ap2==="pm"?"am":"pm");
    var e=clock(m[5],m[6],ap2,now); if(e==null) return null;
    var best=null;
    for(var k=0;k<2;k++){ [m[2]%12,(m[2]%12)+12,+m[2]].forEach(function(H){ if(ap1 && H!==(ap1==="pm"?(m[2]%12)+12:m[2]%12)) return; if(+m[2]>12 && H!==+m[2]) return;
      var x=new Date(e); x.setDate(x.getDate()-k); x.setHours(H,+(m[3]||0),0,0); var s=x.getTime(); if(s<e && (best==null || s>best)) best=s; }); }
    if(best==null || e-best>12*3600000) return null;
    return {s:best, e:e, rest:(text.slice(0,m.index)+" "+text.slice(m.index+m[0].length)).replace(/\s+/g," ").trim()};
  }
  function since(text, now, bare){                    // "since 14:10", "20 min ago", and "at 14:10" unless bare
    var t=fold(text), m=/\b(.+?)\s+ago\b/.exec(t), d;
    if(m && (d=duration(m[1])) ){ var i=t.search(/\b(?:about |around )?(?:\d|an? |half|one|two)[^]*?ago\b/); return {at:now-d.min*MIN, rest:(text.slice(0,i<0?0:i)+" "+text.slice(m.index+m[0].length)).replace(/\s+/g," ").trim()}; }
    m=(bare ? /\b(since|from)\s+(\d{1,2})(?::(\d\d))?\s*(am|pm)?\b/ : /\b(since|at|from)\s+(\d{1,2})(?::(\d\d))?\s*(am|pm)?\b/).exec(t);
    if(m){ var c=clock(m[2],m[3],m[4],now); if(c!=null && now-c<=(m[1]==="at"?4:16)*3600000) return {at:c, rest:(text.slice(0,m.index)+" "+text.slice(m.index+m[0].length)).replace(/\s+/g," ").trim()}; }
    return null;
  }

  // "in 20 min" -> when that is. {at, rest}
  function inAWhile(text, now){
    var t=fold(text), m=/\bin\s+(?:about\s+)?((?:an?|one|two|half an?|\d{1,3}(?:[.,]\d)?)\s*(?:h|hrs?|hours?|m|mins?|minutes?)\b(?:\s+and a half)?)/.exec(t); if(!m) return null;
    var d=duration(m[1]); if(!d) return null;
    return {at:now+d.min*MIN, rest:(text.slice(0,m.index)+" "+text.slice(m.index+m[0].length)).replace(/\s+/g," ").trim()};
  }
  var PASTVERB={paid:"pay", sent:"send", bought:"buy", booked:"book", canceled:"cancel", cancelled:"cancel", ordered:"order", shipped:"ship", signed:"sign", submitted:"submit", fixed:"fix",
    mailed:"mail", emailed:"email", called:"call", answered:"answer", "replied to":"reply", picked:"pick", decided:"decide"};
  var ATIME=/\b(?:at|@)\s*\d{1,2}(?::\d\d)?\s*(?:am|pm)?\b|\b\d{1,2}(?::\d\d)?\s*(?:am|pm)\b/;

  // ---------------- what a typed line means ----------------
  var BANDS={need:"need", should:"should", next:"next", later:"later"}, BANDSAY={need:"Need", should:"Should", next:"Next", later:"Later"};
  function cap(s){ s=(s||"").trim(); return s ? s.charAt(0).toUpperCase()+s.slice(1) : s; }
  function tidy(s){ return (s||"").replace(/^[\s:,\-]+|[\s:,]+$/g,"").trim(); }
  function q(s){ return "\u201c"+s+"\u201d"; }
  function nm(i){ return i.label||i.name; }
  function hmOf(t){ var d=new Date(t); return pad(d.getHours())+":"+pad(d.getMinutes()); }
  var QWORD=/^(how|hows|how's|what|whats|what's|which|where|who|whose|why|did|do|does|(?:have|has|am|was|is|are) (?:i|my|there|it|we)|when (?:did|do|does|is|was|will|am|have)|whens|when's|show me|last time|time (?:on|for|spent)|total)\b/;

  function parse(raw, ctx){
    var text=(raw||"").replace(/\s+/g," ").trim(), t=fold(text), now=ctx.now, items=ctx.items||[], run=ctx.run||{on:false}, out=[], m;
    if(t.length!==text.length) t=text.toLowerCase();
    function add(o){ if(!out.some(function(x){ return x.say===o.say; })) out.push(o); return out; }
    function orig(from){ return tidy(text.slice(from)); }
    function none(say){ return {do:"none", say:say}; }
    // -- small makers --
    function startOf(what, bare){
      var x=what, at=null, target=null, s=since(x,now,bare), d;
      if(s){ at=s.at; x=s.rest; }
      else if(!bare && /\bat\s+\d{1,2}(?::\d\d)?\s*(?:am|pm)?\s*$/.test(fold(x))) return [none("That time is not in the last few hours. To plan it, type \u201cadd "+x+"\u201d.")];
      d=/\bfor\b/.test(fold(x)) ? duration(x) : null;
      if(d){ target=d.min; x=d.rest.replace(/\bfor\s*$/i,"").replace(/\bfor\s+(?=$)/i,"").trim(); }
      x=tidy(x.replace(/\s+(now|again)$/i,""));
      var tail=(at ? ", since "+hmOf(at) : "")+(target ? ", for "+hmin(target) : "");
      if(!x) return [run.on||!ctx.primary ? none("Start what? Type a name or a number.") : {do:"primary", at:at, target:target, say:"Start "+ctx.primary+tail}];
      var f=findItem(x, items), res=[], day0=keyOf(new Date(now)), Q0=tokens(x);
      if(f.num==null) (ctx.plan||[]).forEach(function(b){ if(res.length || b.brk || keyOf(new Date(b.s))!==day0) return; var T0=tokens(b.title.replace(/\([^)]*(\)|$)/g," "));
        if(cover(Q0,T0).c>=.95 && cover(T0,Q0).c>=.6) res.push({do:"start", block:b, title:b.title, at:at, target:target, say:"Start "+b.title+tail+" (on your schedule at "+hmOf(b.s)+")"}); });
      if(f.num!=null && !f.hits.length) return [none("There is no number "+f.num+" on the list.")];
      if(f.hits.length && (f.sure || f.top>=.7)) f.hits.slice(0, f.sure?1:3).forEach(function(i){ res.push({do:"start", item:i, title:nm(i), at:at, target:target, say:"Start "+nm(i)+tail}); });
      if(f.num==null && !(f.hits.length && f.top>=1.2)) res.push({do:"start", title:cap(x), at:at, target:target, say:"Start the clock on "+q(cap(x))+tail});
      return res;
    }
    function addOf(what, forced){
      var x=what, band=null, dot="vix", mm, due=null;
      if((mm=/\s*\b(?:to|in|on|under)\s+(?:the\s+)?(need|should|next|later)(?:\s+(?:list|band))?\s*$/i.exec(x))){ band=mm[1].toLowerCase(); x=x.slice(0,mm.index); }
      else if((mm=/^(need|should|next|later)\s*:\s*/i.exec(x))){ band=mm[1].toLowerCase(); x=x.slice(mm[0].length); }
      if((mm=/\s*(?:#|\()(personal|home|vix|work)\)?\s*$/i.exec(x))||(mm=/^(personal|home|vix|work)\s*:\s*/i.exec(x))){ dot=/personal|home/i.test(mm[1])?"personal":"vix"; x=(x.slice(0,mm.index)+x.slice(mm.index+mm[0].length)); }
      x=x.replace(/\s*\b(?:to|on|onto)\s+(?:my|the)\s+(?:list|to-?dos?|to-?do list|should do(?: list)?)\s*$/i,"");
      var w=when(x, now); if(w){ due=w.key; x=w.rest; }
      if(!band && (mm=/\s*\b(?:to|in|on|under)\s+(?:the\s+)?(need|should|next|later)\s*$/i.exec(x))){ band=mm[1].toLowerCase(); x=x.slice(0,mm.index); }
      if(due) x=x.replace(/\s+(morning|afternoon|evening)$/i, " in the $1").replace(/\s+night$/i, " at night").replace(/^to\s+/i,"");
      x=cap(tidy(x)); if(!x) return none("Add what?");
      if(!band) band = due && daysBetween(keyOf(new Date(now)),due)>7 ? "later" : "should";
      var dup=items.filter(function(i){ return same(nm(i),x)||same(i.name,x); })[0];
      if(dup && !forced) return none(q(nm(dup))+" is already on your list, number "+dup.n+".");
      return {do:"add", text:x.slice(0,300), due:due, band:band, dot:dot, say:"Add "+q(x)+" to "+BANDSAY[band]+(due ? ", due "+sayDay(due,now) : "")+(dot==="personal"?" (personal)":"")};
    }
    function per(what, make, verb){                  // one reading per item named, or per likely item
      var x=tidy(what), many=/^#?\d{1,3}(?:\s*(?:,|and|&|\+)\s*#?\d{1,3})+$/.test(x) ? x.match(/\d{1,3}/g) : null;
      if(many){
        var got=many.map(function(n){ return items.filter(function(i){ return i.n===+n; })[0]; });
        if(got.some(function(g){ return !g; })) return [none("One of those numbers is not on the list.")];
        return [make(got)];
      }
      var f=findItem(x, items);
      if(!f.hits.length) return [none(f.num!=null ? "There is no number "+f.num+" on the list." : "Nothing on your list matches "+q(x)+".")];
      var opts=f.hits.slice(0, f.sure?1:3).map(function(i){ return make([i]); });
      return f.sure && (f.num!=null || f.top>=.8) ? opts : [none(opts.length>1 ? "Which one?" : "Is this the one?")].concat(opts);
    }
    function mkDone(L){ return {do:"done", items:L, say:"Done: "+L.map(nm).join(", ")}; }
    function mkMove(b){ return function(L){ return {do:"move", items:L, band:b, say:"Move "+L.map(nm).join(", ")+" to "+BANDSAY[b]}; }; }
    function mkDue(k){ return function(L){ return {do:"due", items:L, due:k, say:k ? nm(L[0])+": due "+sayDay(k,now) : nm(L[0])+": no due date"}; }; }
    function mkDrop(L){ return {do:"drop", items:L, say:"Take "+L.map(nm).join(", ")+" off the list"}; }
    function mkLog(title, s, e){ title=cap(tidy(title.replace(/^(?:(?:on|of|for|at)\s+)?(?:(?:an?|the)\s+)?/i,"").replace(/\s+(?:on|of|for|at|from)$/i,""))); if(!title) return none("Record what?");
      return {do:"log", title:title, s:s, e:e, say:"Record "+hmin((e-s)/MIN)+" on "+q(title)+", "+hmOf(s)+" to "+hmOf(e)}; }

    if(!t) return out;
    t=t.replace(/[.!]+$/,"").trim();
    if(/^(?:done|finished|drop|remove|delete|clear|move|push|postpone|park|later)\s+(?:with\s+)?(?:everything|all|it all|all of (?:it|them)|the (?:whole )?list|list)\b/.test(t)) return add(none("Name the items, by number or by words, like \u201cdone 3 and 5\u201d."));
    if(/^(no|nope|thanks|thank you|hi|hello|hey|test|nothing|never ?mind)$/.test(t)) return add(none("Nothing to do for that."));
    if(/^help( me)?$/.test(t)) return add({do:"panel", name:"help", say:"Show what you can type"});
    var NOT=/\b(not|never|didn'?t|haven'?t|hasn'?t|isn'?t|aren'?t|wasn'?t|couldn'?t|won'?t|can'?t)\b/.test(t) && !/^(?:not now|not this|don'?t (?:record|log|count))/.test(t);
    if((m=/^cancel\s+#?(\d{1,3})$/.exec(t))) return add(none("Type \u201cdrop "+m[1]+"\u201d to take it off the list."));
    // -- one-word orders --
    if(/^(undo|oops|undo (that|it|last)|take (that|it) back|revert)$/.test(t)) return add({do:"undo", say:"Undo the last thing"});
    if(/^(discard( (this|it))?|cancel( (this|it))?|scrap (this|it)|don'?t (record|log|count) (this|it))$/.test(t)) return add(run.on ? {do:"discard", say:"Stop "+run.title+" and record nothing"} : none("Nothing is running."));
    if(/^(skip|skip (this|it)|not now|not this( one)?|something else|another( one)?|pass)$/.test(t)) return add({do:"skip", say:"Offer something else for the next two hours"});
    if(/^(next|next one|start (the )?next( one)?)$/.test(t)) return add(ctx.next ? {do:"next", say:"Start "+ctx.next} : none("Nothing is lined up after this."));
    if(/^(resume|continue|back|unpause|carry on|keep going)$/.test(t)) return add(run.on ? none("The clock is already on "+run.title+".") : ctx.last ? {do:"start", item:ctx.last.item||null, title:ctx.last.title, say:"Start "+ctx.last.title+" again"} : none("Nothing to go back to yet today."));
    if(/^(start|go|begin|ok|yes|let'?s go)$/.test(t)) return add(run.on ? none("The clock is already on "+run.title+".") : ctx.primary ? {do:"primary", say:"Start "+ctx.primary} : none("Nothing is lined up."));
    if(/^(?:stop|pause|done)\s+in\s+/.test(t) && inAWhile(text,now)) return add(none("It stops when you stop. Type \u201cstop\u201d then, or \u201cstopped 10 min ago\u201d afterwards."));
    if((m=/^(stop (?:the )?(?:clock|timer)|stop|stopped|paused?|break|take a break|taking a break|lunch break|i'?m (?:off|stopping)|done for (?:now|today|the day)|that'?s it for (?:now|today))(\s+(?:at|since|from)?\s*.+)?$/.exec(t)) && (!m[2] || since(m[2],now) || duration(m[2]))){
      var ago=m[2] ? since(m[2],now) : null;
      if(ago && run.on && run.s && ago.at<=run.s) return add(none(run.title+" was not started yet at "+hmOf(ago.at)+"."));
      if(!m[2] || ago) return add(run.on ? {do:"stop", at:ago?ago.at:null, say:"Stop "+run.title+(ago?" at "+hmOf(ago.at):"")+" and keep the time"} : none("Nothing is running."));
    }
    if((m=/^(?:open |show |go to |see )?(?:the |my )?(list|should do|todos?|to-dos?|plan|schedule|record|log|week|habits?|daily|dailies|settings|preferences|help|commands|sound|sounds|mixer|music|close|hide)$/.exec(t))){
      var P={list:"list","should do":"list",todo:"list",todos:"list","to-do":"list","to-dos":"list",plan:"plan",schedule:"plan",record:"record",log:"record",week:"record",habit:"habits",habits:"habits",daily:"habits",dailies:"habits",
        settings:"settings",preferences:"settings",help:"help",commands:"help",sound:"sound",sounds:"sound",mixer:"sound",music:"sound",close:"close",hide:"close"}[m[1]];
      return add({do:"panel", name:P, say:{list:"Open your list",plan:"Open today's plan",record:"Open the record",habits:"Open the daily habits",settings:"Open settings",help:"Show what you can type",sound:"Open the sound mixer",close:"Back to the task"}[P]});
    }
    if((m=/^(?:theme\s+|go\s+|use\s+)?(dark|light|auto)(?:\s+(?:mode|theme))?$/.exec(t))) return add({do:"set", key:"theme", val:m[1], say:"Switch to the "+m[1]+" theme"});
    if(/^(mute|sound off|quiet|silence|no sound)$/.test(t)) return add({do:"set", key:"soundtrack", val:false, say:"Turn the focus sound off"});
    if(/^(unmute|sound on)$/.test(t)) return add({do:"set", key:"soundtrack", val:true, say:"Turn the focus sound on"});

    // -- questions --
    if(/^what now$/.test(t) || /\?$/.test(t) || /^(?:is|are|was|were)\s+.+\s+(?:done|finished|complete|completed|ticked off|off the list)$/.test(t) || (QWORD.test(t) && !/^do\s+(?!i\b)/.test(t) && !/^did\s+(?!i\b)/.test(t))) return add({do:"ask", q:text, say:"Look that up in your record"});

    // -- find, open --
    if((m=/^(?:find|search(?: for)?|look for|look up)\s+(.+)$/.exec(t))) return add({do:"find", q:orig(text.length-m[1].length), say:"Find "+q(orig(text.length-m[1].length))});
    if((m=/^(?:open|go to|show)\s+(.+)$/.exec(t))){ var ss=rank(m[1].replace(/\s+session$/,""), Object.keys(ctx.sessions||{}), function(id){ return [ctx.sessions[id]]; });
      if(ss.length && ss[0].s>=.95 && !/^#?\d+$/.test(m[1])) return add({do:"open", item:{link:ss[0].x, label:ctx.sessions[ss[0].x]}, say:"Open the Claude session "+ctx.sessions[ss[0].x]}); }
    if((m=/^(?:open|go to|show)\s+(.+)$/.exec(t))) return per(m[1].replace(/\s+session$/,""), function(L){ return L[0].link ? {do:"open", item:L[0], say:"Open the Claude session for "+nm(L[0])} : none(nm(L[0])+" has no Claude session yet."); });

    // -- done --
    if(NOT && /\b(done|finish|finished|complete|completed|did|didn'?t|have|haven'?t)\b/.test(t)){ add(none("Nothing on the list changes. To keep it as a note, choose Add.")); add(addOf(text)); return out; }
    if(/^(done|finished|complete|completed|finish|all done|i'?m done|that'?s done|did it)$/.test(t)) return add(run.on ? {do:"doneNow", say:"Done: "+run.title} : none("Nothing is running. Try \u201cdone 3\u201d."));
    if((m=/^(?:i(?:'?ve| have)?\s+)?(?:already\s+)?(?:just\s+)?(?:done|finished|completed|(?:finish|complete)(?=\s+#?\d{1,3}$)|check(?:ed)? off|tick(?:ed)?(?: off)?|cross(?:ed)? off|mark(?:ed)?)\s+(?:with\s+)?(.+?)(?:\s+(?:as\s+)?done|\s+off)?$/.exec(t))) return per(m[1], mkDone);
    if((m=/^(.+?)\s+(?:is\s+|are\s+)?(?:done|finished|complete)$/.exec(t)) && findItem(m[1],items).hits.length) return per(m[1], mkDone);
    if((m=/^(?:i\s+)?did\s+(.+)$/.exec(t)) && !duration(m[1]) && !range(m[1],now)){ var fd=findItem(m[1],items); if(fd.hits.length) return per(m[1], mkDone); }

    if((m=/^(?:i\s+)?(?:just\s+|already\s+)*(paid|sent|bought|booked|cancell?ed|ordered|shipped|signed|submitted|fixed|mailed|emailed|called|answered|replied to|picked|decided)\s+(?:up\s+|off\s+)?(.+)$/.exec(t)) || (m=/^(.+?)\s+(?:is\s+|are\s+|got\s+)?(paid|sent|bought|booked|cancell?ed|ordered|shipped|signed|submitted|fixed|mailed|answered)$/.exec(t))){
      var vb=PASTVERB[m[1]]||PASTVERB[m[2]], ob=PASTVERB[m[1]] ? m[2] : m[1], fv=findItem(vb+" "+ob, items);
      if(fv.sure && fv.top>=.78 && hit(stem(vb), tokens(nm(fv.hits[0])+" "+fv.hits[0].name))===1){ add(mkDone([fv.hits[0]])); add(addOf(text)); return out; }
    }

    // -- take off, move, due --
    if(!/^drop\s+(?:off|by|in|into|over|everything)\b/.test(t) && (m=/^(?:drop|remove|delete|kill|take off)\s+(.+?)(?:\s+from (?:the|my) list)?$/.exec(t))) return per(m[1], mkDrop);
    if((m=/^(?:move|push|put|bump|send)?\s*(.+?)\s+(?:to|into|in)\s+(?:the\s+)?(need|should|next|later)$/.exec(t)) && !/^(add|new|todo|to-do|remind|remember|\+)/.test(t)){ var fm=findItem(m[1],items); if(fm.hits.length || fm.num!=null || /^#?\d[\d\s,&#]*$/.test(m[1])) return per(m[1], mkMove(m[2])); }
    if((m=/^(need|should|next|later)\s+(#?\d.*)$/.exec(t)) && !/^\d+\s*(?:am|pm|min|h)/.test(m[2])) return per(m[2], mkMove(m[1]));
    if((m=/^(#?\d{1,3}(?:\s*(?:,|and|&)\s*#?\d{1,3})*)\s+(need|should|next|later)$/.exec(t))) return per(m[1], mkMove(m[2]));
    if((m=/^(?:postpone|park|snooze|defer|later)\s+(.+)$/.exec(t))){ var wp=when(m[1],now); if(!wp && findItem(m[1],items).hits.length) return per(m[1], mkMove("later")); if(wp){ var wr=wp.rest.replace(/\s+(?:to|until|till)$/i,""); if(findItem(wr,items).hits.length) return per(wr, mkDue(wp.key)); } }
    if((m=/^(?:clear (?:the )?(?:due )?date (?:on|of|for)\s+(.+)|(.+?)\s+(?:has\s+)?no (?:due )?date|due\s+(.+?)\s+none)$/.exec(t))) return per(m[1]||m[2]||m[3], mkDue(""));
    var w0=when(text,now);
    if(w0){
      var r0=fold(w0.rest).replace(/^(?:due|move|push|set)\s+/,"").replace(/\s+(?:is\s+)?(?:due|to)$/,"").trim(), f0=r0?findItem(r0,items):{hits:[]};
      if(f0.num!=null || (/\bdue\b|^(?:move|push|set|postpone)\b/.test(t) && f0.hits.length && !/^(?:add|new|todo|remind|\+)/.test(t))) return per(r0, mkDue(w0.key));
      if(f0.sure && f0.top>=.9 && !/^(?:add|new|todo|to-do|remind|remember|\+)/.test(t)) add(mkDue(w0.key)([f0.hits[0]]));
    }

    // -- time already spent --
    var past=/^(?:log|logged|track|tracked|record|recorded|spent|i spent|was|i was|had|i had|worked|i worked)\s+(?:(?:at|on|in)\s+)?(.+)$/.exec(t), did=/^(?:add|did|i did)\s+(.+)$/.exec(t), order=/^(?:start|started|begin|on|working|work|switch|todo|to-do|remind|remember|new|task)\b/.test(t);
    var later=inAWhile(text,now);
    if(later){                                        // still to come: something to do then, never time already spent
      var L1=tidy(later.rest.replace(/^(?:start|begin|remind me to|add|todo|to-do)\s+/i,"")); if(L1){ var A1=addOf(L1+" at "+hmOf(later.at)); if(A1.do==="add"){ A1.due=keyOf(new Date(later.at)); A1.say="Add "+q(A1.text)+" to "+BANDSAY[A1.band]+", due "+sayDay(A1.due,now); } add(A1); startOf(L1,true).forEach(add); return out; }
    }
    if(!order && !/\bago\b/.test(t)){
      var body=(past||did) ? orig(text.length-(past||did)[1].length) : text, base=now, midnight=new Date(now); midnight.setHours(0,0,0,0);
      var y=/\byesterday\b/i.test(body); if(y){ body=body.replace(/\byesterday\b/i,"").replace(/\s+/g," ").trim(); base=midnight.getTime()-1; }
      var rg=range(body, base, !!past || y || (/\S\s+\d{1,2}\s*-\s*\d{1,2}$/.test(t) && !/\b(?:pages?|chapters?|items?|numbers?|steps?|sizes?|no\.?|weeks?|days?|lines?|rows?|kg|km)\s+\d{1,2}\s*-/.test(t)));
      if(rg && (past || y || rg.e>midnight.getTime()) && tidy(rg.rest)) { add(mkLog(rg.rest, rg.s, rg.e)); if(past || y) return out; }
      else if(y) return add(none("Yesterday from when to when? Like \u201c"+(tidy((duration(body)||{rest:body}).rest)||"gym").toLowerCase()+" yesterday 14-16\u201d."));
      else if(!w0){
        var du=duration(body), forIt=/\bfor\s+(?:about\s+)?(?:\d|an?\b|half|one\b|two\b)/.test(fold(body));
        var lead=did && /^add\b/.test(t) ? /^(?:an?\s+)?(?:\d|half|hour|an? hour)/.test(fold(body)) : true;
        if(du && lead && tidy(du.rest.replace(/^(?:of|on|for)\s+/i,""))){
          var L0=mkLog(du.rest, now-du.min*MIN, now), S0=startOf(tidy(du.rest.replace(/\s*\bfor$/i,""))+" for "+du.min+" min");
          if(past || did) return add(L0);
          if(forIt){ S0.forEach(add); add(L0); } else { add(L0); S0.forEach(add); }
          return out;
        }
      }
    }

    // -- add --
    if((m=/^(?:\+\s*|note:\s*|(?:add|todo|to-do|task|new task|new|remember to|remember|remind me to|remind me|don'?t forget to|don'?t forget|i need to|need to|i have to|i should|i must|must|put)\b:?\s*)(.+)$/.exec(t))) return add(addOf(orig(text.length-m[1].length)));

    // -- start --
    if((m=/^(?:start(?:ed|ing)?|begin|beginning|i'?m (?:on|doing|working on)|on|working on|work on|switch(?:ing)? to|back to|back on|resume|continue|doing|now)\s+(.+)$/.exec(t))) { startOf(orig(text.length-m[1].length)).forEach(add); return out; }
    if(/^#?\d{1,3}$/.test(t)) { startOf(t).forEach(add); return out; }

    // -- no order word: a date means it is for later, otherwise it is now --
    if(w0 && w0.rest){ add(addOf(text)); startOf(w0.rest,true).forEach(add); return out; }
    if(ATIME.test(t) && !since(text,now,true)){ var A2=addOf(text); if(A2.do==="add" && !A2.due){ A2.due=keyOf(new Date(now)); A2.say="Add "+q(A2.text)+" to "+BANDSAY[A2.band]+", due today"; } add(A2); startOf(text,true).forEach(add); return out; }
    var fp=findItem(text, items), bare=startOf(text,true);
    // one loose word ("email") means itself before it means a longer item that happens to contain it
    if(tokens(text).length===1 && fp.hits.length && fp.top<1.2 && fp.num==null) bare.unshift({do:"start", title:cap(text), at:null, target:null, say:"Start the clock on "+q(cap(text))});
    bare.forEach(add);
    if(!(fp.hits.length && fp.sure)) add(addOf(text));
    else add(mkDone([fp.hits[0]]));
    if(fp.hits.length && !fp.sure) return out.slice(0,4);
    return out;
  }

  // ---------------- what to do now ----------------
  function parts(title){ return title.replace(/\([^)]*(\)|$)/g," ").split(/[,;:]|\band\b/).map(function(x){ return x.trim(); }).filter(Boolean); }
  // the list item a schedule block is about, if one clearly is
  function itemFor(title, items){
    var best=null;
    items.forEach(function(i){
      var T=tokens((i.label||"")+" "+(i.name||""));
      [title].concat(parts(title)).forEach(function(p){ var Q=tokens(p), c=cover(Q,T); if(c.n>=2 && c.c>=.6 && (!best || c.c*c.n>best.v)) best={i:i, v:c.c*c.n}; });
      var L=tokens(i.label||i.name), c2=cover(L, tokens(title)); if(L.length>=2 && c2.n>=2 && c2.c>=.75 && (!best || c2.c*c2.n>best.v)) best={i:i, v:c2.c*c2.n};
    });
    return best ? best.i : null;
  }
  // a session named in the title: "Response Desk: the top 5 cards"
  function sessionFor(title, sessions){
    var f=" "+words(title).join(" ")+" ", best=null;
    Object.keys(sessions||{}).forEach(function(id){ var n=words(sessions[id]).join(" "); if(n.length>=8 && f.indexOf(" "+n+" ")>=0 && (!best || n.length>best.n)) best={id:id, n:n.length}; });
    return best ? best.id : null;
  }
  var OPENBLOCK=/^(open|free|overflow|buffer|catch[- ]?up)\b/i;
  var WAITING=/\b(reply|respond|answer|unblock|get back to|waiting|follow up|send)\b/i;
  var ERRAND=/\b(ups|usps|fedex|drop[- ]?off|post office|pick up|store run|hardware store)\b/i;
  function blockAt(plan, now){                         // the most specific block: lunch inside a race day is lunch
    var best=null; plan.forEach(function(b){ if(now>=b.s && now<b.e && (!best || (b.e-b.s)<(best.e-best.s))) best=b; }); return best;
  }
  function pick(ctx){
    var now=ctx.now, plan=ctx.plan||[], items=ctx.items||[], skip=ctx.skip||{}, over=ctx.finished||{}, today=keyOf(new Date(now)), out=[];
    var skipped=function(k){ return skip[k] && skip[k]>now; };
    var cur=blockAt(plan.filter(function(b){ return !over[b.id]; }), now), nextB=null;
    plan.forEach(function(b){ if(b.s>now && (!nextB || b.s<nextB.s)) nextB=b; });
    // the last minutes of a block are no time to start it: what comes next is
    var soon = cur && cur.e-now<=5*MIN && nextB && nextB.s-now<=10*MIN && !over[nextB.id] && !skipped("p"+nextB.id) && !OPENBLOCK.test(nextB.title) ? nextB : null;
    if(soon) cur=soon;
    var span=soon ? "starts at "+hmOf(soon.s) : null;
    if(cur && cur.brk) out.push({kind:"break", key:"p"+cur.id, title:cur.title, block:cur, score:2000, why:span||"until "+hmOf(cur.e)});
    else if(cur && !OPENBLOCK.test(cur.title) && !skipped("p"+cur.id)){
      var it=itemFor(cur.title, items);
      out.push({kind:"plan", key:"p"+cur.id, title:cur.title, block:cur, item:null, about:it, link:sessionFor(cur.title,ctx.sessions)||(it&&it.link)||null, score:1500, why:span||"on your schedule until "+hmOf(cur.e)});
    }
    var free = cur && !cur.brk && OPENBLOCK.test(cur.title) ? cur.e : (nextB ? nextB.s : null);
    var hour=new Date(now).getHours()+new Date(now).getMinutes()/60, seen={need:0,should:0,next:0,later:0};
    items.forEach(function(i){
      var s={need:450,should:300,next:150}[i.band]; if(s==null) return;
      s-=8*(seen[i.band]++);
      var why=[], est=estimate(nm(i), ctx), left=free ? (free-now)/MIN : null;
      if(i.first){ s+=1000; why.push("goes before everything else"); }
      if(i.due){ var n=daysBetween(today,i.due);
        if(n===0){ s+=70; why.push("due today"); } else if(n<0){ s+=50; why.push("its date has come"); }
        else if(n===1){ s+=40; why.push("due tomorrow"); } else if(n<=6){ s+=n<=3?20:8; why.push("due "+cap(WD[dayOf(i.due).getDay()])); } }
      if(WAITING.test(i.name) || WAITING.test(i.label||"")){ s+=15; if(!why.length) why.push("someone is waiting"); }
      if(est && left!=null){ if(est.min>left+5) { s-=120; } else if(left<=90){ s+=20; why.push("fits before "+hmOf(free)); } }
      if(i.hold){ s-=2000; why=["on hold in your notes"]; }
      if(ERRAND.test(i.name) && (hour<8 || hour>=19)){ s-=400; why=["shops are closed now"]; }
      if(skipped("t"+i.id)) s-=5000;
      if(!why.length) why.push(i.n===1 ? "top of your list" : "next on your list");
      out.push({kind:"list", key:"t"+i.id, title:nm(i), item:i, link:i.link||null, score:s, why:why.slice(0,2).join(" \u00b7 "), est:est});
    });
    return out.sort(function(a,b){ return b.score-a.score; });
  }

  // ---------------- the record ----------------
  function offAt(ms, tz){ if(!tz || !tz.length) return -new Date(ms).getTimezoneOffset(); var o=tz[0][1]; for(var i=0;i<tz.length && tz[i][0]<=ms;i++) o=tz[i][1]; return o; }
  function localOf(ms, tz){ return new Date(ms+offAt(ms,tz)*MIN); }              // read with getUTC*
  function dayKeyAt(ms, tz){ return localOf(ms,tz).toISOString().slice(0,10); }
  function hmAt(ms, tz){ return localOf(ms,tz).toISOString().slice(11,16); }
  // a clock nobody stopped says nothing about how long the thing took
  function believable(h){ return h.m>=1 && (h.m<=240 || h.added); }
  function median(a){ a=a.slice().sort(function(x,y){ return x-y; }); var n=a.length; return n%2 ? a[(n-1)/2] : (a[n/2-1]+a[n/2])/2; }
  function isClaude(h){ return h.auto==="work" || /^claude\b/i.test(h.t); }
  function about(subject, hist){
    var Q=tokens(subject); if(!Q.length) return [];
    if(Q.length===1 && Q[0]==="claud") return hist.filter(isClaude);
    return hist.filter(function(h){ return cover(Q, tokens(h.t)).c>=.8; });
  }
  function byDay(L, tz){ var d={}; L.forEach(function(h){ var k=dayKeyAt(h.s,tz); d[k]=(d[k]||0)+h.m; }); return d; }
  function estimate(title, ctx){
    var H=ctx.hist||[]; if(!H.length || !title) return null;
    var Q=tokens(title); if(Q.length<1) return null;
    var L=H.filter(function(h){ if(!believable(h)) return false; if(same(h.t,title)) return true; var T=tokens(h.t), a=cover(Q,T).c, b=cover(T,Q).c; return Q.length>=2 && T.length>=2 && Math.max(a,b)>=.9 && Math.min(a,b)>=.6; });
    var d=byDay(L,ctx.tz), k=Object.keys(d); if(k.length<3) return null;
    return {min:Math.round(median(k.map(function(x){ return d[x]; }))), n:k.length};
  }

  // a stretch of days named in a question. {from, to, say, rest, part}
  function period(text, now){
    var t=" "+fold(text).replace(/\?+\s*$/,"")+" ", today=keyOf(new Date(now)), dow=(new Date(now).getDay()+6)%7, Y=new Date(now).getFullYear(), M=new Date(now).getMonth(), m;
    function cut(m){ return (t.slice(0,m.index)+" "+t.slice(m.index+m[0].length)).replace(/\s+/g," ").trim(); }
    function P(m,a,b,say,part){ return {from:a, to:b, say:say, rest:cut(m), part:part||null}; }
    function back(mo,d,y){ var k=ymd(y!=null?year4(y):Y,mo,d); if(k && y==null && k>today) k=ymd(Y-1,mo,d); return k; }
    function one(s){                                  // a single past day
      var x=" "+s+" ", z;
      if((z=/\b(\d{4})-(\d\d)-(\d\d)\b/.exec(x))) return ymd(+z[1],+z[2]-1,+z[3]);
      if((z=new RegExp("\\b"+MRE+"\\s*(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s*(\\d{4}))?").exec(x))) return back(MON.indexOf(z[1].slice(0,3)),+z[2],z[3]);
      if((z=new RegExp("\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?"+MRE).exec(x))) return back(MON.indexOf(z[2].slice(0,3)),+z[1]);
      if((z=/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(x))) return back(+z[1]-1,+z[2],z[3]);
      if(/\bday before yesterday\b/.test(x)) return addDays(today,-2);
      if(/\byesterday\b/.test(x)) return addDays(today,-1);
      if(/\btoday\b/.test(x)) return today;
      if((z=new RegExp("\\b"+WRE+"\\b").exec(x)) || (z=new RegExp("\\b(?:on|last|since|from)\\s+"+WAB+"\\b").exec(x))) return addDays(today, -(((dow+1)%7 - wdOf(z[1]) + 7)%7 || 7));
      return null;
    }
    if((m=/\b(?:from|between)\s+(.+?)\s+(?:to|and|until|through)\s+(.+?)\s*$/.exec(t))){ var a=one(m[1]), b=one(m[2]) || (/^\d{1,2}$/.test(m[2].trim()) && a ? a.slice(0,8)+pad(+m[2]) : null); if(a && b && a<=b) return P(m,a,b,"from "+sayDay(a,now)+" to "+sayDay(b,now)); }
    if((m=/\bsince\s+(.+?)\s*$/.exec(t))){ var s=one(m[1])|| (/last week/.test(m[1])?addDays(today,-dow-7):null); if(s) return P(m,s,today,"since "+sayDay(s,now)); }
    if((m=/\b(?:so far )?this (morning|afternoon|evening)\b/.exec(t))) return P(m,today,today,"this "+m[1],m[1]);
    if((m=/\b(?:so far )?today\b/.exec(t))) return P(m,today,today,"today");
    if((m=/\b(?:the )?day before yesterday\b/.exec(t))) return P(m,addDays(today,-2),addDays(today,-2),"on "+sayDay(addDays(today,-2),now));
    if((m=/\blast night\b/.exec(t))) return P(m,addDays(today,-1),addDays(today,-1),"last night","evening");
    if((m=/\b(?:yesterday) (morning|afternoon|evening)\b/.exec(t))) return P(m,addDays(today,-1),addDays(today,-1),"yesterday "+m[1],m[1]);
    if((m=/\b(an?|one|two|three|four|five|six|\d{1,3}) (day|week|month)s? ago\b/.exec(t))){
      var g={a:1,an:1,one:1,two:2,three:3,four:4,five:5,six:6}[m[1]]||+m[1];
      if(m[2]==="day"){ var gk=addDays(today,-g); return P(m,gk,gk,"on "+sayDay(gk,now)); }
      if(m[2]==="week"){ var gw=addDays(today,-dow-7*g); return P(m,gw,addDays(gw,6),"in the week of "+sayDay(gw,now)); }
      var gm=new Date(Y,M-g,1,12); return P(m,keyOf(gm),keyOf(new Date(gm.getFullYear(),gm.getMonth()+1,0,12)),"in "+MONN[gm.getMonth()]); }
    if((m=/\b(?:over |on |during )?(?:the |this |last |past )?weekend\b/.exec(t))){ var sat = dow>=5 && !/last/.test(m[0]) ? addDays(today,-(dow-5)) : addDays(today,-dow-2); return P(m,sat,addDays(sat,1),"on the weekend of "+sayDay(sat,now)); }
    if((m=/\byesterday\b/.exec(t))) return P(m,addDays(today,-1),addDays(today,-1),"yesterday");
    if((m=/\btomorrow\b/.exec(t))) return P(m,addDays(today,1),addDays(today,1),"tomorrow");
    if((m=/\b(?:so far )?this week\b/.exec(t))) return P(m,addDays(today,-dow),addDays(today,6-dow),"this week");
    if((m=/\blast week\b/.exec(t))) return P(m,addDays(today,-dow-7),addDays(today,-dow-1),"last week");
    if((m=/\b(?:in |over |during )?(?:the )?(?:last|past)\s+(\d{1,3}|two|three|few)\s+(day|week|month)s\b/.exec(t))){ var n={two:2,three:3,few:3}[m[1]]||+m[1], D=m[2]==="day"?n:m[2]==="week"?7*n:30*n; return P(m,addDays(today,-D+1),today,"in the last "+n+" "+m[2]+"s"); }
    if((m=/\b(?:so far )?this month\b/.exec(t))) return P(m,ymd(Y,M,1),keyOf(new Date(Y,M+1,0,12)),"this month");
    if((m=/\blast month\b/.exec(t))) return P(m,keyOf(new Date(Y,M-1,1,12)),keyOf(new Date(Y,M,0,12)),"last month");
    if((m=/\b(?:so far )?this year\b/.exec(t))) return P(m,ymd(Y,0,1),today,"this year");
    if((m=/\b(?:in total|ever|all time|overall|so far)\b/.exec(t))) return P(m,"0000-01-01","9999-12-31","in all");
    var dm=new RegExp("\\b(?:on\\s+)?(?:last\\s+)?(?:\\d{4}-\\d\\d-\\d\\d|"+MRE+"\\s*\\d{1,2}(?:st|nd|rd|th)?\\b(?:,?\\s*\\d{4})?|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?"+MRE+"\\b|\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?|"+WRE+"|(?:on|last)\\s+"+WAB+"\\b)").exec(t);
    if(dm){ var k=one(dm[0]); if(k) return P(dm,k,k,(k===today||k===addDays(today,-1)?"":"on ")+sayDay(k,now)); }
    if((m=/\b(?:on\s+)?the (\d{1,2})(?:st|nd|rd|th)\b/.exec(t))){ var nk=ymd(Y,M,+m[1]); if(!nk || nk>today){ var pm=new Date(Y,M-1,1,12); nk=ymd(pm.getFullYear(),pm.getMonth(),+m[1]); } if(nk) return P(m,nk,nk,"on "+sayDay(nk,now)); }
    if((m=new RegExp("\\b(?:in|during)\\s+"+MRE+"(?:\\s+(\\d{4}))?(?=\\s)").exec(t))){ var mi=MON.indexOf(m[1].slice(0,3)), y=m[2]?+m[2]:(mi>M?Y-1:Y); return P(m,ymd(y,mi,1),keyOf(new Date(y,mi+1,0,12)),"in "+MONN[mi]+(y!==Y?" "+y:"")); }
    return null;
  }
  function inPeriod(H, p, tz){
    return H.filter(function(h){ var k=dayKeyAt(h.s,tz); if(k<p.from || k>p.to) return false;
      if(!p.part) return true; var hr=localOf(h.s,tz).getUTCHours(); return p.part==="morning" ? hr<12 : p.part==="afternoon" ? hr>=12&&hr<18 : hr>=18; });
  }
  function plural(n, w){ return n+" "+w+(n===1?"":"s"); }
  function subjectOf(s){                              // what is left of a question once its question words are gone
    return tidy(fold(s).replace(/[?.!]/g," ").replace(/\b(how|long|much|many|time|times|hours?|minutes?|often|did|do|does|is|was|will|have|has|had|i|we|my|the|a|an|usually|normally|typically|on average|average|take|takes|took|last|lasts|spend|spent|spending|work|worked|working|on|for|in|to|it|me|what|when|whats|where|which|show|total|been|go|went|goes|into|with|at|of|and|ever|so|far|start|recorded|record|tracked|get|got)\b/g," ").replace(/\s+/g," "));
  }

  function ask(text, ctx){
    var now=ctx.now, tz=ctx.tz, H=(ctx.hist||[]), t=fold(text).replace(/\?+\s*$/,"").trim(), p=period(t,now), today=keyOf(new Date(now));
    var good=H.filter(believable);
    // a day or stretch it could not read: better no answer than today's figures under a question about another day
    if(!p && /\b(ago|night|weekend|\d{1,2}(?:st|nd|rd|th)|before|after|between|last (?!time\b)\w+|previous|earlier|other day)\b/.test(t) && !/\b(?:did i last|last time|my last|the last)\b/.test(t)) return null;
    function A(head, rows, foot){ return {head:head, rows:rows||[], foot:foot||""}; }
    function span(L){ if(!L.length) return ""; var a=dayKeyAt(L[0].s,tz), b=dayKeyAt(L[L.length-1].s,tz), n=Object.keys(byDay(L,tz)).length;
      return "From "+plural(L.length,"entr").replace(/entr$/,"entry").replace(/entrs$/,"entries")+(n>1 ? " on "+n+" days, "+sayDay(a,now)+" to "+sayDay(b,now) : " on "+sayDay(a,now)).replace("on today","today").replace("on yesterday","yesterday")+"."; }
    function left(subject){ var n=(subject ? about(subject,H) : p ? inPeriod(H,p,tz) : H).filter(function(h){ return !believable(h) && h.m>240; }).length;
      return n ? " Left out: "+plural(n,"entry").replace("entrys","entries")+" whose clock was never stopped." : ""; }
    function sum(L){ return L.reduce(function(a,h){ return a+h.m; },0); }
    function top(L, n){ var by={}; L.forEach(function(h){ by[h.t]=(by[h.t]||0)+h.m; }); var k=Object.keys(by).sort(function(a,b){ return by[b]-by[a]; });
      var rows=k.slice(0,n).map(function(x){ return {k:x, v:hmin(by[x])}; }); if(k.length>n) rows.push({k:"and "+(k.length-n)+" more", v:hmin(k.slice(n).reduce(function(a,x){ return a+by[x]; },0))}); return rows; }
    function nothing(subject){
      var by={}; H.forEach(function(h){ by[h.t]=1; });
      var Q=tokens(subject), close=Object.keys(by).map(function(x){ return {x:x, s:cover(Q,tokens(x)).c}; }).filter(function(r){ return r.s>=.3; }).sort(function(a,b){ return b.s-a.s; }).slice(0,3);
      return A("Nothing recorded as "+q(subject)+(p?" "+p.say:""), close.map(function(r){ return {k:r.x, v:"", ask:"how long on "+r.x}; }), close.length ? "These come closest." : "It may have been recorded under another name.");
    }

    // the list and the plan
    if(/^what (?:should|do|can|must) i (?:do|work on|start)(?: now| next| first| today)?$|^what now$/.test(t)){
      var pk=pick(ctx).filter(function(x){ return x.score>-1500; }).slice(0,3);
      return A(pk.length ? pk[0].title : "Nothing is lined up", pk.map(function(x,i){ return {k:i ? x.title : "Why", v:x.why, item:i&&x.item?x.item:null}; }), "From your schedule and your Should Do list.");
    }
    if(/\b(overdue|past due)\b|^what'?s late\b/.test(t)){
      var LD=(ctx.items||[]).filter(function(i){ return i.due && i.due<today; });
      return A(LD.length ? plural(LD.length,"thing")+" whose date has come" : "Nothing whose date has passed", LD.map(function(i){ return {k:i.n+" "+nm(i), v:sayDay(i.due,now), item:i}; }), "From your Should Do list; anything parked in Later is not shown here.");
    }
    if(/\b(due|deadline)\b/.test(t)){
      var to=p?p.to:addDays(today,7), L=(ctx.items||[]).filter(function(i){ return i.due && i.due<=to; }).sort(function(a,b){ return a.due<b.due?-1:1; });
      return A(L.length ? plural(L.length,"thing")+" due "+(p?p.say:"in the next 7 days") : "Nothing due "+(p?p.say:"in the next 7 days"), L.map(function(i){ return {k:i.n+" "+nm(i), v:sayDay(i.due,now)}; }), "From your Should Do list; anything parked in Later is not shown here.");
    }
    if(/^(what'?s|what is|whats|what do i have|what am i)\b.*\b(next|now|plan|schedule|today|tomorrow|tonight|on)\b/.test(t) && !/\bdid\b/.test(t)){
      var day=p?p.from:today, B=(ctx.plan||[]).filter(function(b){ return keyOf(new Date(b.s))===day; });
      if(/\bnext\b/.test(t) && !p) B=B.filter(function(b){ return b.s>now; }).slice(0,3);
      return A(B.length ? (/\bnext\b/.test(t)&&!p ? "Next on your schedule" : "Your schedule "+(p?p.say:"today")) : "No schedule "+(/\bnext\b/.test(t)&&!p?"left today":(p?p.say:"today")+" yet"), B.map(function(b){ return {k:hmOf(b.s)+" "+b.title, v:"until "+hmOf(b.e)}; }), B.length ? "Written by your evening close." : "Your evening close writes it.");
    }
    var isd=/^(?:is|are|was|were)\s+(?:the\s+)?(.+?)\s+(?:done|finished|complete|completed|ticked off|off the list)$/.exec(t);
    if(isd){
      var open1=findItem(isd[1], ctx.items||[]);
      if(open1.hits.length && open1.top>=.7) return A("Not yet: it is number "+(open1.hits[0].n||"?")+" on your list", [{k:nm(open1.hits[0]), v:BANDSAY[open1.hits[0].band]||"", item:open1.hits[0]}], "From your Should Do list.");
      t="did i finish "+isd[1];
    }
    // finished things
    if(/\b(finish|finished|complete|completed|check(?:ed)? off|tick(?:ed)?(?: off)?|get done|got done)\b/.test(t)){
      var pd=p||{from:today,to:today,say:"today"}, D=(ctx.done||[]).filter(function(d){ var k=dayKeyAt(d.at,tz); return k>=pd.from && k<=pd.to; }).sort(function(a,b){ return b.at-a.at; });
      var sj=subjectOf((p?p.rest:t).replace(/\b(finish|finished|complete|completed|check(?:ed)? off|tick(?:ed)?(?: off)?|get done|got done|things?|tasks?|items?|done)\b/g," "));
      if(sj && tokens(sj).length) { D=(ctx.done||[]).filter(function(d){ return cover(tokens(sj),tokens(d.name+" "+(d.label||""))).c>=.75; }).sort(function(a,b){ return b.at-a.at; });
        return A(D.length ? cap(q(D[0].label||D[0].name))+" was ticked off "+sayDay(dayKeyAt(D[0].at,tz),now) : "Nothing ticked off matches "+q(sj), D.slice(1,5).map(function(d){ return {k:d.label||d.name, v:sayDay(dayKeyAt(d.at,tz),now)}; }), "From the items you marked done."); }
      return A(D.length ? plural(D.length,"thing")+" done "+pd.say : "Nothing ticked off "+pd.say, D.slice(0,12).map(function(d){ return {k:d.label||d.name, v:pd.from===pd.to ? hmAt(d.at,tz) : sayDay(dayKeyAt(d.at,tz),now)}; }).concat(D.length>12?[{k:"and "+(D.length-12)+" more",v:""}]:[]), "From the items you marked done.");
    }
    var rest=p?p.rest:t, subject=subjectOf(rest);
    // last time
    if(/\b(last time|when did i (?:last )?|when was (?:the |my )?last|when was i)\b/.test(t) && subject){
      var S=about(subject,H); if(!S.length) return nothing(subject);
      var z=S[S.length-1], k=dayKeyAt(z.s,tz), sameDay=S.filter(function(h){ return dayKeyAt(h.s,tz)===k; });
      return A(cap(sayDay(k,now))+", "+hmAt(z.s,tz), [{k:z.t, v:believable(z)?hmin(sum(sameDay.filter(believable)))+" that day":""}], span(S));
    }
    if(/\bwhen do i (usually|normally|typically)?\b/.test(t) && subject){
      var U=about(subject,good); if(!U.length) return nothing(subject);
      var firsts={}; U.forEach(function(h){ var d=dayKeyAt(h.s,tz), l=localOf(h.s,tz), v=l.getUTCHours()*60+l.getUTCMinutes(); if(firsts[d]==null||v<firsts[d]) firsts[d]=v; });
      var v=Object.keys(firsts).map(function(d){ return firsts[d]; }), md=Math.round(median(v)/5)*5;
      return A("Usually around "+pad(Math.floor(md/60))+":"+pad(md%60), [{k:"earliest", v:pad(Math.floor(Math.min.apply(null,v)/60))+":"+pad(Math.min.apply(null,v)%60)},{k:"latest", v:pad(Math.floor(Math.max.apply(null,v)/60))+":"+pad(Math.max.apply(null,v)%60)}], span(U));
    }
    if(/\b(busiest|longest|biggest|most productive)\b.*\bday\b/.test(t)){
      var W=p?inPeriod(good,p,tz):good, d0=byDay(W,tz), ks=Object.keys(d0).sort(function(a,b){ return d0[b]-d0[a]; });
      if(!ks.length) return A("Nothing recorded"+(p?" "+p.say:""));
      return A(cap(sayDay(ks[0],now))+", "+hmin(d0[ks[0]]), ks.slice(1,4).map(function(k){ return {k:cap(sayDay(k,now)), v:hmin(d0[k])}; }), "By recorded time, from "+plural(ks.length,"day")+".");
    }
    if(/\bhow (many times|often)\b/.test(t) && subject){
      var N=about(subject, p?inPeriod(H,p,tz):H); if(!N.length) return nothing(subject);
      var dn=byDay(N,tz), kn=Object.keys(dn);
      return A("On "+plural(kn.length,"day")+(p?" "+p.say:""), kn.slice(-4).reverse().map(function(k){ return {k:cap(sayDay(k,now)), v:""}; }), span(N));
    }
    // how long
    if(subject && !/^what (did|have|was)\b/.test(t) && !/\bwhat (took|takes|ate)\b/.test(t)){
      var X=about(subject, p?inPeriod(good,p,tz):good); if(!X.length) return nothing(subject);
      var dd=byDay(X,tz), kk=Object.keys(dd).sort(), vals=kk.map(function(k){ return dd[k]; });
      if(p || /\bin total\b|\bspen[dt]\b|\bhow much\b|\bhours on\b|\btotal\b|\btime on\b/.test(t)){
        return A(hmin(sum(X))+(p?" "+p.say:" in all"), kk.length>1 ? kk.slice(-6).reverse().map(function(k){ return {k:cap(sayDay(k,now)), v:hmin(dd[k])}; }) : [], span(X)+left(subject));
      }
      if(kk.length===1) return A("Once, "+hmin(vals[0]), [{k:cap(sayDay(kk[0],now)), v:hmin(vals[0])}], "One day is too little to call it usual."+left(subject));
      if(kk.length===2) return A(hmin(Math.min(vals[0],vals[1]))+" and "+hmin(Math.max(vals[0],vals[1])), kk.slice().reverse().map(function(k){ return {k:cap(sayDay(k,now)), v:hmin(dd[k])}; }), "Only two days so far."+left(subject));
      return A("Usually about "+hmin(median(vals)), [{k:"shortest day", v:hmin(Math.min.apply(null,vals))},{k:"longest day", v:hmin(Math.max.apply(null,vals))},{k:"last time, "+sayDay(kk[kk.length-1],now), v:hmin(dd[kk[kk.length-1]])}], span(X)+left(subject));
    }
    // a stretch of time as a whole
    if(p || /\b(what did i|where did|what took|what takes|how (much|long|many hours))\b/.test(t)){
      var pp=p||{from:today,to:today,say:"today"}, G=inPeriod(good,pp,tz), multi=pp.from!==pp.to;
      if(!G.length){ var R0=A("Nothing recorded "+pp.say, [], left(null).trim()); if(!multi) R0.day=pp.from; return R0; }
      var rows=top(G,6), dg=byDay(G,tz);
      var R=A(hmin(sum(G))+" recorded "+pp.say, rows, (multi ? plural(Object.keys(dg).length,"day")+" with something recorded. " : "")+span(G)+left(null)); if(!multi) R.day=pp.from; return R;
    }
    return null;
  }

  // the list, the plan and the record, by word
  function find(text, ctx){
    var L=rank(text, ctx.items||[], itemTexts).slice(0,4).map(function(r){ return {k:r.x.n+" "+nm(r.x), v:BANDSAY[r.x.band]||"", item:r.x}; });
    var by={}, now=ctx.now; about(text, ctx.hist||[]).forEach(function(h){ (by[h.t]=by[h.t]||{m:0,s:0}); if(believable(h)) by[h.t].m+=h.m; by[h.t].s=Math.max(by[h.t].s,h.s); });
    var R=Object.keys(by).sort(function(a,b){ return by[b].s-by[a].s; }).slice(0,5).map(function(k){ return {k:k, v:hmin(by[k].m)+", last "+sayDay(dayKeyAt(by[k].s,ctx.tz),now)}; });
    var D=(ctx.done||[]).filter(function(d){ return cover(tokens(text),tokens(d.name+" "+(d.label||""))).c>=.8; }).slice(0,3).map(function(d){ return {k:"\u2713 "+(d.label||d.name), v:sayDay(dayKeyAt(d.at,ctx.tz),now)}; });
    var rows=L.concat(D,R);
    return {head: rows.length ? "Found for "+q(text) : "Nothing matches "+q(text), rows:rows, foot: rows.length ? "" : "Looked at your list, what you finished and what was recorded."};
  }

  var EXAMPLES=[["call the dentist Thursday","adds it to your list, due Thursday"],["done 3","checks it off"],["4 to later","moves it"],["gym 7-8am","records time you already spent"],
    ["start 5 since 14:10","starts the clock, from 14:10"],["skip","offers something else"],["how long do UPS runs take","answers from your record"],["what did I do Dec 14","opens any day"],["undo","takes back the last thing"]];

  var API={parse:parse, pick:pick, ask:ask, find:find, estimate:estimate, when:when, period:period, duration:duration, range:range, since:since, tokens:tokens, score:score, findItem:findItem,
           itemFor:itemFor, sessionFor:sessionFor, blockAt:blockAt, dayKeyAt:dayKeyAt, sayDay:sayDay, addDays:addDays, keyOf:keyOf, believable:believable, hmin:hmin, EXAMPLES:EXAMPLES};
  if(typeof module!=="undefined" && module.exports) module.exports=API; else root.BRAIN=API;
})(typeof window!=="undefined" ? window : this);
