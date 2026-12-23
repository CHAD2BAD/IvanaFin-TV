// Shared by samsung.html and lg.html. The page sets GUIDE = { key, find, steps: { part: steps } } first.
// data-tv on a part: shown only for that kind of TV (chosen with the buttons in #kind, android.html).
// A step = [title, what to do, what you should see, pictures].
{
const IN=(find)=>[
["Open IvanaFin",find,"A black screen that asks for your Jellyfin server's address.","g_tvapp"],
["Enter the server address","Press OK on the box, type the address of the PC that runs Jellyfin, with its dots, and press <b>Connect</b>. Use <b>your</b> address, not the one in the picture. That PC must be on.","A code in big numbers.","tv_addr"],
["Leave the code on the TV","Don't press anything on the TV now. Put the remote down and take your phone.","Six big numbers. Yours are different from the picture.","tv_code"],
["Sign in on your phone","Check that your phone is on your home <b>Wi-Fi</b>. Open the browser you normally use. In the address bar type <b>http://</b>, then the same address, then <b>:8096</b>. For example:<span class=type>http://192.168.1.10:8096</span>Sign in with your Jellyfin name and password.","Jellyfin on your phone.","ph_login"],
["Open Quick Connect on the phone","Tap the <b>round person icon</b> at the top right. Then tap <b>Quick Connect</b>.","A page with a box for the code.","ph_pop"],
["Enter the code on your phone","Type the six numbers from the TV and tap <b>Authorise</b>. If the code doesn't work, it was too old: choose <b>Change server</b> on the TV, connect again, and use the new code.","A few seconds later the TV shows big tiles such as Movies and Shows. <b>IvanaFin is installed!</b>","ph_qc"]];
const WATCH=[["Open Discover on the TV","This needs Seerr, which the PC guide sets up. No Seerr? Skip to the last step of this part. Press <b>up</b> on the remote until you reach the top row, and choose <b>Discover</b>.","Rows of posters. This is Seerr on your TV.","tv_home"],
["Request something","Open a film or show and choose <b>Request</b>. A small window opens. Press <b>up</b> and choose <b>Request</b> again. For a show, first choose which seasons you want.","The button changes, and later shows how far the download is.","tv_title,tv_dlg"],
["Watch it","When the download is finished, press <b>Back</b> until you see the tiles. Open <b>Movies</b> or <b>Shows</b>, choose it, and press <b>Play</b>. Not everything can be found. New films often take weeks to show up.","Your film.","tv_watch"]];
const TILES=[
["Open Settings in IvanaFin","IvanaFin starts with your biggest Movies, Shows and Music libraries, and Games. You can change that. On the home screen press <b>up</b> until you reach the top row, and choose <b>Settings</b>.","A list that starts with Account.","ti_set"],
["Open Library tiles","Go down to <b>Library tiles</b>, under Home, and press OK.","All your libraries. A tick means it's on the home screen.","ti_row"],
["Show or hide a tile","Go to a library and press OK. Choose <b>Show on Home</b> or <b>Hide from Home</b>. At least one has to stay. Hiding a tile doesn't delete anything.","The tick appears or disappears. It saves by itself.","ti_list,ti_ask"],
["Change the order","Go to a library and press OK. Choose <b>Move up</b> or <b>Move down</b>. Do it again to move it further. The top one in the list is the first tile.","The library in its new place.","ti_move"],
["Choose if you want Games","Press <b>Back</b> once. <b>Games tile</b> is just below Library tiles. It's only useful if you play PC games on the TV with Moonlight. Press OK to switch it on or off.","On or Off at the right.","ti_games"],
["Look at your home screen","Press <b>Back</b> until you see the tiles. Up to four tiles stand two next to each other. With more, there are three next to each other.","Your own tiles in your own order. They're saved with your Jellyfin account, so every TV you use with that account shows the same ones.","ti_home"]];
const S=Object.assign({},GUIDE.steps,{signin:GUIDE.find?IN(GUIDE.find):IN("").slice(1),tiles:TILES,watch:WATCH});
const E=(id)=>document.getElementById(id);let n=0,saved={};try{saved=JSON.parse(localStorage[GUIDE.key]||"{}")}catch(e){}
const kinds=[...document.querySelectorAll("#kind button")];let kind=saved.kind||(kinds[0]&&kinds[0].value);
const draw=()=>{n=0;let part=0;
for(const el of document.querySelectorAll("[data-tv]"))el.hidden=el.dataset.tv!==kind;
for(const k of kinds)k.setAttribute("aria-pressed",k.value===kind);
for(const h of document.querySelectorAll("main section:not([hidden]) h2[data-part]"))h.textContent="Part "+(++part)+": "+h.dataset.part;
for(const el of document.querySelectorAll("[data-steps]")){if(el.closest("[hidden]")){el.innerHTML="";continue}
el.innerHTML=S[el.dataset.steps].map(([t,b,s,i])=>{n++;const d=t.toLowerCase().replace(/[^a-z]+/g,"-");return `<div class=step id="s-${d}"><input type=checkbox id="${d}" aria-label="Step ${n} done" ${saved[d]?"checked":""}><div><h3><label for="${d}">Step ${n}. ${t}</label></h3><p>${b}</p>${(i||"").split(",").map(x=>x?`<img src="img/${x}.jpg" loading="lazy" alt="Picture for: ${t}">`:"").join("")}<p class=see><b>You should see:</b> ${s}</p></div></div>`}).join("")}};draw();
const show=()=>{const a=[...document.querySelectorAll(".step input")],c=a.filter(x=>x.checked).length,f=a.find(x=>!x.checked);E("count").textContent=c==a.length?"All done!":`${c} of ${a.length} done`;E("prog").max=a.length;E("prog").value=c;E("next").hidden=!f;if(f)E("next").href="#s-"+f.id};
addEventListener("change",e=>{saved[e.target.id]=e.target.checked;try{localStorage[GUIDE.key]=JSON.stringify(saved)}catch(x){}show()});show();
for(const k of kinds)k.onclick=()=>{kind=saved.kind=k.value;try{localStorage[GUIDE.key]=JSON.stringify(saved)}catch(x){}draw();show()};
if(location.hash){const t=document.querySelector(location.hash);if(t)t.scrollIntoView()}
}
