// panel.js V4.4 — Hybrid mode: per-job type (video/image)
var $=function(id){return document.getElementById(id);};
var dot=$('dot'),stxt=$('stxt'),msel=$('msel'),rsel=$('rsel'),ps=$('ps'),pv=$('pv');
var sd=$('sd'),sc=$('sc'),fi=$('fi'),ub=$('ub'),up=$('up');
var tb=$('tb'),te=$('te'),st=$('st'),sv=$('sv'),si=$('si'),sd2=$('sd2'),se=$('se');
var bs=$('bs'),bp=$('bp'),bc=$('bc'),ba=$('ba'),bb=$('bb');
var mo=$('mo'),mt=$('mt'),ma=$('ma'),ms=$('ms'),mc=$('mc'),mx=$('mx');
var meV=$('meV'),meI=$('meI');
var toast=$('toast'),mgV=$('mgV'),mgI=$('mgI'),cg=$('cg');
var mxs=$('mxs'),mxv=$('mxv'),ta=$('ta'),tab=$('tab'),imf=$('imf'),ib=$('ib'),itpl=$('itpl');

var prompts=[],editId=null,editType=null,curStat='idle',curType=null,curCount=4,curMaxSlots=5,rtimer=null;
var VR=[{v:'16:9',l:'Ngang (16:9)'},{v:'9:16',l:'Dọc (9:16)'}];
var IR=[{v:'16:9',l:'Ngang (16:9)'},{v:'9:16',l:'Dọc (9:16)'},{v:'1:1',l:'Vuông (1:1)'},{v:'4:3',l:'Khổ ngang (4:3)'},{v:'3:4',l:'Khổ dọc (3:4)'}];

var VMODELS={veo_3_1_fast:'Veo 3.1 - Fast',veo_3_1_fast_lp:'Veo 3.1 - Fast [LP]',veo_3_1_quality:'Veo 3.1 - Quality'};
var IMODELS={nano_banana_pro:'Nano Banana Pro',nano_banana_2:'Nano Banana 2',imagen_4:'Imagen 4'};

// ═══ TOAST ═══
var tt=null;
function toastMsg(m,e,d){toast.textContent=m;toast.classList.toggle('err',!!e);toast.hidden=false;toast.classList.add('show');clearTimeout(tt);tt=setTimeout(function(){toast.classList.remove('show');setTimeout(function(){toast.hidden=true;},300);},d||2500);}

// ═══ STATUS ═══
function renderStat(s){curStat=s;stxt.textContent={idle:'Chờ',running:'Đang chạy',paused:'Tạm dừng'}[s]||'Chờ';dot.className='dot '+s;bs.disabled=s==='running'||!prompts.length;bp.disabled=s==='idle';bp.textContent=s==='paused'?'▶':'⏸';}
function renderSlots(a,mx2){mx2=mx2||curMaxSlots;var d='';for(var i=0;i<mx2;i++)d+=i<a?'● ':'○ ';sd.textContent=d.trim();sd.style.color=a>0?'var(--acc)':'var(--w2)';sc.textContent=a+'/'+mx2;}

// ═══ TYPE TOGGLE (default type cho prompts mới) ═══
function setType(t){
  var changed=curType!==t; curType=t;
  document.querySelectorAll('.tb').forEach(function(b){b.classList.toggle('active',b.dataset.t===t);});
  mgV.style.display=t==='video'?'':'none'; mgI.style.display=t==='image'?'':'none';
  if(changed) msel.value=t==='video'?'veo_3_1_fast':'nano_banana_2';
  var rs=t==='video'?VR:IR;
  rsel.innerHTML=rs.map(function(r){return'<option value="'+r.v+'">'+r.l+'</option>';}).join('');
  // Cập nhật TẤT CẢ pending jobs theo type mới
  if(changed && prompts.length){
    var updated=0;
    prompts.forEach(function(p){
      if((p.status==='pending'||p.status==='error')&&p.kind!=='image_video'){
        p.type=t;
        p.model=resolveModel(t,msel.value);
        p.ratio=resolveRatio(t,rsel.value);
        updated++;
      }
    });
    if(updated>0){
      chrome.runtime.sendMessage({type:'UPLOAD',prompts:prompts});
      render();
      toastMsg('✓ Cập nhật '+updated+' prompt → '+(t==='video'?'📹 Video':'🖼 Hình ảnh'));
      return;
    }
  }
  push();
}
document.querySelectorAll('.tb').forEach(function(b){b.addEventListener('click',function(){setType(b.dataset.t);});});
cg.addEventListener('click',function(e){var b=e.target.closest('.cb');if(!b)return;curCount=parseInt(b.dataset.c);document.querySelectorAll('.cb').forEach(function(x){x.classList.toggle('active',parseInt(x.dataset.c)===curCount);});push();});

// ═══ SCORING ═══
var VP={cam:/\b(close-?up|wide.?shot|medium|tracking|dolly|aerial|POV|pan|zoom|handheld|crane|orbit|lens|\d+mm|bokeh|depth)/i,sub:/\b(man|woman|girl|boy|person|character|wearing|hair|eyes|face)/i,act:/\b(walk|run|danc|fly|sit|stand|talk|look|hold|mov|swim|jump|fight|cook|drive|play|sprint)\w*/i,ctx:/\b(forest|city|ocean|desert|mountain|room|street|space|garden|castle|beach|park|office|alley)/i,sty:/\b(cinematic|film.?noir|anime|realistic|golden.?hour|neon|dramatic|soft.?light|shadow|moonlight)/i,aud:/[""\u201C\u201D].+[""\u201C\u201D]|\b(sound|music|ambient|audio|voice|speaks?|says?|whisper|dialogue)/i};
var IP={sub:VP.sub,sty:VP.sty,comp:/\b(portrait|landscape|close-up|macro|abstract|minimalist|symmetr)/i,col:/\b(vibrant|muted|pastel|monochrom|warm|cool|saturated|sepia|black.?and.?white|metallic|texture)/i};
function score(text,type){var p=type==='video'?VP:IP;var k=Object.keys(p);var m=0;for(var i=0;i<k.length;i++){if(p[k[i]].test(text))m++;}if(text.length>(type==='video'?100:60))m+=0.5;return Math.min(100,Math.round(m/(k.length+0.5)*100));}
function sCls(s){return s>=80?'sa':s>=60?'sb2':s>=40?'sc2':'sd2';}

// ═══ TABLE ═══
function render(){
  if(!prompts.length){te.classList.add('show');tb.innerHTML='';stats();return;}
  te.classList.remove('show');
  tb.innerHTML=prompts.map(function(p,i){
    var prev=(p.kind==='image_video'?p.imageName:p.originalText).slice(0,18)+((p.kind==='image_video'?p.imageName:p.originalText).length>18?'…':'');
    var pct=p.progress||0,dn=p.status==='completed',er=p.status==='error',rn=p.status==='rendering'||p.status==='dispatching';
    var rc=rn?'rr':dn?'rd':er?'re':'';
    var fc=dn?'d':er?'e':'';
    var pt=dn?'100%':er?'Lỗi':pct>0?pct+'%':'—';
    var pc=dn?'d':er?'e':'';
    var ic=p.kind==='image_video'?'🖼→📹':(p.type==='image'?'🖼':'📹');
    var sc2=p.kind==='image_video'?'IMG':score(p.originalText,p.type||'video');
    var badge=dn?'<span class="bdg bD">✓</span>':er?'<span class="bdg bE">✕</span>':rn?'<span class="bdg bR">⚡</span>':'<span class="bdg bP">Chờ</span>';
    // Model display nhỏ gọn
    var mName=VMODELS[p.model]||IMODELS[p.model]||p.model||'';
    var mShort=mName.replace('Veo 3.1 - ','').replace('Nano Banana ','NB').replace('Imagen ','Img');

    return'<tr class="'+rc+'" data-u="'+p.uuid+'">'+
      '<td class="tn">'+(i+1)+'</td>'+
      '<td class="tt" data-tg="'+p.uuid+'" title="Click để đổi">'+ic+'</td>'+
      '<td class="tp" title="'+esc((p.imagePath?p.imagePath+' — ':'')+p.originalText)+'">'+
        '<span class="uid">['+p.uuid+'] '+mShort+'</span>'+
        (p.kind==='image_video'?'<span class="fn">'+esc(prev)+'</span>':'<span class="pt" data-ed="'+p.uuid+'">'+esc(prev)+'</span>')+badge+
      '</td>'+
      '<td class="ts '+(typeof sc2==='number'?sCls(sc2):'sb2')+'">'+sc2+'</td>'+
      '<td class="tpc"><div class="pb"><div class="pf '+fc+'" style="width:'+(dn?100:er?100:pct)+'%"></div></div><span class="pp '+pc+'">'+pt+'</span></td>'+
      '<td class="ta"><div class="ab">'+
        '<button class="ai" data-a="retry" data-u="'+p.uuid+'" title="Lại">↺</button>'+
        '<button class="ai" data-a="edit" data-u="'+p.uuid+'" title="Sửa">✎</button>'+
      '</div></td></tr>';
  }).join('');
  stats();
}
function debRender(){clearTimeout(rtimer);rtimer=setTimeout(render,200);}
function esc(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
function stats(){
  var t=prompts.length;
  var nv=prompts.filter(function(p){return p.type==='video';}).length;
  var ni=prompts.filter(function(p){return p.type==='image';}).length;
  var d=prompts.filter(function(p){return p.status==='completed';}).length;
  var e=prompts.filter(function(p){return p.status==='error';}).length;
  st.textContent=t+' prompt';
  sv.textContent='📹 '+nv;
  si.textContent='🖼 '+ni;
  sd2.textContent=d+' xong';
  se.textContent=e+' lỗi';
  bs.disabled=curStat==='running'||!t;
}

// ═══ MODEL RESOLVER — chọn model phù hợp cho type ═══
function defaultModel(type){
  if(type==='image') return 'nano_banana_2';
  return 'veo_3_1_fast';
}
function resolveModel(type,currentModel){
  // Nếu model hiện tại phù hợp type → giữ nguyên
  if(type==='video'&&VMODELS[currentModel]) return currentModel;
  if(type==='image'&&IMODELS[currentModel]) return currentModel;
  // Không phù hợp → dùng default
  return defaultModel(type);
}
function resolveRatio(type,currentRatio){
  if(type==='video'&&!['16:9','9:16'].includes(currentRatio)){
    return currentRatio==='3:4'?'9:16':'16:9';
  }
  return currentRatio;
}

// ═══ UPLOAD ═══
function uuid(){return crypto.randomUUID().replace(/-/g,'').slice(0,8).toUpperCase();}
function openImageDb(){return new Promise(function(resolve,reject){var rq=indexedDB.open('flowBatchCreator',1);rq.onupgradeneeded=function(){var db=rq.result;if(!db.objectStoreNames.contains('images'))db.createObjectStore('images',{keyPath:'id'});};rq.onsuccess=function(){resolve(rq.result);};rq.onerror=function(){reject(rq.error);};});}
async function putImageBlob(id,file){var db=await openImageDb();return new Promise(function(resolve,reject){var tx=db.transaction('images','readwrite');tx.objectStore('images').put({id:id,blob:file,name:file.name,type:file.type,size:file.size,lastModified:file.lastModified,createdAt:Date.now()});tx.oncomplete=function(){db.close();resolve();};tx.onerror=function(){db.close();reject(tx.error);};});}
async function deleteImageBlob(id){var db=await openImageDb();return new Promise(function(resolve){var tx=db.transaction('images','readwrite');tx.objectStore('images').delete(id);tx.oncomplete=function(){db.close();resolve();};tx.onerror=function(){db.close();resolve();};});}
async function clearImageBlobs(list){var refs=(list||prompts).filter(function(p){return p.imageRef;}).map(function(p){return p.imageRef;});for(var i=0;i<refs.length;i++)await deleteImageBlob(refs[i]);}
function isSupportedImage(f){return f&&(/^image\/(png|jpeg|webp)$/i.test(f.type)||/\.(png|jpe?g|webp)$/i.test(f.name));}
function buildImagePrompt(f,i,total){var tpl=(itpl&&itpl.value.trim())||'Animate this image into a cinematic video.';return tpl.replace(/\{filename\}/g,f.name).replace(/\{index\}/g,String(i+1)).replace(/\{total\}/g,String(total));}
function createImageVideoJob(f,i,total){var id=uuid(),txt=buildImagePrompt(f,i,total),ref='img_'+id;return{uuid:id,kind:'image_video',source:'folder-image',type:'video',originalText:txt,renderText:'['+id+'] '+txt,imageRef:ref,imageName:f.name,imagePath:f.webkitRelativePath||f.name,imageType:f.type||'image/png',imageSize:f.size,status:'pending',progress:0,model:resolveModel('video',msel.value),ratio:resolveRatio('video',rsel.value),count:1,retries:0};}
function parse(text){
  return text.split('\n').map(function(l){return l.trim();}).filter(function(l){return l.length>0;}).map(function(line){
    var type=curType||'video', clean=line;
    // Parse prefix [VIDEO] hoặc [IMAGE]
    if(/^\[VIDEO\]/i.test(line)){type='video';clean=line.replace(/^\[VIDEO\]\s*/i,'');}
    else if(/^\[IMAGE\]/i.test(line)){type='image';clean=line.replace(/^\[IMAGE\]\s*/i,'');}
    else if(/^\[IMG\]/i.test(line)){type='image';clean=line.replace(/^\[IMG\]\s*/i,'');}
    else if(/^\[VID\]/i.test(line)){type='video';clean=line.replace(/^\[VID\]\s*/i,'');}

    var id=uuid();
    var model=resolveModel(type,msel.value);
    var ratio=resolveRatio(type,rsel.value);

    return{
      uuid:id, type:type, originalText:clean,
      renderText:'['+id+'] '+clean,
      status:'pending', progress:0,
      model:model, ratio:ratio, count:curCount
    };
  });
}

async function handleImageFolder(fileList){
  var all=[].slice.call(fileList||[]);
  var files=all.filter(isSupportedImage).sort(function(a,b){return(a.webkitRelativePath||a.name).localeCompare(b.webkitRelativePath||b.name);});
  if(!files.length){toastMsg('Không có ảnh hợp lệ',true);return;}
  toastMsg('Đang nạp '+files.length+' ảnh...',false,4000);
  var jobs=[];
  for(var i=0;i<files.length;i++){
    var j=createImageVideoJob(files[i],i,files.length);
    await putImageBlob(j.imageRef,files[i]);
    jobs.push(j);
  }
  prompts=prompts.concat(jobs);
  render();renderStat('idle');
  chrome.runtime.sendMessage({type:'UPLOAD',prompts:prompts});
  toastMsg('✓ +'+jobs.length+' ảnh → video'+(all.length-files.length?' (bỏ '+(all.length-files.length)+' file)':''),false,5000);
}

function handleFile(f){
  if(!f||!f.name.endsWith('.txt')){toastMsg('Chỉ .txt',true);return;}
  var r=new FileReader();
  r.onload=function(e){
    var p=parse(e.target.result);
    if(!p.length){toastMsg('File trống',true);return;}
    prompts=p;
    render();renderStat('idle');
    var nv=p.filter(function(x){return x.type==='video';}).length;
    var ni=p.filter(function(x){return x.type==='image';}).length;
    toastMsg('✓ '+p.length+' prompt (📹'+nv+' 🖼'+ni+')');
    chrome.runtime.sendMessage({type:'UPLOAD',prompts:prompts});
  };
  r.readAsText(f,'UTF-8');
}

function push(){chrome.runtime.sendMessage({type:'SETTINGS',data:{outputType:curType,model:msel.value,ratio:rsel.value,count:curCount,pacing:parseInt(ps.value),maxSlots:curMaxSlots}});}

// ═══ MODAL (edit prompt + change type) ═══
function openMo(id){
  var p=prompts.find(function(x){return x.uuid===id;});
  if(!p) return;
  editId=id; editType=p.type;
  mt.textContent=(p.kind==='image_video'?'Sửa IMG→VID #':'Sửa #')+(prompts.indexOf(p)+1);
  ma.value=p.originalText;
  meV.disabled=p.kind==='image_video';meI.disabled=p.kind==='image_video';
  meV.classList.toggle('active',p.type==='video');
  meI.classList.toggle('active',p.type==='image');
  mo.hidden=false; ma.focus();
}
function closeMo(){mo.hidden=true;editId=null;editType=null;meV.disabled=false;meI.disabled=false;}

// Modal type toggle
meV.addEventListener('click',function(){editType='video';meV.classList.add('active');meI.classList.remove('active');});
meI.addEventListener('click',function(){editType='image';meI.classList.add('active');meV.classList.remove('active');});

function saveMo(){
  if(!editId) return;
  var idx=prompts.findIndex(function(x){return x.uuid===editId;});
  if(idx<0) return;
  var t=ma.value.trim();
  if(!t){toastMsg('Prompt trống',true);return;}

  var p=prompts[idx];
  p.originalText=t;
  p.renderText='['+p.uuid+'] '+t;
  if(p.kind!=='image_video') p.type=editType||p.type;
  else p.type='video';
  p.model=resolveModel(p.type,p.model);
  p.ratio=resolveRatio(p.type,p.ratio);
  p.status='pending'; p.progress=0;

  chrome.runtime.sendMessage({type:'UPLOAD',prompts:prompts});
  render(); closeMo();
  toastMsg('✓ Lưu ('+p.type+')');
}

// ═══ MESSAGES ═══
function handleMsg(msg){
  switch(msg.type){
    case'PROGRESS':var p=prompts.find(function(x){return x.uuid===msg.uuid;});if(p){p.progress=msg.progress;if(msg.progress>0&&p.status==='pending')p.status='rendering';}debRender();break;
    case'JOBDONE':var p2=prompts.find(function(x){return x.uuid===msg.uuid;});if(p2){p2.status='completed';p2.progress=100;}debRender();break;
    case'JOBERR':var p3=prompts.find(function(x){return x.uuid===msg.uuid;});if(p3){p3.status='error';}debRender();toastMsg('⚠ '+(msg.reason||'Lỗi').slice(0,80),true,4000);break;
    case'DONE':renderStat('idle');toastMsg('🎉 Xong!',false,4000);break;
  }
}
chrome.runtime.onMessage.addListener(function(msg){if(msg._t&&msg._t!=='panel')return;handleMsg(msg);});

function syncS(s){
  if(!s) return;
  renderStat(s.status); renderSlots(s.activeSlots);
  if(s.activeJobs){for(var u in s.activeJobs){var j=s.activeJobs[u];var p=prompts.find(function(x){return x.uuid===u;});if(p){p.status=j.status;p.progress=j.progress||p.progress;}}}
  if(s.completedJobs){s.completedJobs.forEach(function(j){var p=prompts.find(function(x){return x.uuid===j.uuid;});if(p){p.status=j.status;p.progress=j.status==='completed'?100:p.progress;}});}
  render();
}

// ═══ EVENTS ═══
ub.addEventListener('click',function(e){e.stopPropagation();fi.click();});
ib.addEventListener('click',function(e){
  e.preventDefault();e.stopPropagation();
  var inp=document.createElement('input');
  inp.type='file';inp.accept='image/png,image/jpeg,image/webp';inp.multiple=true;inp.webkitdirectory=true;inp.directory=true;inp.style.display='none';
  inp.addEventListener('change',function(){handleImageFolder(inp.files);setTimeout(function(){inp.remove();},1000);});
  document.body.appendChild(inp);
  inp.click();
});
up.addEventListener('click',function(e){if(e.target===ib||e.target===ub||e.target.closest('button'))return;if(e.target===up||e.target.parentElement===up)fi.click();});
fi.addEventListener('change',function(e){handleFile(e.target.files[0]);});
imf.addEventListener('change',function(e){handleImageFolder(e.target.files);imf.value='';});
up.addEventListener('dragover',function(e){e.preventDefault();up.classList.add('drag');});
up.addEventListener('dragleave',function(){up.classList.remove('drag');});
up.addEventListener('drop',function(e){e.preventDefault();up.classList.remove('drag');handleFile(e.dataTransfer.files[0]);});
msel.addEventListener('change',function(){
  // Cập nhật model cho tất cả pending jobs cùng type
  if(prompts.length){
    var updated=0;
    prompts.forEach(function(p){
      if((p.status==='pending'||p.status==='error')&&p.type===curType){
        p.model=msel.value;
        updated++;
      }
    });
    if(updated>0){
      chrome.runtime.sendMessage({type:'UPLOAD',prompts:prompts});
      render();
      toastMsg('✓ Cập nhật model → '+updated+' prompt');
      return;
    }
  }
  push();
});
rsel.addEventListener('change',function(){
  // Cập nhật ratio cho tất cả pending jobs cùng type
  if(prompts.length){
    var updated=0;
    prompts.forEach(function(p){
      if((p.status==='pending'||p.status==='error')&&p.type===curType){
        p.ratio=rsel.value;
        updated++;
      }
    });
    if(updated>0){
      chrome.runtime.sendMessage({type:'UPLOAD',prompts:prompts});
      render();
      toastMsg('✓ Cập nhật tỷ lệ → '+updated+' prompt');
      return;
    }
  }
  push();
});
ps.addEventListener('input',function(){pv.textContent=ps.value+'s';push();});
mxs.addEventListener('input',function(){curMaxSlots=parseInt(mxs.value);mxv.textContent=curMaxSlots;renderSlots(0,curMaxSlots);push();});

// Textarea direct input
tab.addEventListener('click',function(){
  var txt=ta.value.trim();
  if(!txt){toastMsg('Nhập prompt trước',true);return;}
  var parsed=parse(txt);
  if(!parsed.length){toastMsg('Không có dòng hợp lệ',true);return;}
  // Append (không replace) vào danh sách hiện tại
  var seen={};
  prompts.forEach(function(p){seen[p.uuid]=true;});
  parsed.forEach(function(p){if(!seen[p.uuid])prompts.push(p);});
  ta.value='';
  render();renderStat('idle');
  var nv=parsed.filter(function(x){return x.type==='video';}).length;
  var ni=parsed.filter(function(x){return x.type==='image';}).length;
  toastMsg('✓ +'+parsed.length+' prompt (📹'+nv+' 🖼'+ni+')');
  chrome.runtime.sendMessage({type:'UPLOAD',prompts:prompts});
});

// Start
bs.addEventListener('click',async function(){
  if(!prompts.length) return;
  push();
  // Reset pending/error jobs — KEEP per-job type (do NOT overwrite with curType)
  prompts.forEach(function(p){
    if(p.status==='error'||p.status==='pending'){
      p.status='pending'; p.progress=0;
      // Chỉ update count (global setting), giữ nguyên type/model/ratio per-job
      p.count=p.kind==='image_video'?1:curCount;
      // Nếu job chưa có type (job cũ), mới gán curType
      if(p.kind==='image_video') p.type='video';
      else if(!p.type) p.type=curType;
      if(!p.model) p.model=resolveModel(p.type,msel.value);
      if(!p.ratio) p.ratio=resolveRatio(p.type,rsel.value);
    }
  });
  await chrome.runtime.sendMessage({type:'UPLOAD',prompts:prompts});
  var r=await chrome.runtime.sendMessage({type:'START'});
  if(r&&r.ok){renderStat('running');toastMsg('🚀 Bắt đầu!');render();}
  else toastMsg(r&&r.error||'Mở Flow trước!',true,5000);
});

// Pause/Resume
bp.addEventListener('click',async function(){
  if(curStat==='paused'){await chrome.runtime.sendMessage({type:'RESUME'});renderStat('running');toastMsg('▶ Tiếp tục');}
  else{await chrome.runtime.sendMessage({type:'PAUSE'});renderStat('paused');toastMsg('⏸ Tạm dừng');}
});

// Clear
bc.addEventListener('click',async function(){
  if(!prompts.length||!confirm('Xoá toàn bộ?')) return;
  var old=prompts;
  prompts=[];
  await clearImageBlobs(old);
  chrome.runtime.sendMessage({type:'UPLOAD',prompts:[]});
  render();renderStat('idle');toastMsg('🗑️ Đã xoá');
});

// Bulk set all to Video
ba.addEventListener('click',function(){
  if(!prompts.length) return;
  prompts.forEach(function(p){
    p.type='video';
    p.model=resolveModel('video',p.model);
    p.ratio=resolveRatio('video',p.ratio);
  });
  chrome.runtime.sendMessage({type:'UPLOAD',prompts:prompts});
  render(); toastMsg('📹 Tất cả → Video');
});

// Bulk set all to Image
bb.addEventListener('click',function(){
  if(!prompts.length) return;
  var updated=0,skipped=0;
  prompts.forEach(function(p){
    if(p.kind==='image_video'){skipped++;return;}
    p.type='image';
    p.model=resolveModel('image',p.model);
    p.ratio=resolveRatio('image',p.ratio);
    updated++;
  });
  chrome.runtime.sendMessage({type:'UPLOAD',prompts:prompts});
  render(); toastMsg('🖼 '+updated+' → Image'+(skipped?' · giữ '+skipped+' IMG→VID':''));
});

// Table clicks
tb.addEventListener('click',function(e){
  // Toggle type per-job
  var tg=e.target.closest('[data-tg]');
  if(tg){
    var p=prompts.find(function(x){return x.uuid===tg.dataset.tg;});
    if(p){
      if(p.kind==='image_video'){toastMsg('Ảnh nguồn luôn tạo Video');return;}
      p.type=p.type==='video'?'image':'video';
      p.model=resolveModel(p.type,p.model);
      p.ratio=resolveRatio(p.type,p.ratio);
      chrome.runtime.sendMessage({type:'UPLOAD',prompts:prompts});
      render();
      toastMsg((p.type==='video'?'📹':'🖼')+' #'+(prompts.indexOf(p)+1));
    }
    return;
  }
  // Edit
  var ed=e.target.closest('[data-ed]');
  if(ed){openMo(ed.dataset.ed);return;}
  // Actions
  var btn=e.target.closest('[data-a]');
  if(!btn) return;
  var u=btn.dataset.u;
  if(btn.dataset.a==='edit') openMo(u);
  else if(btn.dataset.a==='retry'){
    var p2=prompts.find(function(x){return x.uuid===u;});
    if(p2){p2.status='pending';p2.progress=0;}
    chrome.runtime.sendMessage({type:'RETRY',uuid:u});
    render();toastMsg('↺ Thử lại');
  }
});

// Modal
mx.addEventListener('click',closeMo);
mc.addEventListener('click',closeMo);
ms.addEventListener('click',saveMo);
mo.addEventListener('click',function(e){if(e.target===mo)closeMo();});
document.addEventListener('keydown',function(e){if(e.key==='Escape')closeMo();});

// ═══ INIT ═══
async function init(){
  setType('video');
  try{
    var s=await chrome.runtime.sendMessage({type:'STATE'});
    if(s&&!s.error){
      syncS(s);
      if(!prompts.length){
        var all=[];
        if(s.queue) all=all.concat(s.queue);
        if(s.activeJobs){for(var u in s.activeJobs)all.push(s.activeJobs[u]);}
        if(s.completedJobs) all=all.concat(s.completedJobs);
        var seen={};
        prompts=all.filter(function(j){if(!j.uuid||seen[j.uuid])return false;seen[j.uuid]=true;return true;})
          .map(function(j){return{uuid:j.uuid,kind:j.kind,source:j.source,type:j.type||'video',originalText:j.originalText,renderText:j.renderText,status:j.status,progress:j.progress||0,model:j.model,ratio:j.ratio,count:j.count,imageRef:j.imageRef,imageName:j.imageName,imagePath:j.imagePath,imageType:j.imageType,imageSize:j.imageSize,retries:j.retries||0,errorReason:j.errorReason};});
      }
    }
    var dr=await chrome.runtime.sendMessage({type:'DRAIN'});
    if(dr&&dr.messages) dr.messages.forEach(handleMsg);
  }catch(e){console.log('[P]',e);}
  render(); renderStat(curStat); renderSlots(0);
}
init();
