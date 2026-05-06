// background.js V4.0.12 — State Manager + Dispatcher (scripting exec)
console.log('[BG] ████ Service Worker V4.0.12 SCRIPTING-EXEC Starting ████');

var DEF = {
  version:4, status:'idle',
  settings:{ outputType:'video', model:'veo_3_1_fast', ratio:'16:9', count:4, pacing:10, maxSlots:5 },
  activeSlots:0, queue:[], activeJobs:{}, completedJobs:[], pendingMsgs:[]
};

async function getS(){
  try{ var r=await chrome.storage.session.get('bs'); return r.bs||JSON.parse(JSON.stringify(DEF)); }
  catch(e){ console.error('[BG] getS error:',e); return JSON.parse(JSON.stringify(DEF)); }
}

async function setS(fn){
  var s=await getS();
  var n=fn(JSON.parse(JSON.stringify(s)));
  await chrome.storage.session.set({bs:n});
  return n;
}

var mq=Promise.resolve();
function lock(fn){ var p=mq.then(function(){return fn();}); mq=p.catch(function(){}); return p; }
function isImageVideoJob(j){return j&&j.kind==='image_video';}
function openImageDb(){return new Promise(function(resolve,reject){var rq=indexedDB.open('flowBatchCreator',1);rq.onupgradeneeded=function(){var db=rq.result;if(!db.objectStoreNames.contains('images'))db.createObjectStore('images',{keyPath:'id'});};rq.onsuccess=function(){resolve(rq.result);};rq.onerror=function(){reject(rq.error);};});}
async function getImageBlob(id){var db=await openImageDb();return new Promise(function(resolve,reject){var tx=db.transaction('images','readonly');var rq=tx.objectStore('images').get(id);rq.onsuccess=function(){db.close();resolve(rq.result&&rq.result.blob);};rq.onerror=function(){db.close();reject(rq.error);};});}
async function blobToDataUrl(blob){var buf=await blob.arrayBuffer();var bytes=new Uint8Array(buf),bin='',chunk=0x8000;for(var i=0;i<bytes.length;i+=chunk){var sub=bytes.subarray(i,i+chunk);for(var j=0;j<sub.length;j++)bin+=String.fromCharCode(sub[j]);}return 'data:'+(blob.type||'application/octet-stream')+';base64,'+btoa(bin);}
function isPermanentError(reason){return /Missing image blob|unsupported image|file too large/i.test(reason||'');}
function isRetryableError(reason){return !isPermanentError(reason)&&/403|Không thành công|Đã xảy ra lỗi|timeout|upload|disabled|network|failed|error|lỗi/i.test(reason||'');}

async function reconcile(){
  console.log('[BG] ═══ Reconciling state after SW revival ═══');
  await setS(function(s){
    var rescued=[], jobs={};
    for(var id in s.activeJobs){
      var j=s.activeJobs[id];
      if(j.status==='dispatching'){
        rescued.push(Object.assign({},j,{status:'pending'}));
        console.log('[BG] Rescued dispatching job:',id);
      } else { jobs[id]=j; }
    }
    var cnt=0; for(var u in jobs){if(jobs[u].status==='rendering')cnt++;}
    console.log('[BG] Reconcile result: rescued='+rescued.length+' rendering='+cnt+' queue='+s.queue.length);
    return Object.assign({},s,{activeJobs:jobs, queue:rescued.concat(s.queue), activeSlots:cnt});
  });
}

async function keepAlive(){
  var s=await getS();
  if(s.status==='running'||s.activeSlots>0){
    chrome.alarms.create('ka',{delayInMinutes:0.4});
    console.log('[BG] KeepAlive alarm set');
  }
}

async function findTab(){
  var t=await chrome.tabs.query({url:'https://labs.google/fx/*'});
  console.log('[BG] findTab: found',t.length,'tabs');
  return t[0]||null;
}

async function injectContentScript(tid){
  console.log('[BG] Injecting content script into tab',tid);
  await chrome.scripting.executeScript({target:{tabId:tid},files:['content.js']});
}

async function reloadTabAndWait(tid){
  console.warn('[BG] Reloading Flow tab to restore content script:',tid);
  await chrome.tabs.reload(tid);
  await new Promise(function(resolve){
    var done=false;
    var timer=setTimeout(function(){
      if(done) return;
      done=true;
      chrome.tabs.onUpdated.removeListener(listener);
      resolve();
    },15000);
    function listener(tabId,info){
      if(tabId!==tid||info.status!=='complete') return;
      if(done) return;
      done=true;
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(listener);
      resolve();
    }
    chrome.tabs.onUpdated.addListener(listener);
  });
  await new Promise(function(r){setTimeout(r,1200);});
}

function isMissingReceiverError(e){
  return /Receiving end does not exist|Could not establish connection/i.test(e&&e.message||'');
}

async function sendCS(tid,msg,retry){
  retry=retry||5;
  var reloaded=false;
  for(var i=0;i<retry;i++){
    try{
      await chrome.tabs.get(tid);
      console.log('[BG] → CS [tab '+tid+'] sending:',msg.type,msg.uuid||'');
      var resp=await chrome.tabs.sendMessage(tid,msg);
      console.log('[BG] ← CS response:',JSON.stringify(resp));
      return resp;
    }catch(e){
      console.warn('[BG] sendCS attempt '+(i+1)+'/'+retry+' failed:',e.message);
      if(isMissingReceiverError(e)){
        try{
          await injectContentScript(tid);
          await new Promise(function(r){setTimeout(r,500);});
        }catch(injErr){
          console.warn('[BG] content script inject failed:',injErr.message);
        }
        if(i>=1&&!reloaded){
          reloaded=true;
          await reloadTabAndWait(tid);
        }
      }
      if(i<retry-1) await new Promise(function(r){setTimeout(r,800*(i+1));});
      else throw e;
    }
  }
}

async function execDirect(tid,msg){
  console.warn('[BG] DIRECT EXEC fallback:',msg.uuid);
  await injectContentScript(tid);
  await new Promise(function(r){setTimeout(r,300);});
  var results=await chrome.scripting.executeScript({
    target:{tabId:tid},
    func:function(payload){
      if(typeof queueExec!=='function'){
        return {ok:0,error:'queueExec unavailable in page'};
      }
      return queueExec(payload.uuid,payload.text,payload.settings,{jobKind:payload.jobKind,image:payload.image});
    },
    args:[msg]
  });
  var first=results&&results[0]&&results[0].result;
  console.log('[BG] DIRECT EXEC response:',JSON.stringify(first));
  return first||{ok:0,error:'direct exec returned no result'};
}

async function sendExec(tid,msg){
  return await execDirect(tid,msg);
}

async function ensureContentReady(tid){
  try{
    var res=await sendCS(tid,{type:'PING'},3);
    if(res&&res.ok){
      console.log('[BG] ✓ CS preflight OK:',res.url||'');
      return true;
    }
    console.warn('[BG] ✗ CS preflight bad response:',JSON.stringify(res));
  }catch(e){
    console.warn('[BG] ✗ CS preflight failed:',e.message);
  }
  return false;
}

async function sendPanel(msg){
  try{
    await chrome.runtime.sendMessage(Object.assign({},msg,{_t:'panel'}));
    console.log('[BG] → Panel:',msg.type,msg.uuid||'');
  }catch(e){
    console.log('[BG] → Panel OFFLINE, queued:',msg.type);
    await setS(function(s){
      return Object.assign({},s,{pendingMsgs:s.pendingMsgs.concat([Object.assign({},msg,{ts:Date.now()})])});
    });
  }
}

async function dispatch(){
  return lock(async function(){
    var s=await getS();
    console.log('[BG] ═══ Dispatch check: status='+s.status+' slots='+s.activeSlots+'/'+s.settings.maxSlots+' queue='+s.queue.length+' ═══');

    if(s.status!=='running'){console.log('[BG] ✗ Not running');return;}
    if(s.activeSlots>=s.settings.maxSlots){console.log('[BG] ✗ Slots full');return;}
    var hasActiveImageVideo=false;
    for(var aid in s.activeJobs){if(isImageVideoJob(s.activeJobs[aid]))hasActiveImageVideo=true;}
    if(hasActiveImageVideo){console.log('[BG] ✗ IMG→VID active, single-lane wait');return;}
    if(!s.queue.length){
      if(s.activeSlots===0){
        console.log('[BG] ✓ Queue empty + no active → BATCH COMPLETE');
        await setS(function(x){return Object.assign({},x,{status:'idle'});});
        await sendPanel({type:'DONE'});
      } else {
        console.log('[BG] ✗ Queue empty but '+s.activeSlots+' still rendering');
      }
      return;
    }

    // Pacing: time-based (wait N seconds between dispatches)
    var rj=[];
    for(var u in s.activeJobs){if(s.activeJobs[u].status==='rendering')rj.push(s.activeJobs[u]);}
    rj.sort(function(a,b){return(b.startedAt||0)-(a.startedAt||0);});
    if(rj.length>0){
      var newestAge=Date.now()-(rj[0].startedAt||Date.now());
      var minWait=s.settings.pacing*1000; // pacing value = seconds between dispatches
      console.log('[BG] Pacing: newest job age='+Math.round(newestAge/1000)+'s minWait='+s.settings.pacing+'s');
      if(newestAge<minWait){console.log('[BG] ✗ Pacing: wait '+(s.settings.pacing-Math.round(newestAge/1000))+'s more');return;}
    }

    // Mixed mode
    var av=0;
    for(var uid in s.activeJobs){if(s.activeJobs[uid].status==='rendering'&&s.activeJobs[uid].type==='video')av++;}
    var pending=s.queue.filter(function(j){return j.status==='pending';});
    if(!pending.length){console.log('[BG] ✗ No pending jobs in queue');return;}

    var next=pending[0];
    if(isImageVideoJob(next)&&s.activeSlots>0){console.log('[BG] ✗ IMG→VID waits for empty slots');return;}
    if(av>=3){
      var img=pending.find(function(j){return j.type==='image';});
      if(img){next=img; console.log('[BG] Mixed mode: 3+ videos active, picking image job');}
    }

    var tab=await findTab();
    if(!tab){console.warn('[BG] ✗ No Flow tab found!');return;}

    // Resolve settings
    var js={
      outputType:isImageVideoJob(next)?'video':(next.type||s.settings.outputType),
      model:next.model||s.settings.model,
      ratio:next.ratio||s.settings.ratio,
      count:isImageVideoJob(next)?1:(next.count||s.settings.count)
    };
    if(js.outputType==='video'&&!['9:16','16:9'].includes(js.ratio)){
      var old=js.ratio;
      js.ratio=js.ratio==='3:4'?'9:16':'16:9';
      console.log('[BG] Ratio adjusted for video:',old,'→',js.ratio);
    }

    if(isImageVideoJob(next)&&!/^veo_/.test(js.model||'')) js.model='veo_3_1_fast';
    console.log('[BG] ▶ Dispatching job:',next.uuid,'kind='+(next.kind||'prompt'),'type='+js.outputType,'model='+js.model,'ratio='+js.ratio,'count='+js.count);

    var ready=await ensureContentReady(tab.id);
    if(!ready){
      console.warn('[BG] ✗ Flow tab content script not ready; keeping job queued');
      chrome.alarms.create('go',{delayInMinutes:0.05});
      return;
    }

    // Claim job
    var nq=s.queue.filter(function(j){return j.uuid!==next.uuid;});
    var nj=Object.assign({},s.activeJobs);
    nj[next.uuid]=Object.assign({},next,{status:'dispatching',tabId:tab.id,startedAt:Date.now()});
    await setS(function(x){return Object.assign({},x,{activeSlots:x.activeSlots+1,queue:nq,activeJobs:nj});});

    try{
      var execMsg={type:'EXEC',uuid:next.uuid,text:next.renderText,settings:js,jobKind:next.kind||'prompt'};
      if(isImageVideoJob(next)){
        var blob=await getImageBlob(next.imageRef);
        if(!blob) throw new Error('Missing image blob: '+(next.imageName||next.imageRef));
        execMsg.image={name:next.imageName||'image.png',type:next.imageType||blob.type||'image/png',size:next.imageSize||blob.size,dataUrl:await blobToDataUrl(blob)};
      }
      var resp=await sendExec(tab.id,execMsg);
      // BUG-B5 FIX: Check if content script returned ok:0 (exec failed internally)
      if(resp&&resp.ok===0){
        console.error('[BG] ✗ CS exec FAILED for',next.uuid,'reason='+resp.error);
        var retries0=(next.retries||0)+1, MAX_RETRIES0=5, finalErr=false;
        await setS(function(x){
          var j=Object.assign({},x.activeJobs); delete j[next.uuid];
          if(isRetryableError(resp.error)&&retries0<MAX_RETRIES0){
            return Object.assign({},x,{activeSlots:Math.max(0,x.activeSlots-1),activeJobs:j,queue:[Object.assign({},next,{status:'pending',progress:0,retries:retries0,errorReason:resp.error})].concat(x.queue)});
          }
          finalErr=true;
          return Object.assign({},x,{activeSlots:Math.max(0,x.activeSlots-1),activeJobs:j,completedJobs:x.completedJobs.slice(-200).concat([Object.assign({},next,{status:'error',errorReason:resp.error,retries:retries0})])});
        });
        if(finalErr) await sendPanel({type:'JOBERR',uuid:next.uuid,reason:resp.error||'CS exec failed'});
        chrome.alarms.create('go',{delayInMinutes:0.005});
      } else {
        await setS(function(x){
          var j=Object.assign({},x.activeJobs);
          if(j[next.uuid]) j[next.uuid]=Object.assign({},j[next.uuid],{status:'rendering'});
          return Object.assign({},x,{activeJobs:j});
        });
        console.log('[BG] ✓ Job dispatched successfully:',next.uuid);
      }
    }catch(e){
      if(isMissingReceiverError(e)){
        console.warn('[BG] ✗ EXEC receiver missing; requeueing without failing job:',next.uuid);
        await setS(function(x){
          var j=Object.assign({},x.activeJobs); delete j[next.uuid];
          return Object.assign({},x,{
            activeSlots:Math.max(0,x.activeSlots-1),
            activeJobs:j,
            queue:[Object.assign({},next,{status:'pending',progress:0,errorReason:e.message})].concat(x.queue)
          });
        });
        chrome.alarms.create('go',{delayInMinutes:0.05});
        return;
      }
      console.error('[BG] ✗ Dispatch FAILED:',next.uuid,e.message);
      var retries=(next.retries||0)+1;
      var MAX_RETRIES=5;
      if(retries>=MAX_RETRIES){
        console.error('[BG] ✗ Job ABANDONED after '+MAX_RETRIES+' retries:',next.uuid);
        await setS(function(x){
          var j=Object.assign({},x.activeJobs); delete j[next.uuid];
          return Object.assign({},x,{
            activeSlots:Math.max(0,x.activeSlots-1),
            activeJobs:j,
            completedJobs:x.completedJobs.slice(-200).concat([Object.assign({},next,{status:'error',errorReason:'Dispatch failed '+MAX_RETRIES+'x: '+e.message})])
          });
        });
        await sendPanel({type:'JOBERR',uuid:next.uuid,reason:'Dispatch failed '+MAX_RETRIES+'x: '+e.message});
      } else {
        console.warn('[BG] ↺ Re-queue job (retry '+retries+'/'+MAX_RETRIES+'):',next.uuid);
        await setS(function(x){
          var j=Object.assign({},x.activeJobs); delete j[next.uuid];
          return Object.assign({},x,{
            activeSlots:Math.max(0,x.activeSlots-1),
            queue:[Object.assign({},next,{status:'pending',retries:retries})].concat(x.queue),
            activeJobs:j
          });
        });
      }
    }
  });
}

// ═══ MESSAGE HANDLER ═══
chrome.runtime.onMessage.addListener(function(msg,sender,respond){
  if(msg._t==='panel') return false;
  var src=sender.tab?'CS[tab'+sender.tab.id+']':'Panel';
  console.log('[BG] ← '+src+':',msg.type,msg.uuid||'',msg.progress!==undefined?'p='+msg.progress:'');
  handleMsg(msg).then(respond).catch(function(e){
    console.error('[BG] Handler error:',e.message);
    respond({error:e.message});
  });
  return true;
});

async function handleMsg(msg){
  switch(msg.type){
    case 'UPLOAD':
      console.log('[BG] Upload:',msg.prompts?msg.prompts.length:'0','prompts');
      await setS(function(s){
        var o=Object.assign({},s,{queue:msg.prompts});
        if(s.status!=='running'&&s.status!=='paused') o.status='idle';
        return o;
      });
      return{ok:1};

    case 'SETTINGS':
      console.log('[BG] Settings update:',JSON.stringify(msg.data));
      await setS(function(s){return Object.assign({},s,{settings:Object.assign({},s.settings,msg.data)});});
      return{ok:1};

    case 'START':
      var tab=await findTab();
      if(!tab){console.error('[BG] START failed: no Flow tab');return{ok:0,error:'Mở Flow trước'};}
      console.log('[BG] ████ START ████ tab='+tab.id);
      // FIX: Clear zombie jobs từ lần chạy trước
      await setS(function(s){
        var rescued=[];
        for(var id in s.activeJobs){
          var j=s.activeJobs[id];
          if(j.status==='rendering'||j.status==='dispatching'){
            rescued.push(Object.assign({},j,{status:'pending',progress:0}));
          }
        }
        console.log('[BG] Cleaned '+rescued.length+' zombie jobs, queue='+s.queue.length);
        return Object.assign({},s,{status:'running',activeSlots:0,activeJobs:{},queue:rescued.concat(s.queue)});
      });
      await keepAlive();
      chrome.alarms.create('go',{delayInMinutes:0.02});
      return{ok:1};

    case 'PAUSE':
      console.log('[BG] ⏸ PAUSED');
      await setS(function(s){return Object.assign({},s,{status:'paused'});});
      return{ok:1};

    case 'RESUME':
      console.log('[BG] ▶ RESUMED');
      await setS(function(s){return Object.assign({},s,{status:'running'});});
      chrome.alarms.create('go',{delayInMinutes:0.005});
      return{ok:1};

    case 'STOP':
      console.log('[BG] ⏹ STOPPED — clearing all');
      await setS(function(s){return Object.assign({},s,{status:'idle',activeSlots:0,activeJobs:{},queue:[]});});
      chrome.alarms.clear('ka'); chrome.alarms.clear('go');
      return{ok:1};

    case 'RETRY':
      console.log('[BG] ↺ Retry job:',msg.uuid);
      var st=await getS(); var job=null;
      for(var i=0;i<st.completedJobs.length;i++){if(st.completedJobs[i].uuid===msg.uuid){job=st.completedJobs[i];break;}}
      if(!job) job=st.activeJobs[msg.uuid];
      if(job){
        // BUG-B9 FIX: Check not already in queue before adding
        var alreadyQ=st.queue.some(function(q){return q.uuid===msg.uuid;});
        if(!alreadyQ){
          await setS(function(s){return Object.assign({},s,{queue:[Object.assign({},job,{status:'pending',progress:0})].concat(s.queue)});});
          if((await getS()).status==='running') chrome.alarms.create('go',{delayInMinutes:0.005});
          console.log('[BG] Retry queued:',msg.uuid);
        } else { console.log('[BG] Retry: already in queue:',msg.uuid); }
      } else { console.warn('[BG] Retry: job not found:',msg.uuid); }
      return{ok:1};

    case 'STATE':
      var state=await getS();
      console.log('[BG] State requested: status='+state.status+' slots='+state.activeSlots+' queue='+state.queue.length+' completed='+state.completedJobs.length);
      return state;

    case 'DRAIN':
      var ds=await getS(); var m=ds.pendingMsgs||[];
      console.log('[BG] Drain:',m.length,'pending messages');
      await setS(function(s){return Object.assign({},s,{pendingMsgs:[]});});
      return{messages:m};

    case 'PROGRESS':
      return lock(async function(){
        var uuid=msg.uuid, p=msg.progress;
        if(p>=100){
          console.log('[BG] ✓ Job COMPLETE:',uuid);
          await setS(function(s){
            var j=s.activeJobs[uuid]; if(!j||j.status==='completed') return s;
            var jobs=Object.assign({},s.activeJobs);
            var done=Object.assign({},j,{status:'completed',completedAt:Date.now(),progress:100});
            delete jobs[uuid];
            return Object.assign({},s,{activeSlots:Math.max(0,s.activeSlots-1),activeJobs:jobs,completedJobs:s.completedJobs.slice(-200).concat([done])});
          });
          await sendPanel({type:'JOBDONE',uuid:uuid});
          // BUG-B8 FIX: Only fire alarm on job COMPLETE (not every progress update)
          // to avoid alarm being reset/overwritten by high-frequency progress messages
          chrome.alarms.create('go',{delayInMinutes:0.005});
        }else{
          await setS(function(s){
            var j=s.activeJobs[uuid]; if(!j) return s;
            var jobs=Object.assign({},s.activeJobs);
            jobs[uuid]=Object.assign({},j,{progress:p});
            return Object.assign({},s,{activeJobs:jobs});
          });
          await sendPanel({type:'PROGRESS',uuid:uuid,progress:p});
          // BUG-B8 FIX: Don't create alarm on every progress — only if no alarm pending
          // Use a named alarm that won't fire if recently set
          chrome.alarms.get('go',function(existing){
            if(!existing) chrome.alarms.create('go',{delayInMinutes:0.1});
          });
        }
        return{ok:1};
      });

    case 'ERROR':
      return lock(async function(){
        console.error('[BG] ✗ Job ERROR:',msg.uuid,'reason='+msg.reason);
        var MAX_RETRIES=5, notifyErr=null;
        await setS(function(s){
          var j=s.activeJobs[msg.uuid]; if(!j) return s;
          var jobs=Object.assign({},s.activeJobs); delete jobs[msg.uuid];
          var retries=(j.retries||0)+1;
          if(isRetryableError(msg.reason)&&retries<MAX_RETRIES){
            console.warn('[BG] ↺ Content error retry '+retries+'/'+MAX_RETRIES+':',msg.uuid);
            return Object.assign({},s,{activeSlots:Math.max(0,s.activeSlots-1),activeJobs:jobs,queue:[Object.assign({},j,{status:'pending',progress:0,retries:retries,errorReason:msg.reason})].concat(s.queue)});
          }
          notifyErr=msg.reason;
          var ej=Object.assign({},j,{status:'error',errorReason:msg.reason,retries:retries});
          return Object.assign({},s,{activeSlots:Math.max(0,s.activeSlots-1),activeJobs:jobs,completedJobs:s.completedJobs.slice(-200).concat([ej])});
        });
        if(notifyErr) await sendPanel({type:'JOBERR',uuid:msg.uuid,reason:notifyErr});
        chrome.alarms.create('go',{delayInMinutes:0.005});
        return{ok:1};
      });

    case 'ZOOM':
      var zt=await findTab();
      if(zt){await chrome.tabs.setZoom(zt.id,msg.level||0.25);console.log('[BG] Zoom set:',msg.level||0.25);}
      return{ok:1};

    default:
      console.warn('[BG] Unknown message type:',msg.type);
      return{error:'Unknown: '+msg.type};
  }
}

// ═══ ALARMS ═══
chrome.alarms.onAlarm.addListener(function(a){
  if(a.name==='ka') keepAlive();
  else if(a.name==='go') dispatch().catch(function(e){console.error('[BG] Dispatch alarm error:',e);});
});

function setPanelBehavior(){
  chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true}).catch(function(e){
    console.warn('[BG] setPanelBehavior failed:',e.message);
  });
}

// ═══ ICON CLICK ═══
chrome.action.onClicked.addListener(async function(tab){
  console.log('[BG] Icon clicked, side panel handled by Chrome for tab:',tab.id);
  try{
    await chrome.sidePanel.setOptions({tabId:tab.id,path:'panel/panel.html',enabled:true});
  }catch(e){
    console.warn('[BG] setOptions failed:',e.message);
  }
});

// ═══ LIFECYCLE ═══
chrome.runtime.onInstalled.addListener(function(){console.log('[BG] onInstalled');setPanelBehavior();reconcile();});
chrome.runtime.onStartup.addListener(function(){console.log('[BG] onStartup');setPanelBehavior();reconcile();});
setPanelBehavior();

console.log('[BG] ████ Service Worker V4.0.12 SCRIPTING-EXEC Ready ████');
