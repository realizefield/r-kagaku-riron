/* 四国めたんのポップ解説（音声：VOICEVOX 四国めたん）
   - まとめページの「ポップ解説」：声に合わせて板書・図・語句カードが出る。途中に3択の問い
   - 語句の点線や赤字をタップ：意味が小さなポップで出る
   台本データは kaisetsu.js の window.KAISETSU（koe/tools/build_koe.py で作る） */
(function(){
"use strict";
var K=window.KAISETSU||{},RATES=[[1,"ふつう"],[0.8,"ゆっくり"],[1.25,"はやい"]],RKEY="kogen_riron_koe_rate";
var UMAP={};UNITS.forEach(function(u){UMAP[u.id]=u;});
function el(tag,cls,html){var e=document.createElement(tag);if(cls)e.className=cls;if(html!=null)e.innerHTML=html;return e;}
function esc(t){return String(t).replace(/&/g,"&amp;").replace(/</g,"&lt;");}
function math(e){if(window.renderMathInElement)try{renderMathInElement(e,{delimiters:[{left:"$",right:"$",display:false}],throwOnError:false,strict:"ignore"});}catch(x){}}
function shuffle(a){a=a.slice();for(var i=a.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1)),t=a[i];a[i]=a[j];a[j]=t;}return a;}
function meaning(u,t){if(t.length>1)return t[1];var x=u.mn.filter(function(m){return m.k===t[0];})[0];return x?x.m:"";}
var rate=0;try{rate=+localStorage.getItem(RKEY)||0;}catch(e){}
if(!RATES[rate])rate=0;

/* ---- 大きなポップ ---- */
var openNow=null;
function open(uid){
  var S=K[uid],u=UMAP[uid];if(!S||!u||openNow)return;
  hideTip();
  var back=document.activeElement,ov=el("div","kov"),P=el("div","kpop");
  P.setAttribute("role","dialog");P.setAttribute("aria-modal","true");P.setAttribute("aria-label",u.name+"のポップ解説");
  P.innerHTML='<div class="khd"><div class="kava">めたん</div><div class="ktt">'+u.icon+" "+u.name+'</div><button class="kbtn g" data-x>✕ 閉じる</button></div>'+
    '<div class="kscroll"><div class="kboard"></div><div class="kfig"></div><div class="kterms"></div><div class="kqa" aria-live="polite"></div><div class="klast"></div></div>'+
    '<div class="kft"><div class="ksub"></div><div class="kline"><b></b></div><div class="kctl"><button class="kbtn" data-p>▶ 再生</button><button class="kbtn g" data-b>◀ 前</button><button class="kbtn g" data-n>次 ▶</button><button class="kbtn g" data-r></button><span class="kno"></span></div><div class="kcredit">音声：VOICEVOX 四国めたん</div></div>';
  ov.appendChild(P);document.body.appendChild(ov);document.body.style.overflow="hidden";
  function $(s){return P.querySelector(s);}
  var scr=$(".kscroll"),bd=$(".kboard"),fig=$(".kfig"),tm=$(".kterms"),qa=$(".kqa"),last=$(".klast"),sub=$(".ksub"),bar=$(".kline b"),pb=$("[data-p]");
  var au=new Audio(),cur=0,playing=false,waiting=false,ended=false,solved={},token=0,timer=0;
  au.preload="auto";
  function src(i){return "koe/audio/"+uid+"_"+i+".mp3?v="+S[i].v;}
  function setPlay(on){playing=on;P.classList.toggle("play",on);pb.textContent=on?"⏸ 一時停止":(ended&&cur===S.length-1?"↻ もう一度":"▶ 再生");}
  function subtitle(p){var t=S[cur].say,n=Math.round(t.length*p);sub.innerHTML=esc(t.slice(0,n))+'<span class="rest">'+esc(t.slice(n))+"</span>";bar.style.width=Math.round(p*100)+"%";}
  function stop(){token++;clearTimeout(timer);au.pause();if(window.speechSynthesis)speechSynthesis.cancel();}
  function terms(upto){var seen={},r=[];for(var i=0;i<=upto;i++)(S[i].t||[]).forEach(function(t){if(!seen[t[0]]){seen[t[0]]=1;r.push([t[0],meaning(u,t)]);}});return r;}
  function draw(){
    var L=[],i,f="",s=S[cur];
    for(i=0;i<=cur;i++){if(S[i].clr){L=[];f="";}if(S[i].b)L.push([S[i].b,i]);if(S[i].f)f=S[i].f;}
    bd.innerHTML=L.map(function(x){return '<div class="kln'+(x[1]===cur?" now pop":"")+'">'+x[0]+"</div>";}).join("");
    var F=f&&FIG[f];
    if(!F)fig.innerHTML="";
    else if(fig.getAttribute("data-f")!==f||!fig.firstChild){
      fig.innerHTML="";var im=el("img");im.src=F.a;im.alt="説明の図";im.title="タップすると大きく見られます";
      im.onclick=function(){var z=el("div","zoomov");var zi=el("img");zi.src=F.a;zi.alt="拡大図";z.appendChild(zi);z.appendChild(el("button","btn zclose","閉じる"));z.style.zIndex=99;z.onclick=function(){z.remove();};document.body.appendChild(z);};
      fig.appendChild(im);
    }
    fig.setAttribute("data-f",f);
    tm.innerHTML=(s.t||[]).map(function(t){return '<div class="kcard"><b>'+t[0]+"</b>"+meaning(u,t)+"</div>";}).join("");
    qa.innerHTML="";last.innerHTML="";
    if(cur===S.length-1)finish();
    $(".kno").textContent=(cur+1)+" / "+S.length;
    $("[data-b]").disabled=cur===0;$("[data-n]").disabled=cur===S.length-1;
    math(P);
    var to=s.t||s.f?(s.t?tm:fig):bd.lastChild;
    scr.scrollTop=0;
    if(to&&scr.scrollHeight>scr.clientHeight)scr.scrollTop=Math.max(0,Math.min(to.offsetTop-scr.offsetTop-8,to.offsetTop+to.offsetHeight-scr.offsetTop-scr.clientHeight+8));
  }
  function finish(){
    var r=terms(S.length-1);
    last.innerHTML=(r.length?'<div class="ktbl"><h3>📋 この単元の重要語句</h3><table><tbody>'+r.map(function(x){return "<tr><th>"+x[0]+"</th><td>"+x[1]+"</td></tr>";}).join("")+"</tbody></table></div>":"")+
      '<div class="kend"><button class="kbtn" data-red>🟥 赤シートで確かめる</button><button class="kbtn g" data-quiz>✏️ この単元のクイズ</button></div>';
    last.querySelector("[data-red]").onclick=function(){close();window.RIRON.go("study",{u:uid});};
    last.querySelector("[data-quiz]").onclick=function(){close();window.RIRON.go("quiz",{u:uid});};
  }
  function ask(){
    var q=S[cur].q;waiting=true;setPlay(false);
    var b=el("div","kq",'<div class="kask">🤔 '+q.ask+'</div><div class="kopts"></div><div class="kmsg"></div>'),box=b.querySelector(".kopts"),msg=b.querySelector(".kmsg");
    shuffle([0,1,2]).forEach(function(i){
      var o=el("button","",q.opts[i]);
      o.onclick=function(){
        if(!waiting)return;
        if(i===0){o.className="ok";msg.className="kmsg ok";msg.textContent="⭕ 正解です！";waiting=false;solved[cur]=1;var t=++token;timer=setTimeout(function(){if(t===token)go(cur+1,true);},1100);}
        else{o.className="ng";msg.className="kmsg";msg.innerHTML="💡 "+q.hint;math(msg);}
      };
      box.appendChild(o);
    });
    qa.innerHTML="";qa.appendChild(b);math(b);
    b.scrollIntoView({block:"nearest"});
  }
  function done(){
    ended=true;subtitle(1);
    if(S[cur].q&&!solved[cur]){ask();return;}
    if(cur<S.length-1){var t=token;timer=setTimeout(function(){if(t===token)go(cur+1,true);},550);}
    else setPlay(false);
  }
  /* mp3 が読めないときは、ブラウザの読み上げで代わりに話す */
  function fallback(){
    var t=token,fin=function(){if(t===token)done();};
    if(!window.speechSynthesis){timer=setTimeout(fin,Math.max(2000,S[cur].say.length*160));return;}
    var x=new SpeechSynthesisUtterance(S[cur].say);x.lang="ja-JP";x.rate=RATES[rate][0];x.onend=fin;x.onerror=fin;window.__koeU=x;
    timer=setTimeout(function(){if(t===token){speechSynthesis.resume();speechSynthesis.speak(x);}},120);
  }
  function play(fresh){
    var t=++token;ended=false;setPlay(true);
    if(fresh){au.src=src(cur);subtitle(0);}
    au.playbackRate=RATES[rate][0];
    au.onended=function(){if(t===token)done();};
    au.onerror=function(){if(t===token)fallback();};
    var pr=au.play();
    if(pr&&pr.catch)pr.catch(function(e){if(t!==token)return;if(e&&e.name==="NotAllowedError"){token++;setPlay(false);}});
    if(fresh&&S[cur+1]){var n=new Audio();n.preload="auto";n.src=src(cur+1);}
  }
  function go(i,auto){
    if(i<0||i>=S.length)return;
    stop();cur=i;waiting=false;ended=false;draw();
    if(auto)play(true);
    else{au.src=src(cur);subtitle(1);setPlay(false);if(S[cur].q&&!solved[cur])ask();}
  }
  au.ontimeupdate=function(){if(playing&&au.duration)subtitle(Math.min(1,au.currentTime/au.duration*1.06));};
  pb.onclick=function(){
    if(playing){stop();setPlay(false);return;}
    if(ended&&cur===S.length-1){solved={};go(0,true);return;}
    if(waiting){qa.firstChild&&qa.firstChild.scrollIntoView({block:"nearest"});go(cur,true);return;}
    play(!(au.src&&au.currentTime>0&&!au.ended));
  };
  $("[data-b]").onclick=function(){go(cur-1,playing);};
  $("[data-n]").onclick=function(){go(cur+1,playing||waiting);};
  function rlabel(){$("[data-r]").textContent="速さ："+RATES[rate][1];}
  $("[data-r]").onclick=function(){rate=(rate+1)%RATES.length;try{localStorage.setItem(RKEY,rate);}catch(e){}au.playbackRate=RATES[rate][0];rlabel();};
  function key(e){
    if(e.key==="Escape"){var z=document.querySelector(".zoomov");if(z)z.remove();else close();}
    else if(e.key==="Tab"){var f=[].filter.call(P.querySelectorAll("button"),function(b){return !b.disabled;}),a=f[0],z2=f[f.length-1];
      if(e.shiftKey&&document.activeElement===a){e.preventDefault();z2.focus();}else if(!e.shiftKey&&document.activeElement===z2){e.preventDefault();a.focus();}}
  }
  function close(){stop();au.removeAttribute("src");ov.remove();document.body.style.overflow="";document.removeEventListener("keydown",key);openNow=null;if(back&&back.isConnected)back.focus();}
  $("[data-x]").onclick=close;ov.onclick=function(e){if(e.target===ov)close();};
  document.addEventListener("keydown",key);
  openNow={close:close};rlabel();pb.focus();go(0,true);
}

/* ---- 語句の小さなポップ ---- */
var DIC={};
UNITS.forEach(function(u){u.mn.forEach(function(x){
  if(/[$＝=→＋×÷「」]/.test(x.k))return;
  var ks=x.k.replace(/（[^）]*）|\([^)]*\)/g,"").split(/[・／]/),ms=x.m.split("／");
  ks.forEach(function(w,i){
    w=w.trim();
    if(w.length<2||w.length>12||!/^[ぁ-んァ-ヶー一-龠々]+$/.test(w)||/から|[をがはにのてでとるいく]/.test(w))return;
    (DIC[w]=DIC[w]||[]).push({u:u.id,k:x.k,d:x.d,
      /* 「溶媒・溶質・溶液」のようにまとめた語句は、その語の意味だけを出す。分けられないときは全体の見出しをつける */
      m:ks.length===1?x.m:ms.length===ks.length&&x.m.indexOf("$")<0?ms[i].trim():x.k+"："+x.m});
  });
});});
/* 暗記ワードが「その場面での使い方」だけを書いている言葉は、意味の説明にならないので外す */
["濃度","圧力","温度","固体","混合気体","アルゴン","ボイル"].forEach(function(w){delete DIC[w];});
if(DIC["触媒"])DIC["触媒"]=DIC["触媒"].filter(function(x){return x.m!=="移動しない";});
var WORDS=Object.keys(DIC).sort(function(a,b){return b.length-a.length;}),RE=WORDS.length?new RegExp(WORDS.join("|"),"g"):null;
function find(w,uid){
  var a=DIC[w];if(!a||!a.length)return null;
  return a.filter(function(x){return x.u===uid;})[0]||a.filter(function(x){return x.u.charAt(0)===uid.charAt(0);})[0]||a[0];
}
var tip=null;
function hideTip(){if(tip){tip.remove();tip=null;}}
function showTip(w,uid){
  var x=find(w,uid);hideTip();if(!x)return;
  tip=el("div","ktip",'<b>💬 '+w+'</b><div class="km">'+x.m+'</div><div class="kd">'+x.d+'</div><button aria-label="説明を閉じる">✕</button>');
  tip.setAttribute("role","status");tip.querySelector("button").onclick=hideTip;
  document.body.appendChild(tip);math(tip);
}
function mark(root,uid){
  if(!RE)return;
  var w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),n,list=[];
  while(n=w.nextNode())if(!n.parentNode.closest(".katex,.kterm,.cz")&&n.nodeValue.indexOf("$")<0)list.push(n);
  var seen={};
  list.forEach(function(n){
    var t=n.nodeValue,i=0,m,f=null;RE.lastIndex=0;
    while(m=RE.exec(t)){
      if(seen[m[0]]||!find(m[0],uid))continue;
      seen[m[0]]=1;f=f||document.createDocumentFragment();
      f.appendChild(document.createTextNode(t.slice(i,m.index)));
      var s=el("span","kterm");s.textContent=m[0];s.tabIndex=0;s.setAttribute("role","button");f.appendChild(s);i=m.index+m[0].length;
    }
    if(f){f.appendChild(document.createTextNode(t.slice(i)));n.parentNode.replaceChild(f,n);}
  });
}
var uidNow="";
document.addEventListener("click",function(e){
  var t=e.target.closest?e.target:null;if(!t)return;
  var k=t.closest(".kterm");if(k){showTip(k.textContent,uidNow);return;}
  var c=t.closest(".cz");
  /* 赤字は、開いたときだけ説明を出す（本体の開閉のあとに調べる） */
  if(c&&uidNow&&c.closest("#main")){setTimeout(function(){var w=c.textContent.trim();if(c.classList.contains("open")&&find(w,uidNow))showTip(w,uidNow);else hideTip();},0);return;}
  if(tip&&!t.closest(".ktip"))hideTip();
});
document.addEventListener("keydown",function(e){
  if(e.key==="Escape")hideTip();
  if((e.key==="Enter"||e.key===" ")&&e.target.classList&&e.target.classList.contains("kterm")){e.preventDefault();showTip(e.target.textContent,uidNow);}
});

/* ---- 本体(index.html)から呼ばれる入口 ---- */
window.KOE={
  has:function(uid){return !!K[uid];},
  open:open,
  /* まとめページを描いたあと */
  study:function(m,uid){
    uidNow=uid;hideTip();
    var h=m.querySelector(".uhead");
    if(h&&K[uid]){
      var b=el("div","kbar",'<div class="kava">めたん</div><div class="kt">🔊 四国めたんのポップ解説<small>声に合わせて、黒板・図・大事な言葉がポップで出ます（'+K[uid].length+'場面）</small></div><button class="kbtn">▶ 解説を聞く</button><div class="kcredit">音声：VOICEVOX 四国めたん</div>');
      b.querySelector("button").onclick=function(){open(uid);};
      h.parentNode.insertBefore(b,h.nextSibling);
    }
    [].forEach.call(m.querySelectorAll(".top3 ol,.plist,.patlist"),function(x){mark(x,uid);});
  },
  leave:function(){uidNow="";hideTip();if(openNow)openNow.close();}
};
})();
