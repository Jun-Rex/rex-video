// Runs inside Chromium, after the scene has settled. Report geometry, not the
// text itself: reviews may include confidential copy, subtitles or customer data.
export function inspectLayout() {
  const width=innerWidth, height=innerHeight;
  const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  const range=document.createRange(), boxes=[], found=new Map();
  function note(code,message,r,severity='review') {
    if (!found.has(code)) found.set(code,{code,severity,message,
      rect:[r.left,r.top,r.right,r.bottom].map(Math.round)});
  }
  // Account for parent transforms (Range rects are already in viewport units),
  // fade-outs, and scroll masks clipping an entire text run.
  const ancestors = new WeakMap();
  function state(el) {
    if (!el) return {alpha:1, left:-Infinity,top:-Infinity,right:Infinity,bottom:Infinity};
    if (ancestors.has(el)) return ancestors.get(el);
    const style=getComputedStyle(el), box={...state(el.parentElement)};
    box.alpha*=Number(style.opacity);
    if (style.display==='none' || style.contentVisibility==='hidden') box.alpha=0;
    if (el!==document.body && el!==document.documentElement) {
      const x=style.overflowX!=='visible', y=style.overflowY!=='visible';
      if (x || y) {
        const r=el.getBoundingClientRect();
        if (x) { box.left=Math.max(box.left,r.left);box.right=Math.min(box.right,r.right); }
        if (y) { box.top=Math.max(box.top,r.top);box.bottom=Math.min(box.bottom,r.bottom); }
      }
    }
    ancestors.set(el,box);
    return box;
  }
  for (let node=walker.nextNode();node;node=walker.nextNode()) {
    const el=node.parentElement;
    if (!el || !node.data.trim() || el.closest('script,style,template,noscript,canvas')) continue;
    const style=getComputedStyle(el);
    if (style.visibility!=='visible' || style.color==='rgba(0, 0, 0, 0)') continue;
    const clip=state(el);
    if (clip.alpha<.15) continue;
    const ignoreEdge=el.closest('[data-rex-clip]');
    const ignoreOverlap=el.closest('[data-rex-overlap]');
    range.selectNodeContents(node);
    for (const r of range.getClientRects()) {
      const left=Math.max(0,clip.left,r.left), right=Math.min(width,clip.right,r.right);
      const top=Math.max(0,clip.top,r.top), bottom=Math.min(height,clip.bottom,r.bottom);
      if (right-left<2 || bottom-top<2) continue;
      const limit=Math.max(3,Math.min(r.width,r.height)*.12);
      if (!ignoreEdge && Math.max(left-r.left,r.right-right,top-r.top,r.bottom-bottom)>limit)
        note('text_overflow','文字框部分超出画幅或被容器裁切，请核对。',r);
      if (r.height<.02*Math.min(width,height))
        note('tiny_text','文字框高度不足短边的 2%，请在实际播放尺寸查看。',r,'note');
      if (!ignoreOverlap) boxes.push({el,left,right,top,bottom});
    }
  }

  const logo=document.querySelector('html > [data-rex-logo]');
  if (logo && Number(getComputedStyle(logo).opacity)>.15) {
    const {left,right,top,bottom}=logo.getBoundingClientRect();
    boxes.push({el:logo,left,right,top,bottom});
  }
  // Sweep along the horizontal axis. A little line-box overlap is normal,
  // notably with tight leading, kerning and punctuation.
  boxes.sort((a,b)=>a.left-b.left);
  for (let i=0;i<boxes.length;i++) {
    const a=boxes[i];
    for (let j=i+1;j<boxes.length && boxes[j].left<a.right;j++) {
      const b=boxes[j];
      if (a.el===b.el) continue;
      const left=b.left, right=Math.min(a.right,b.right);
      const top=Math.max(a.top,b.top), bottom=Math.min(a.bottom,b.bottom);
      if (right-left<Math.max(3,.14*Math.min(a.right-a.left,b.right-b.left)) ||
          bottom-top<Math.max(3,.38*Math.min(a.bottom-a.top,b.bottom-b.top))) continue;
      const overlap={left,right,top,bottom};
      if (a.el===logo || b.el===logo)
        note('logo_overlap','角标区域与文字框重叠，请核对角标位置。',overlap);
      else
        note('text_overlap','两段文字的可见边框明显重叠，请核对转场或排版。',overlap);
    }
  }
  return [...found.values()];
}

// Preview sampling can seek backwards or repeat the first frame. Do not fill
// gaps between sampled frames: an issue at F3 and F10 says nothing about F4.
export function summarize(samples) {
  const latest=new Map(),issues=[];
  for (const [frame,entries] of [...samples].sort(([a],[b])=>a-b)) {
    for (const entry of entries) {
      const prior=latest.get(entry.code);
      if (prior?.end===frame-1) {
        prior.end=frame;
      } else {
        const item={...entry,frame,end:frame};
        latest.set(entry.code,item);
        issues.push(item);
      }
    }
  }
  return {checked:samples.size,issues};
}
