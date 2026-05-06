// content.js V7.12 — FIX: serialize exec, waitPillBtn, retry pill
console.log('[CS] ████ V7.12 ████', location.href);

var tick = function () { return new Promise(function (r) { queueMicrotask(r); }); };
var delay = function (ms) { return new Promise(function (r) { setTimeout(r, Math.max(80, ms + (Math.random() - 0.5) * ms * 0.3)); }); };

function vis(el) {
  if (!el) return false;
  var r = el.getBoundingClientRect(), cs = getComputedStyle(el);
  return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && cs.opacity !== '0';
}

function disabled(el) {
  if (!el) return true;
  var control = el.closest && el.closest('button,[role="button"],[aria-disabled],[disabled]');
  control = control || el;
  return control.disabled === true ||
    control.hasAttribute('disabled') ||
    control.getAttribute('aria-disabled') === 'true';
}

function actionable(el) {
  return !!(el && vis(el) && !disabled(el));
}

function lowest(els) {
  return (els || []).sort(function (a, b) {
    return b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom;
  })[0] || null;
}

// ═══ CLICK: ALWAYS use full pointer chain (Flow React rejects native .click()) ═══
async function click(el) {
  if (!el) throw new Error('click:null');
  if (el.tagName !== 'BUTTON' && !el.getAttribute('role')) {
    var p = el.closest('button,[role="tab"],[role="option"],[role="menuitem"]');
    if (p && vis(p)) el = p;
  }
  if (!vis(el) || disabled(el)) throw new Error('click:disabled');
  console.log('[CS] CLICK', el.tagName, '"' + el.textContent.trim().slice(0, 35) + '"');
  el.scrollIntoView({ behavior: 'instant', block: 'center' }); await tick();

  // ALWAYS synthClick — native .click() doesn't trigger React state changes on Flow
  var r = el.getBoundingClientRect();
  var x = r.left + r.width / 2 + (Math.random() - 0.5) * 3;
  var y = r.top + r.height / 2 + (Math.random() - 0.5) * 3;
  var o = { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, pointerId: 1 };
  el.dispatchEvent(new PointerEvent('pointerover', o));
  el.dispatchEvent(new MouseEvent('mouseover', o));
  el.dispatchEvent(new PointerEvent('pointerdown', Object.assign({}, o, { buttons: 1 })));
  el.dispatchEvent(new MouseEvent('mousedown', Object.assign({}, o, { buttons: 1 })));
  await tick();
  el.dispatchEvent(new PointerEvent('pointerup', o));
  el.dispatchEvent(new MouseEvent('mouseup', o));
  el.dispatchEvent(new MouseEvent('click', o));
  await tick();
}


// ═══ SLATE TYPE: proper clear + insert ═══
async function typeSlate(el, text) {
  if (!el) throw new Error('typeSlate:null');
  console.log('[CS] TYPE len=' + text.length);

  el.focus(); await delay(200);

  // Check if placeholder is visible (Slate placeholder = data-slate-placeholder)
  var ph = el.querySelector('[data-slate-placeholder]');
  var hasPlaceholder = ph && vis(ph);
  console.log('[CS] placeholder visible=' + hasPlaceholder);

  if (hasPlaceholder) {
    // Editor is empty, placeholder shown — just click then type
    el.click(); await delay(150);
    // Place caret at start
    var sel = window.getSelection();
    var textNode = el.querySelector('[data-slate-node="text"]');
    if (textNode) {
      var leaf = textNode.querySelector('[data-slate-leaf]');
      var target = leaf || textNode;
      var zeroNode = target.firstChild || target;
      var rng = document.createRange();
      rng.setStart(zeroNode, 0);
      rng.collapse(true);
      sel.removeAllRanges();
      sel.addRange(rng);
      await tick();
    }
  } else {
    // Editor has content — select all via Ctrl+A then replace
    el.focus(); await delay(100);
    el.click(); await delay(100);
    // Ctrl+A keyboard event
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', code: 'KeyA', ctrlKey: true, bubbles: true, cancelable: true }));
    await tick();
    // Also use Selection API as backup
    var sel2 = window.getSelection();
    var rng2 = document.createRange();
    rng2.selectNodeContents(el);
    sel2.removeAllRanges();
    sel2.addRange(rng2);
    await delay(100);
  }

  // Insert text via beforeinput + insertText (Slate listens to this)
  var dt = new DataTransfer();
  dt.setData('text/plain', text);
  el.dispatchEvent(new InputEvent('beforeinput', {
    bubbles: true, cancelable: true, inputType: 'insertText', data: text, dataTransfer: dt
  }));
  await tick();

  // Also try execCommand insertText as backup
  document.execCommand('insertText', false, text);
  await tick();

  // Fire input event for React onChange
  el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }));
  await delay(300);

  // Verify content
  var content = el.textContent || '';
  console.log('[CS] After type: "' + content.slice(0, 60) + '" len=' + content.length);

  // If placeholder still visible or text not inserted, try paste approach
  var ph2 = el.querySelector('[data-slate-placeholder]');
  if ((ph2 && vis(ph2)) || content.indexOf(text.slice(0, 20)) < 0) {
    console.log('[CS] ⚠ Text not detected, trying paste approach');
    await typeSlateViaPaste(el, text);
  }
}

// Fallback: simulate paste event
async function typeSlateViaPaste(el, text) {
  el.focus(); await delay(100);
  el.click(); await delay(100);

  var dt = new DataTransfer();
  dt.setData('text/plain', text);
  el.dispatchEvent(new ClipboardEvent('paste', {
    bubbles: true, cancelable: true, clipboardData: dt
  }));
  await delay(300);

  // Check again
  var content = el.textContent || '';
  console.log('[CS] After paste: "' + content.slice(0, 60) + '" len=' + content.length);

  if (content.indexOf(text.slice(0, 20)) < 0) {
    // Last resort: directly manipulate text node + trigger React reconciliation
    console.log('[CS] ⚠ Last resort: direct DOM + React trigger');
    var leaf = el.querySelector('[data-slate-leaf]');
    if (leaf) {
      var tn = leaf.querySelector('[data-slate-string]') || leaf.firstChild;
      if (tn && tn.nodeType === 3) {
        tn.textContent = text;
      } else {
        var newTn = document.createTextNode(text);
        leaf.textContent = '';
        leaf.appendChild(newTn);
      }
      // Trigger Slate's mutation observer
      el.dispatchEvent(new Event('input', { bubbles: true }));
      await delay(200);
    }
  }
}

// ═══ WAIT with timeout ═══
async function wait(fns, ms, lbl) {
  ms = ms || 10000; lbl = lbl || '?';
  var end = Date.now() + ms;
  while (Date.now() < end) {
    for (var i = 0; i < fns.length; i++) {
      try {
        var el = typeof fns[i] === 'function' ? fns[i]() : document.querySelector(fns[i]);
        if (el && vis(el)) return el;
      } catch (e) { }
    }
    await new Promise(function (r) { setTimeout(r, 250); });
  }
  throw new Error('timeout:' + lbl);
}

function findPromptEditor() {
  var candidates = [].slice.call(document.querySelectorAll(
    '[data-slate-editor="true"][contenteditable="true"], [contenteditable="true"][role="textbox"], textarea'
  )).filter(vis);
  if (!candidates.length) return null;

  var withPlaceholder = candidates.filter(function (el) {
    var ph = el.querySelector && el.querySelector('[data-slate-placeholder]');
    return ph && vis(ph);
  });
  return lowest(withPlaceholder.length ? withPlaceholder : candidates);
}

async function waitPromptEditor(timeoutMs) {
  timeoutMs = timeoutMs || 8000;
  var end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    var ed = findPromptEditor();
    if (ed && actionable(ed) && !ed.closest('[aria-busy="true"]')) return ed;
    await new Promise(function (r) { setTimeout(r, 250); });
  }
  throw new Error('Prompt field is not ready');
}

// ═══ BOTTOM ELEMENTS + SMALLEST HELPER ═══
function bottomEls() {
  var h = window.innerHeight;
  return [].slice.call(document.querySelectorAll('*')).filter(function (el) {
    return el.getBoundingClientRect().top > h * 0.3 && vis(el);
  });
}
function smallest(els, filter, label) {
  var best = null, bestA = Infinity;
  for (var i = 0; i < els.length; i++) {
    if (!filter(els[i])) continue;
    var rect = els[i].getBoundingClientRect();
    var a = rect.width * rect.height;
    if (a < bestA) { bestA = a; best = els[i]; }
  }
  if (best) console.log('[CS] ✓', label + ':', best.tagName, '"' + best.textContent.trim().slice(0, 30) + '"');
  else console.warn('[CS] ✗', label + ': NOT FOUND');
  return best;
}

// ═══ PILL BUTTON ═══
function pillBtn() {
  console.log('[CS] 🔍 pill');
  // Search ALL visible buttons (not just bottom 70%) for robustness
  var allBtns = [].slice.call(document.querySelectorAll('button')).filter(function(el){ return vis(el); });

  // Strategy 1: xN / ×N pattern (most reliable)
  var pill = allBtns.find(function (b) { return /x\d|×\d/.test(b.textContent || ''); });
  if (pill) { console.log('[CS] ✓ pill(xN):', '"' + pill.textContent.trim().slice(0, 40) + '"'); return pill; }

  // Strategy 2: model name in button near bottom half of screen
  var h = window.innerHeight;
  pill = allBtns.find(function (b) {
    var r = b.getBoundingClientRect();
    if (r.top < h * 0.3) return false; // must be in bottom 70%
    var t = b.textContent.trim();
    return t.length < 60 && /Imagen|Veo|Banana/i.test(t);
  });
  if (pill) { console.log('[CS] ✓ pill(model):', '"' + pill.textContent.trim().slice(0, 40) + '"'); return pill; }

  // Strategy 3: Video/Hình keyword near bottom (broader)
  pill = allBtns.find(function (b) {
    var r = b.getBoundingClientRect();
    if (r.top < h * 0.5) return false;
    var t = b.textContent.trim();
    return t.length < 50 && /Video|Hình/i.test(t) && !/checkbox|radio/i.test(b.type||'');
  });
  if (pill) console.log('[CS] ✓ pill(type):', '"' + pill.textContent.trim().slice(0, 40) + '"');
  else console.warn('[CS] ✗ pill NOT FOUND');
  return pill;
}

// ═══ WAIT FOR PILL (retry + ESC to close stray popups) ═══
async function waitPillBtn(timeoutMs) {
  timeoutMs = timeoutMs || 8000;
  var end = Date.now() + timeoutMs;
  var tries = 0;
  while (Date.now() < end) {
    var p = pillBtn();
    if (p) return p;
    tries++;
    // After 2 failed attempts, try ESC to close any blocking popup
    if (tries === 2) {
      console.log('[CS] 🔧 pill retry: ESC to close popup...');
      await esc();
      await delay(500);
    }
    await new Promise(function(r){ setTimeout(r, 500); });
  }
  throw new Error('NO PILL (timeout ' + Math.round(timeoutMs/1000) + 's)');
}

// ═══ PARSE PILL TEXT to extract current settings ═══
// Pill text examples: "Videocrop_16_9x4", "Imagecrop_16_9x4", "Videocrop_9_16x2"
function parsePillText(pillText) {
  if (!pillText) return null;
  var t = pillText.trim();
  console.log('[CS] parsePill raw="' + t + '"');

  var result = { type: null, ratio: null, count: null, modelLabel: null };

  // Detect type: "Video" or "Image"/"Hình"
  if (/Video/i.test(t)) result.type = 'video';
  else if (/Image|Hình|Imagen/i.test(t)) result.type = 'image';

  if (/Nano\s*Banana\s*Pro/i.test(t)) result.modelLabel = 'Nano Banana Pro';
  else if (/Nano\s*Banana\s*2/i.test(t)) result.modelLabel = 'Nano Banana 2';
  else if (/Imagen\s*4/i.test(t)) result.modelLabel = 'Imagen 4';
  else if (/Veo\s*3\.?1.*Quality/i.test(t)) result.modelLabel = 'Veo 3.1 - Quality';
  else if (/Veo\s*3\.?1.*Fast/i.test(t)) result.modelLabel = /Lower|LP/i.test(t) ? 'Veo 3.1 - Fast [Lower Priority]' : 'Veo 3.1 - Fast';

  // Detect ratio: "crop_16_9" → "16:9", "crop_9_16" → "9:16", "crop_3_4" → "3:4"
  var rm = t.match(/(\d+)[_:](\d+)/);
  if (rm) result.ratio = rm[1] + ':' + rm[2];

  // Detect count: "x4" or "×4"
  var cm = t.match(/[x×](\d+)/);
  if (cm) result.count = parseInt(cm[1]);

  console.log('[CS] parsePill result:', JSON.stringify(result));
  return result;
}

// ═══ CHECK if current pill settings match desired ═══
function pillSettingsMatch(pillText, settings) {
  var current = parsePillText(pillText);
  if (!current) return false;

  var cfg = MODELS[settings.model];
  var desiredType = cfg ? cfg.tab : (settings.outputType || 'video');
  var desiredRatio = settings.ratio || '16:9';
  var desiredCount = parseInt(settings.count) || 4;

  var typeMatch = current.type === desiredType;
  var ratioMatch = current.ratio === desiredRatio;
  var countMatch = current.count === desiredCount;

  var modelKey = cfg ? cfg.label : settings.model;
  var lastModelInCache = lastCfg ? lastCfg.split('|')[1] : null;
  var modelMatch = current.modelLabel ? current.modelLabel === modelKey : lastModelInCache === modelKey;

  console.log('[CS] pillMatch: type=' + typeMatch + '(' + current.type + '/' + desiredType + ') ratio=' + ratioMatch + ' count=' + countMatch + ' model=' + modelMatch + '(' + (current.modelLabel || lastModelInCache) + '/' + modelKey + ')');

  return typeMatch && ratioMatch && countMatch && modelMatch;
}

// ═══ GEN BUTTON: find enabled OR disabled ═══
function genBtn(allowDisabled) {
  var btns = bottomEls().filter(function (el) {
    return el.tagName === 'BUTTON' && (allowDisabled || actionable(el));
  });
  var found = btns.find(function (b) {
    var t = b.textContent || '';
    return /arrow_forward|send/i.test(t);
  });
  if (found) return found;
  found = btns.find(function (b) {
    return parseInt(getComputedStyle(b).borderRadius) >= 16 && b.querySelector('svg,i');
  });
  return found;
}

// ═══ TAB / SUBTAB / RATIO / COUNT / MODEL ═══
function tabBtn(type) {
  console.log('[CS] 🔍 tab:' + type);
  var wanted = type === 'image' ? /hinh anh|image/ : /video/;
  var roleTabs = [].slice.call(document.querySelectorAll(
    '[role="tab"],button,[aria-selected]'
  )).filter(function (el) {
    if (!actionable(el)) return false;
    var r = el.getBoundingClientRect();
    if (r.top < window.innerHeight * 0.2) return false;
    if (r.width < 20 || r.width > 300 || r.height < 12 || r.height > 80) return false;
    var t = normText((el.textContent || '') + ' ' + (el.getAttribute('aria-label') || ''));
    if (/x\d|×\d/.test(t)) return false;
    return wanted.test(t);
  });
  if (roleTabs.length) {
    var picked = lowest(roleTabs);
    console.log('[CS] ✓ tab(role):', '"' + picked.textContent.trim().slice(0, 30) + '"');
    return picked;
  }

  return smallest(bottomEls(), function (el) {
    if (el.tagName === 'INPUT') return false;
    var t = normText((el.textContent || '') + ' ' + (el.getAttribute('aria-label') || ''));
    if (/x\d|×\d/.test(t)) return false;
    if (el.querySelector && el.querySelector('input')) return false;
    if (t.length > 40) return false;
    var rect = el.getBoundingClientRect();
    if (rect.width < 20 || rect.width > 250 || rect.height < 12 || rect.height > 70) return false;
    return wanted.test(t);
  }, 'tab-' + type);
}

function subTab(name) {
  console.log('[CS] 🔍 sub:' + name);
  var keyword = name === 'ingredients' ? 'Thành phần' : 'Khung hình';
  return smallest(bottomEls(), function (el) {
    var t = el.textContent.trim();
    if (t.length > 40 || el.children.length > 5) return false;
    var rect = el.getBoundingClientRect();
    if (rect.width < 20 || rect.width > 200 || rect.height < 10 || rect.height > 50) return false;
    return t.indexOf(keyword) >= 0;
  }, 'sub-' + name);
}

function ratioBtn(r) {
  console.log('[CS] 🔍 ratio:' + r);
  var wantedCtrl = {
    '16:9': /(^|[-_])LANDSCAPE($|[-_])/i,
    '4:3': /LANDSCAPE_4_3/i,
    '1:1': /SQUARE/i,
    '3:4': /PORTRAIT_3_4/i,
    '9:16': /(^|[-_])PORTRAIT($|[-_])/i
  }[r];
  var tabs = [].slice.call(document.querySelectorAll('[role="tab"][data-radix-collection-item], [role="tab"]'));
  var byRole = tabs.find(function (el) {
    if (!actionable(el)) return false;
    var ctrl = el.getAttribute('aria-controls') || el.id || '';
    if (wantedCtrl && wantedCtrl.test(ctrl)) return true;
    var icon = el.querySelector && el.querySelector('.google-symbols');
    var iconText = icon ? icon.textContent.trim() : '';
    if (r === '16:9' && iconText === 'crop_16_9') return true;
    if (r === '4:3' && iconText === 'crop_landscape') return true;
    if (r === '1:1' && iconText === 'crop_square') return true;
    if (r === '3:4' && iconText === 'crop_portrait') return true;
    if (r === '9:16' && iconText === 'crop_9_16') return true;
    var clone = el.cloneNode(true);
    clone.querySelectorAll && clone.querySelectorAll('.google-symbols,i,svg').forEach(function (n) { n.remove(); });
    var t = cleanText(clone.textContent);
    return t === r;
  });
  if (byRole) { console.log('[CS] ✓ ratio(role):', '"' + byRole.textContent.trim().slice(0, 20) + '"'); return byRole; }
  return smallest(bottomEls(), function (el) {
    var clone = el.cloneNode(true);
    clone.querySelectorAll && clone.querySelectorAll('.google-symbols,i,svg').forEach(function (n) { n.remove(); });
    var t = cleanText(clone.textContent);
    if (t.length > 15 || el.children.length > 4) return false;
    var rect = el.getBoundingClientRect();
    if (rect.width < 15 || rect.width > 120 || rect.height < 10 || rect.height > 60) return false;
    return t === r;
  }, 'ratio-' + r);
}

function countBtn(c) {
  c = parseInt(c) || 4;
  var target = 'x' + c;
  console.log('[CS] 🔍 cnt:' + target);
  var tabs = [].slice.call(document.querySelectorAll('[role="tab"][data-radix-collection-item], [role="tab"]'));
  var byRole = tabs.find(function (el) {
    if (!actionable(el)) return false;
    var ctrl = (el.getAttribute('aria-controls') || '') + ' ' + (el.id || '');
    if (new RegExp('[-:]' + c + '$|content-' + c + '\\b|trigger-' + c + '\\b').test(ctrl)) return true;
    var t = cleanText(el.textContent).toLowerCase();
    if (c === 1 && t === '1x') return true;
    return t === target;
  });
  if (byRole) { console.log('[CS] ✓ cnt(role):', '"' + byRole.textContent.trim().slice(0, 12) + '"'); return byRole; }
  return smallest(bottomEls(), function (el) {
    var t = cleanText(el.textContent).toLowerCase();
    if (t.length > 8 || el.children.length > 3) return false;
    var rect = el.getBoundingClientRect();
    if (rect.width < 15 || rect.width > 70 || rect.height < 10 || rect.height > 60) return false;
    return (c === 1 && t === '1x') || t === target;
  }, 'cnt-' + target);
}

function modelDrop() {
  console.log('[CS] 🔍 modelDD');
  var labels = modelLabelsRe();
  var candidates = [].slice.call(document.querySelectorAll(
    'button,[role="combobox"],[aria-haspopup="listbox"],[aria-haspopup="menu"]'
  )).filter(function (el) {
    if (!actionable(el)) return false;
    var r = el.getBoundingClientRect();
    if (r.top < window.innerHeight * 0.25) return false;
    if (r.width < 70 || r.width > 420 || r.height < 24 || r.height > 80) return false;
    var t = cleanText(el.textContent);
    var aria = (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('aria-controls') || '');
    if (isComposerPillText(t)) return false;
    return modelLabelFromText(t) || (/model|mô hình/i.test(aria) && !isComposerPillText(t));
  });

  var byModelText = candidates.find(function (el) {
    return Boolean(modelLabelFromText(el.textContent));
  });
  if (byModelText) {
    console.log('[CS] ✓ modelDD(role):', '"' + byModelText.textContent.trim().slice(0, 40) + '"');
    return byModelText;
  }

  return smallest(candidates, function () { return true; }, 'modelDD');
}

function modelOpt(label) {
  console.log('[CS] 🔍 opt:' + label);
  var labelNorm = normText(label);
  var openMenuItems = [].slice.call(document.querySelectorAll(
    '[data-radix-menu-content][data-state="open"] [role="menuitem"][data-radix-collection-item], [role="menu"][data-state="open"] [role="menuitem"][data-radix-collection-item]'
  )).filter(function (el) {
    return vis(el) && normText(el.textContent).indexOf(labelNorm) >= 0;
  });
  if (openMenuItems.length) {
    var menuItem = openMenuItems.find(function (el) { return normText(el.textContent) === labelNorm; }) || openMenuItems[0];
    console.log('[CS] ✓ opt(radix-menuitem):', '"' + menuItem.textContent.trim().slice(0, 45) + '"');
    return menuItem;
  }

  var roleItems = [].slice.call(document.querySelectorAll(
    '[role="option"],[role="menuitem"],[cmdk-item],[data-radix-collection-item],[data-value],button,[role="button"]'
  )).filter(function (el) {
    if (!vis(el)) return false;
    var t = normText(el.textContent);
    if (t.indexOf(labelNorm) < 0) return false;
    var rect = el.getBoundingClientRect();
    if (rect.height < 12 || rect.height > 100 || rect.width < 60) return false;
    if (t.length > labelNorm.length + 60) return false;
    return true;
  });

  var exact = roleItems.find(function (el) {
    return normText(el.textContent) === labelNorm;
  });
  var picked = exact || roleItems[0] || null;
  if (!picked) {
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        return normText(n.textContent).indexOf(labelNorm) >= 0
          ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      }
    });
    while (walker.nextNode()) {
      var el = walker.currentNode.parentElement;
      while (el && el !== document.body) {
        if (vis(el)) {
          var r = el.getBoundingClientRect();
          if (r.width >= 60 && r.height >= 12 && r.height <= 100) {
            picked = el;
            break;
          }
        }
        el = el.parentElement;
      }
      if (picked) break;
    }
  }
  if (picked) {
    var clickable = picked.closest('button,[role="option"],[role="menuitem"],[cmdk-item],[data-radix-collection-item],[data-value],[role="button"]') || picked;
    console.log('[CS] ✓ opt:', '"' + clickable.textContent.trim().slice(0, 45) + '"');
    return clickable;
  }
  console.warn('[CS] ✗ opt NOT FOUND:', label);
  return null;
}

async function clickSelectOption(el) {
  if (!el) throw new Error('clickSelectOption:null');
  el.scrollIntoView({ behavior: 'instant', block: 'center' });
  await tick();
  var menuItem = el.closest && el.closest('[role="menuitem"][data-radix-collection-item]');
  var innerButton = (menuItem || el).querySelector && (menuItem || el).querySelector('button');
  var primary = menuItem || el;
  var clickable = innerButton || el;
  var r = primary.getBoundingClientRect();
  var x = r.left + Math.min(Math.max(r.width / 2, 12), Math.max(12, r.width - 12));
  var y = r.top + Math.min(Math.max(r.height / 2, 8), Math.max(8, r.height - 8));
  var topEl = document.elementFromPoint(x, y);
  var target = (topEl && topEl.closest && topEl.closest('button,[role="option"],[role="menuitem"],[cmdk-item],[data-radix-collection-item],[data-value],[role="button"]')) || clickable;
  console.log('[CS] SELECT OPT click target:', target.tagName, '"' + target.textContent.trim().slice(0, 45) + '"');
  primary.focus && primary.focus();
  clickable.focus && clickable.focus();
  await tick();
  var common = {
    bubbles: true,
    cancelable: true,
    composed: true,
    view: window,
    clientX: x,
    clientY: y,
    button: 0,
    pointerId: 1,
    pointerType: 'mouse'
  };
  var targets = [primary];
  if (clickable !== primary) targets.push(clickable);
  if (target !== primary && target !== clickable) targets.push(target);
  for (var ti = 0; ti < targets.length; ti++) {
    var t = targets[ti];
    t.dispatchEvent(new PointerEvent('pointerover', common));
    t.dispatchEvent(new MouseEvent('mouseover', common));
    t.dispatchEvent(new PointerEvent('pointermove', common));
    t.dispatchEvent(new MouseEvent('mousemove', common));
    t.dispatchEvent(new PointerEvent('pointerdown', Object.assign({}, common, { buttons: 1 })));
    t.dispatchEvent(new MouseEvent('mousedown', Object.assign({}, common, { buttons: 1 })));
    await delay(60);
    t.dispatchEvent(new PointerEvent('pointerup', common));
    t.dispatchEvent(new MouseEvent('mouseup', common));
    t.dispatchEvent(new MouseEvent('click', common));
    try { t.click(); } catch(e) {}
    await delay(80);
  }
  await delay(250);
  if (document.activeElement === primary || primary.getAttribute('data-highlighted') != null) {
    primary.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
    primary.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
  }
  await delay(450);
}

var MODELS = {
  'nano_banana_pro': { tab: 'image', label: 'Nano Banana Pro' },
  'nano_banana_2': { tab: 'image', label: 'Nano Banana 2' },
  'imagen_4': { tab: 'image', label: 'Imagen 4' },
  'veo_3_1_fast': { tab: 'video', label: 'Veo 3.1 - Fast' },
  'veo_3_1_fast_lp': { tab: 'video', label: 'Veo 3.1 - Fast [Lower Priority]' },
  'veo_3_1_quality': { tab: 'video', label: 'Veo 3.1 - Quality' },
};

function cleanText(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}

function normText(s) {
  return cleanText(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function modelLabelsRe() {
  return /Nano Banana Pro|Nano Banana 2|Imagen 4|Veo 3\.1|Veo|Imagen|Banana/i;
}

function modelLabelFromText(text) {
  var t = cleanText(text);
  if (isComposerPillText(t)) return null;
  if (/Nano\s*Banana\s*Pro/i.test(t)) return 'Nano Banana Pro';
  if (/Nano\s*Banana\s*2/i.test(t)) return 'Nano Banana 2';
  if (/^Imagen\s*4$/i.test(t) || /(^|\s)Imagen\s*4($|\s)/i.test(t)) return 'Imagen 4';
  if (/Veo\s*3\.?1.*Quality/i.test(t)) return 'Veo 3.1 - Quality';
  if (/Veo\s*3\.?1.*Fast/i.test(t)) return /Lower|LP/i.test(t) ? 'Veo 3.1 - Fast [Lower Priority]' : 'Veo 3.1 - Fast';
  return null;
}

function isComposerPillText(text) {
  var t = String(text || '');
  return /crop_|crop\s|[x×]\d|\d+:\d+/.test(t);
}

function popupShowsModel(label) {
  return [].slice.call(document.querySelectorAll('button,[role="combobox"],[aria-haspopup="listbox"],[aria-haspopup="menu"]'))
    .some(function (el) {
      return vis(el) && modelLabelFromText(el.textContent) === label;
    });
}

async function esc() {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await delay(300);
}

// ═══ APPLY SETTINGS: skip popup if pill already matches ═══
var lastCfg = null;

async function applySettings(settings) {
  var cfg = MODELS[settings.model];
  if (!cfg) cfg = { tab: settings.outputType || 'video', label: settings.model };
  var cnt = parseInt(settings.count) || 4;
  var key = cfg.tab + '|' + cfg.label + '|' + settings.ratio + '|' + cnt;

  console.log('[CS] ═══ SETTINGS: tab=' + cfg.tab + ' model="' + cfg.label + '" ratio=' + settings.ratio + ' cnt=' + cnt + ' ═══');
  if (lastCfg === key) { console.log('[CS] CACHED'); return; }

  // Step 0: Wait for pill (retry + auto-ESC if popup blocking)
  console.log('[CS] --- STEP 0: WAIT PILL ---');
  var pill = await waitPillBtn(8000);

  var pillText = pill.textContent.trim();
  if (pillSettingsMatch(pillText, settings)) {
    console.log('[CS] ✓ PILL MATCH — skipping popup');
    lastCfg = key;
    return;
  }

  console.log('[CS] ✗ PILL MISMATCH — need to open popup');

  // Step 1: Open pill popup
  console.log('[CS] --- STEP 1: PILL CLICK ---');
  await click(pill);
  await delay(1500);

  // Check if popup opened
  var popupOpened = tabBtn(cfg.tab) || tabBtn(cfg.tab === 'video' ? 'image' : 'video');
  if (!popupOpened) {
    console.log('[CS] ⚠ Popup not opened, retrying...');
    await click(pill);
    await delay(2000);
    popupOpened = tabBtn(cfg.tab) || tabBtn(cfg.tab === 'video' ? 'image' : 'video');
    if (!popupOpened) {
      console.log('[CS] ⚠ Still no popup, trying Enter key');
      pill.focus(); await delay(100);
      pill.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
      pill.dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
      await delay(1500);
    }
  }

  // Dump popup contents
  var texts = [];
  bottomEls().forEach(function (el) {
    if (el.children.length > 4) return;
    var t = el.textContent.trim();
    if (t.length > 0 && t.length < 40) texts.push(el.tagName + ': "' + t + '"');
  });
  var uniq = []; var seen = {};
  texts.forEach(function (t) { if (!seen[t]) { seen[t] = 1; uniq.push(t); } });
  console.log('[CS] POPUP:', uniq.slice(0, 25).join(' | '));

  // Step 2: Tab
  console.log('[CS] --- STEP 2: TAB ---');
  var tb = tabBtn(cfg.tab);
  if (tb) { await click(tb); await delay(800); }

  // Step 3: Ratio
  console.log('[CS] --- STEP 3: RATIO ---');
  try {
    var rb = await wait([function () { return ratioBtn(settings.ratio); }], 3000, 'ratio');
    if (rb) await click(rb);
    await delay(300);
  } catch (e) { console.warn('[CS] ⚠ ratio:', e.message); }

  // Step 4: Count
  console.log('[CS] --- STEP 4: COUNT ---');
  var cb = countBtn(cnt);
  if (cb) { await click(cb); await delay(300); }

  // Step 5: Model
  console.log('[CS] --- STEP 5: MODEL ---');
  try {
    if (!popupShowsModel(cfg.label)) {
      var md = modelDrop();
      if (!md) {
        console.warn('[CS] ⚠ model dropdown not found; continuing with current Flow model');
      } else {
        await click(md); await delay(900);
        var mo = modelOpt(cfg.label);
        if (!mo) {
          console.warn('[CS] ⚠ model option not found:', cfg.label, 'continuing with current Flow model');
        } else {
          await clickSelectOption(mo); await delay(800);
          if (!popupShowsModel(cfg.label)) {
            console.warn('[CS] ⚠ model selection not visibly confirmed:', cfg.label);
          }
        }
      }
    } else {
      console.log('[CS] ✓ model already selected:', cfg.label);
    }
  } catch (e) {
    console.warn('[CS] ⚠ model selection failed:', e.message, 'continuing');
  }

  // Step 6: Sub-tab (video → "Thành phần")
  if (cfg.tab === 'video') {
    console.log('[CS] --- STEP 6: SUBTAB ---');
    await delay(300);
    var st = subTab('ingredients');
    if (st) { await click(st); await delay(500); }
  }

  lastCfg = key;
  console.log('[CS] ═══ SETTINGS OK ═══');
}

// ═══ IMAGE SOURCE UPLOAD (IMG→VID) ═══
function dataUrlToFile(dataUrl,name,type){var parts=dataUrl.split(','),mime=(parts[0].match(/:(.*?);/)||[])[1]||type||'image/png';var bin=atob(parts[1]||''),len=bin.length,arr=new Uint8Array(len);for(var i=0;i<len;i++)arr[i]=bin.charCodeAt(i);return new File([arr],name||'image.png',{type:mime});}
function composerRoot(){var ed=document.querySelector('[data-slate-editor="true"]');return ed?(ed.closest('form')||ed.closest('[role="textbox"]')||ed.parentElement):document.body;}
function findFileInput(){var inputs=[].slice.call(document.querySelectorAll('input[type="file"]'));return inputs.find(function(i){var a=(i.accept||'').toLowerCase();return !a||/image|png|jpg|jpeg|webp/.test(a);})||inputs[0];}
function findImageUploadButton(){return smallest(bottomEls(),function(el){var t=((el.textContent||'')+' '+(el.getAttribute('aria-label')||'')).trim();if(el.tagName==='INPUT')return false;if(t.length>80)return false;return /upload|tải|ảnh|image|photo|media|thành phần|add|\+/i.test(t)&&!/Video|Hình ảnh|Tạo|arrow_forward/i.test(t);},'img-upload');}
async function clearAttachedImages(){var root=composerRoot();var btns=[].slice.call(root.querySelectorAll('button,[role="button"]')).filter(function(b){var t=((b.textContent||'')+' '+(b.getAttribute('aria-label')||'')).trim();return vis(b)&&/close|remove|delete|clear|xóa|xoá|cancel|✕|×/i.test(t);});for(var i=0;i<Math.min(btns.length,3);i++){await click(btns[i]);await delay(250);}}
function countComposerImages(){var root=composerRoot();return [].slice.call(root.querySelectorAll('img')).filter(function(img){return vis(img)&&(img.naturalWidth||img.offsetWidth)>20&&(img.naturalHeight||img.offsetHeight)>20;}).length;}
async function waitImageAttached(base,timeoutMs){timeoutMs=timeoutMs||10000;var end=Date.now()+timeoutMs;while(Date.now()<end){if(countComposerImages()>base)return true;var txt=(composerRoot().textContent||'');if(/\.png|\.jpe?g|\.webp/i.test(txt))return true;await delay(300);}throw new Error('image upload timeout');}
async function uploadSourceImage(image){if(!image||!image.dataUrl)throw new Error('missing image payload');console.log('[CS] --- UPLOAD SOURCE IMAGE ---',image.name,image.size);await clearAttachedImages();var base=countComposerImages();var input=findFileInput();if(!input){var b=findImageUploadButton();if(b){await click(b);await delay(800);input=findFileInput();}}
  if(!input)throw new Error('file input not found');var file=dataUrlToFile(image.dataUrl,image.name,image.type);var dt=new DataTransfer();dt.items.add(file);input.files=dt.files;input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));await waitImageAttached(base,12000);console.log('[CS] ✓ image attached:',image.name);}

// ═══ WAIT FOR GENERATE BUTTON TO BE ENABLED ═══
async function waitGenEnabled(timeoutMs) {
  timeoutMs = timeoutMs || 5000;
  var end = Date.now() + timeoutMs;
  var lastBtn = null;
  while (Date.now() < end) {
    var btn = genBtn(false); // false = only enabled
    if (btn) {
      console.log('[CS] ✓ Generate button ENABLED');
      return btn;
    }
    // Check if there's a disabled gen button
    var disBtn = genBtn(true);
    if (disBtn) {
      lastBtn = disBtn;
      console.log('[CS] ⏳ Generate button exists but DISABLED, waiting...');
    }
    await new Promise(function (r) { setTimeout(r, 300); });
  }
  if (lastBtn && vis(lastBtn) && disabled(lastBtn)) {
    throw new Error('Generate button is still disabled after waiting');
  }
  throw new Error('timeout:genEnabled');
}

// ═══ EXEC ═══
async function exec(uuid, text, settings, opts) {
  opts=opts||{};
  console.log('[CS] ████ EXEC', uuid, opts.jobKind||'prompt', '████');
  try {
    await applySettings(settings);

    // Close popup BEFORE typing
    console.log('[CS] --- CLOSE POPUP ---');
    await esc(); await delay(600);

    if (opts.jobKind === 'image_video') {
      await uploadSourceImage(opts.image);
      await delay(600);
    }

    // Type prompt
    console.log('[CS] --- TYPING ---');
    var ed = await waitPromptEditor(8000);
    await typeSlate(ed, text);
    await delay(800);

    // Verify text in editor
    var edText = ed.textContent || '';
    console.log('[CS] Editor final:', '"' + edText.slice(0, 60) + '..."', 'len=' + edText.length);

    // Check if placeholder still showing (means text NOT accepted by Slate)
    var ph = ed.querySelector('[data-slate-placeholder]');
    if (ph && vis(ph)) {
      console.warn('[CS] ⚠ Placeholder STILL visible — text not accepted');
      // Try one more time with focus + click + paste
      await typeSlateViaPaste(ed, text);
      await delay(500);
    }

    // Wait for Generate button to become ENABLED
    console.log('[CS] --- WAIT GENERATE ENABLED ---');
    var gb = await waitGenEnabled(15000);

    // Click Generate
    console.log('[CS] --- GENERATE ---');
    gb.focus(); await delay(100);
    await click(gb);
    await delay(1500);

    // Check toast for errors
    var toast = document.querySelector('[data-sonner-toast]');
    if (toast) {
      var msg = toast.textContent || '';
      console.log('[CS] Toast after generate:', msg.slice(0, 60));
      if (/cung cấp|câu lệnh|empty|provide/i.test(msg)) {
        console.warn('[CS] ⚠ Empty prompt error — retrying');
        // Retry: focus editor, type again, wait, click
        ed.focus(); await delay(200);
        await typeSlate(ed, text);
        await delay(1000);
        gb = await waitGenEnabled(10000);
        if (gb) { gb.focus(); await delay(100); await click(gb); await delay(1000); }
      }
    }

    console.log('[CS] ████ OK', uuid, '████');
    chrome.runtime.sendMessage({ type: 'PROGRESS', uuid: uuid, progress: 1 });
    var isImg = (settings.outputType === 'image');
    var cnt = opts.jobKind === 'image_video' ? 1 : (parseInt(settings.count) || 4);
    watch(uuid, isImg, cnt);
    return { ok: 1 };
  } catch (e) {
    console.error('[CS] ████ FAIL', uuid, e.message, '████');
    lastCfg = null;
    await esc();
    return { ok: 0, error: e.message };
  }
}

// ═══ WATCHER — element-set tracking (no global counter race) ═══
var W = new Map();

// Snapshot set of actual DOM elements that are completed cards right now
function snapCompletedCards() {
  var scroller = document.querySelector('[data-testid="virtuoso-scroller"]');
  if (!scroller) return new Set();
  var s = new Set();
  scroller.querySelectorAll('video[src]').forEach(function (v) {
    var src = v.getAttribute('src') || '';
    if (src && src !== 'about:blank') s.add(v);
  });
  scroller.querySelectorAll('img[src]').forEach(function (img) {
    var src2 = img.getAttribute('src') || '';
    var iw = img.naturalWidth || img.offsetWidth || 0;
    var ih = img.naturalHeight || img.offsetHeight || 0;
    if (src2 && !src2.startsWith('data:') && iw > 50 && ih > 50) s.add(img);
  });
  return s;
}

// Snapshot error cards — cards showing "Không thành công" / "Đã xảy ra lỗi" / "Not successful"
function snapErrorCards() {
  var scroller = document.querySelector('[data-testid="virtuoso-scroller"]');
  var s = new Set();

  function addErrorContainer(el, root) {
    while (el && el !== root && el !== document.body) {
      var r = el.getBoundingClientRect();
      if (r.width > 100 && r.height > 40) { s.add(el); return; }
      el = el.parentElement;
    }
  }

  var alertEls = [].slice.call(document.querySelectorAll(
    '[role="alert"], [aria-live], [data-sonner-toast], [data-type="error"]'
  )).filter(function (el) {
    var t = el.textContent || '';
    return vis(el) && /vi phạm|chính sách|không thể|policy|failed|error|lỗi|Không thành công|Đã xảy ra lỗi|Not successful|Something went wrong|Rất tiếc/i.test(t);
  });
  alertEls.forEach(function (el) { addErrorContainer(el, document.body); });

  if (!scroller) return s;

  var walker = document.createTreeWalker(scroller, NodeFilter.SHOW_TEXT, {
    acceptNode: function(n) {
      return /Không thành công|Đã xảy ra lỗi|Not successful|Something went wrong|Rất tiếc/i.test(n.textContent.trim())
        ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    }
  });
  while (walker.nextNode()) {
    // Walk up to find the card container
    addErrorContainer(walker.currentNode.parentElement, scroller);
  }
  return s;
}

// Count generating cards (those showing % progress text)
function countGeneratingCards() {
  var scroller = document.querySelector('[data-testid="virtuoso-scroller"]');
  if (!scroller) return 0;
  var walker = document.createTreeWalker(scroller, NodeFilter.SHOW_TEXT, {
    acceptNode: function (n) {
      return /^\d{1,3}%$/.test(n.textContent.trim()) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    }
  });
  var cnt = 0;
  while (walker.nextNode()) cnt++;
  return cnt;
}

function watch(uuid, isImage, count) {
  if (W.has(uuid)) return;
  isImage = !!isImage;
  count = parseInt(count) || 4;
  console.log('[CS] 👁 watch START:', uuid, isImage ? '[IMAGE]' : '[VIDEO]', 'count=' + count);

  // BUG-C4 FIX: Snapshot SET of elements (not count) — new elements = elements not in this set
  // Called right after generate click, so any already-present cards are in baseCards
  var baseCards = snapCompletedCards();
  var baseErrorCards = snapErrorCards();
  var baseGenerating = countGeneratingCards();
  var startT = Date.now(), done = false;
  var lastPct = 1;

  console.log('[CS] 👁 baseline: completedCards=' + baseCards.size + ' errorCards=' + baseErrorCards.size + ' generatingCards=' + baseGenerating);

  // Safe send: if extension context invalidated (e.g. after reload), kill watcher silently
  function safeSend(msg) {
    try { chrome.runtime.sendMessage(msg); }
    catch (e) {
      if (/context invalidated|Extension context/i.test(e.message)) {
        console.warn('[CS] ⚠ Context invalidated — killing watcher:', uuid);
        done = true; clean(uuid);
      }
    }
  }

  function chk() {
    if (done) return;
    try {
    var elapsed = Date.now() - startT;
    var elapsedSec = Math.round(elapsed / 1000);

    // ── 1. Check error toast ──
    var et = document.querySelector('[data-sonner-toast][data-type="error"]');
    if (et && W.size <= 2) {
      var txt = et.textContent || '';
      if (/vi phạm|chính sách|không thể|policy|lỗi|error/i.test(txt)) {
        done = true;
        console.log('[CS] ✗ ERROR toast:', uuid, txt.slice(0, 80));
        safeSend({ type: 'ERROR', uuid: uuid, reason: txt.slice(0, 150) });
        clean(uuid);
        return;
      }
    }

    // ── 2. ERROR CARD DETECTION: new "Không thành công" cards since baseline ──
    if (elapsed > 3000) {
      var curErrorCards = snapErrorCards();
      var newErrorElems = [];
      curErrorCards.forEach(function(el) { if (!baseErrorCards.has(el)) newErrorElems.push(el); });
      if (newErrorElems.length > 0) {
        // Absorb into baseline so other watchers don't re-claim
        newErrorElems.forEach(function(el) { baseErrorCards.add(el); });
        W.forEach(function(watcher, wUuid) {
          if (wUuid !== uuid && watcher.baseErrorCards) {
            newErrorElems.forEach(function(el) { watcher.baseErrorCards.add(el); });
          }
        });
        done = true;
        console.log('[CS] ✗ ERROR CARD DETECTED:', uuid, 'newErrors=' + newErrorElems.length, 'at ' + elapsedSec + 's');
        safeSend({ type: 'ERROR', uuid: uuid, reason: '403/Không thành công — tự retry' });
        clean(uuid);
        return;
      }
    }

    // ── 3. CARD DETECTION: new DOM elements not in baseCards ──
    var curCards = snapCompletedCards();
    var curGenerating = countGeneratingCards();
    var newElems = [];
    curCards.forEach(function (el) { if (!baseCards.has(el)) newElems.push(el); });

    console.log('[CS] 📊', uuid, elapsedSec + 's',
      'totalCards=' + curCards.size + ' newCards=' + newElems.length,
      'generating=' + curGenerating, 'watchers=' + W.size);

    // BUG-C3+C11 FIX: Use per-element Set — each element claimed by absorbing into baseCards
    // so other watchers see it as "already existed" → no double-claim
    if (elapsed > 4000 && newElems.length > 0) {
      // Propagate these new elements into ALL active watchers' baselines
      // so they won't re-claim the same elements
      newElems.forEach(function (el) { baseCards.add(el); });
      W.forEach(function (watcher, wUuid) {
        if (wUuid !== uuid && watcher.baseCards) {
          newElems.forEach(function (el) { watcher.baseCards.add(el); });
        }
      });
      done = true;
      console.log('[CS] ✅ CARD DETECTED:', uuid, 'newElems=' + newElems.length, 'at ' + elapsedSec + 's');
      safeSend({ type: 'PROGRESS', uuid: uuid, progress: 100 });
      clean(uuid);
      return;
    }

    // ── 3. Check generating → 0 (oldest watcher only — BUG-C11 fix) ──
    if (elapsed > 8000 && baseGenerating > 0 && curGenerating === 0) {
      var isOldest = true;
      W.forEach(function (watcher, wUuid) {
        if (wUuid !== uuid && watcher.startT < startT) isOldest = false;
      });
      if (isOldest) {
        done = true;
        console.log('[CS] ✅ GENERATING→0 (oldest):', uuid, 'at ' + elapsedSec + 's');
        safeSend({ type: 'PROGRESS', uuid: uuid, progress: 100 });
        clean(uuid);
        return;
      }
    }

    // ── 4. Scan actual % texts on page ──
    var actualPct = scanAnyProgress();

    // ── 5. Time-based estimate ──
    var timePct = Math.min(90, Math.round(Math.log(1 + elapsed / 8000) * 28));
    var reportPct = Math.min(95, Math.max(lastPct, timePct, actualPct));
    lastPct = reportPct;

    console.log('[CS] 📊 PROGRESS', uuid, 'time=' + timePct + '% actual=' + actualPct + '% → ' + reportPct + '%');
    safeSend({ type: 'PROGRESS', uuid: uuid, progress: reportPct });

    // ── 6. Auto-complete timeouts — BUG-C1 fix: reset not needed, baseCards is per-watcher ──
    var autoCompleteMs = isImage ? 90000 : 360000; // 90s image / 6min video (Quality model needs more time)
    if (elapsed > autoCompleteMs) {
      done = true;
      console.log('[CS] ⏰ Auto-complete:', uuid, elapsedSec + 's');
      safeSend({ type: 'PROGRESS', uuid: uuid, progress: 100 });
      clean(uuid);
    }
    } catch (e) {
      if (/context invalidated|Extension context/i.test(e.message)) {
        console.warn('[CS] ⚠ Context invalidated in chk() — killing watcher:', uuid);
        done = true; clean(uuid);
      } else { console.error('[CS] chk error:', e.message); }
    }
  }

  var tmr = setInterval(chk, 3000);
  W.set(uuid, { tmr: tmr, isImage: isImage, startT: startT, baseCards: baseCards, baseErrorCards: baseErrorCards });
  setTimeout(chk, 5000);
}

function clean(uuid) {
  var w = W.get(uuid);
  if (w) { clearInterval(w.tmr); W.delete(uuid); }
  console.log('[CS] 👁 clean:', uuid, 'remaining watchers:', W.size);
}

// Scan ALL percent texts on page (not UUID-specific)
function scanAnyProgress() {
  var scroller = document.querySelector('[data-testid="virtuoso-scroller"]');
  if (!scroller) return 0;
  var allPcts = [];
  var walker = document.createTreeWalker(scroller, NodeFilter.SHOW_TEXT, {
    acceptNode: function (n) {
      return /^\d{1,3}%$/.test(n.textContent.trim()) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    }
  });
  var n;
  while ((n = walker.nextNode())) {
    var p = parseInt(n.textContent);
    if (p >= 0 && p <= 100) allPcts.push(p);
  }
  if (!allPcts.length) return 0;
  return Math.round(allPcts.reduce(function (a, b) { return a + b; }, 0) / allPcts.length);
}

// ═══ EXEC QUEUE — serialize all exec() calls so only 1 runs at a time ═══
// Background dispatches up to 5 EXEC to same tab → must queue them
var execQueue = Promise.resolve();
function queueExec(uuid, text, settings, opts) {
  var result = execQueue.then(function() {
    console.log('[CS] 🔄 EXEC start (queued):', uuid);
    return exec(uuid, text, settings, opts);
  });
  // Keep queue chain alive even if one exec fails
  execQueue = result.catch(function(e) {
    console.error('[CS] EXEC queue error:', uuid, e.message);
  });
  return result;
}

// ═══ MESSAGE ═══
chrome.runtime.onMessage.addListener(function (msg, _sender, respond) {
  console.log('[CS] ←', msg.type, msg.uuid || '');
  if (msg.type === 'EXEC') {
    // Use queueExec so concurrent EXEC messages run one-at-a-time
    queueExec(msg.uuid, msg.text, msg.settings, {jobKind:msg.jobKind,image:msg.image}).then(respond).catch(function (e) { respond({ ok: 0, error: e.message }); });
  }
  else if (msg.type === 'PING') respond({ ok: 1, url: location.href });
  else respond({ ok: 0 });
  return true;
});
console.log('[CS] ████ V7.12 Ready ████');
