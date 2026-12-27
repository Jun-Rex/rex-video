// Rex Video dataviz. See SOURCES.json for immutable source revisions.
/* d3-array
Copyright 2010-2026 Mike Bostock

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.
*/
/* d3-shape
Copyright 2010-2026 Mike Bostock

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.
*/
/* d3-ease
Copyright 2010-2026 Mike Bostock
Copyright 2001 Robert Penner
All rights reserved.

Redistribution and use in source and binary forms, with or without modification,
are permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice, this
  list of conditions and the following disclaimer.

* Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.

* Neither the name of the author nor the names of contributors may be used to
  endorse or promote products derived from this software without specific prior
  written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE LIABLE FOR
ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES
(INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES;
LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON
ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS
SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
*/

// d3-array: ticks, cumsum
const e10 = Math.sqrt(50),
    e5 = Math.sqrt(10),
    e2 = Math.sqrt(2);

function tickSpec(start, stop, count) {
  const step = (stop - start) / Math.max(0, count),
      power = Math.floor(Math.log10(step)),
      error = step / Math.pow(10, power),
      factor = error >= e10 ? 10 : error >= e5 ? 5 : error >= e2 ? 2 : 1;
  let i1, i2, inc;
  if (power < 0) {
    inc = Math.pow(10, -power) / factor;
    i1 = Math.round(start * inc);
    i2 = Math.round(stop * inc);
    if (i1 / inc < start) ++i1;
    if (i2 / inc > stop) --i2;
    inc = -inc;
  } else {
    inc = Math.pow(10, power) * factor;
    i1 = Math.round(start / inc);
    i2 = Math.round(stop / inc);
    if (i1 * inc < start) ++i1;
    if (i2 * inc > stop) --i2;
  }
  if (i2 < i1 && 0.5 <= count && count < 2) return tickSpec(start, stop, count * 2);
  return [i1, i2, inc];
}

function ticks(start, stop, count) {
  stop = +stop, start = +start, count = +count;
  if (!(count > 0)) return [];
  if (start === stop) return [start];
  const reverse = stop < start, [i1, i2, inc] = reverse ? tickSpec(stop, start, count) : tickSpec(start, stop, count);
  if (!(i2 >= i1)) return [];
  const n = i2 - i1 + 1, ticks = new Array(n);
  if (reverse) {
    if (inc < 0) for (let i = 0; i < n; ++i) ticks[i] = (i2 - i) / -inc;
    else for (let i = 0; i < n; ++i) ticks[i] = (i2 - i) * inc;
  } else {
    if (inc < 0) for (let i = 0; i < n; ++i) ticks[i] = (i1 + i) / -inc;
    else for (let i = 0; i < n; ++i) ticks[i] = (i1 + i) * inc;
  }
  return ticks;
}

function cumsum(values, valueof) {
  var sum = 0, index = 0;
  return Float64Array.from(values, valueof === undefined
    ? v => (sum += +v || 0)
    : v => (sum += +valueof(v, index++, values) || 0));
}

// d3-shape: monotone (Steffen, 1990)
function sign(x) {
  return x < 0 ? -1 : 1;
}

// Calculate the slopes of the tangents (Hermite-type interpolation) based on
// the following paper: Steffen, M. 1990. A Simple Method for Monotonic
// Interpolation in One Dimension. Astronomy and Astrophysics, Vol. 239, NO.
// NOV(II), P. 443, 1990.
function slope3(that, x2, y2) {
  var h0 = that._x1 - that._x0,
      h1 = x2 - that._x1,
      s0 = (that._y1 - that._y0) / (h0 || h1 < 0 && -0),
      s1 = (y2 - that._y1) / (h1 || h0 < 0 && -0),
      p = (s0 * h1 + s1 * h0) / (h0 + h1);
  return (sign(s0) + sign(s1)) * Math.min(Math.abs(s0), Math.abs(s1), 0.5 * Math.abs(p)) || 0;
}

// Calculate a one-sided slope.
function slope2(that, t) {
  var h = that._x1 - that._x0;
  return h ? (3 * (that._y1 - that._y0) / h - t) / 2 : t;
}

// According to https://en.wikipedia.org/wiki/Cubic_Hermite_spline#Representations
// "you can express cubic Hermite interpolation in terms of cubic Bézier curves
// with respect to the four values p0, p0 + m0 / 3, p1 - m1 / 3, p1".
function drawPoint(that, t0, t1) {
  var x0 = that._x0,
      y0 = that._y0,
      x1 = that._x1,
      y1 = that._y1,
      dx = (x1 - x0) / 3;
  that._context.bezierCurveTo(x0 + dx, y0 + dx * t0, x1 - dx, y1 - dx * t1, x1, y1);
}

function MonotoneX(context) {
  this._context = context;
}

MonotoneX.prototype = {
  areaStart: function() {
    this._line = 0;
  },
  areaEnd: function() {
    this._line = NaN;
  },
  lineStart: function() {
    this._x0 = this._x1 =
    this._y0 = this._y1 =
    this._t0 = NaN;
    this._point = 0;
  },
  lineEnd: function() {
    switch (this._point) {
      case 2: this._context.lineTo(this._x1, this._y1); break;
      case 3: drawPoint(this, this._t0, slope2(this, this._t0)); break;
    }
    if (this._line || (this._line !== 0 && this._point === 1)) this._context.closePath();
    this._line = 1 - this._line;
  },
  point: function(x, y) {
    var t1 = NaN;

    x = +x, y = +y;
    if (x === this._x1 && y === this._y1) return; // Ignore coincident points.
    switch (this._point) {
      case 0: this._point = 1; this._line ? this._context.lineTo(x, y) : this._context.moveTo(x, y); break;
      case 1: this._point = 2; break;
      case 2: this._point = 3; drawPoint(this, slope2(this, t1 = slope3(this, x, y)), t1); break;
      default: drawPoint(this, this._t0, t1 = slope3(this, x, y)); break;
    }

    this._x0 = this._x1, this._x1 = x;
    this._y0 = this._y1, this._y1 = y;
    this._t0 = t1;
  }
}


// d3-ease: cubicOut, cubicInOut
function cubicOut(t) {
  return --t * t * t + 1;
}

function cubicInOut(t) {
  return ((t *= 2) <= 1 ? t * t * t : (t -= 2) * t * t + 2) / 2;
}

// D3 pie: fixed input order, one full turn, zero padding, prevalidated integers.
const tau=2*Math.PI;
function pie(weights) {
  let sum=0, a0=0;
  const n=weights.length, arcs=new Array(n);
  for(let i=0;i<n;i++)if((arcs[i]=+weights[i])>0)sum+=arcs[i];
  for(let i=0,k=sum?tau/sum:0;i<n;i++){
    const v=arcs[i],a1=a0+(v>0?v*k:0);
    arcs[i]={index:i,startAngle:a0,endAngle:a1};
    a0=a1;
  }
  return arcs;
}
const kinds={
  '折线面积图':'area','折线面积':'area','折线图':'line','趋势图':'line','面积图':'area',
  '环形图':'ring','圆环图':'ring','甜甜圈图':'ring','环图':'ring','瀑布图':'waterfall',
  '点阵图':'dots','百格图':'dots','柱状图':'bar','柱形图':'bar','竖柱图':'bar','竖向柱图':'bar'
};
const kindName={bar:'柱状图',line:'折线图',area:'面积图',ring:'环形图',dots:'点阵图',waterfall:'瀑布图'};
const chartRE=new RegExp(Object.keys(kinds).join('|'),'g');
const titleRE=/(?:标题(?:是|为)?\s*[:：]?\s*)?[「『“《"【]([^」』”》"】]+)[」』”》"】]/gu;
const unitRE=/^(?:单位|计量单位)(?:是|为)?\s*[:：]?\s*([%\p{Script=Han}a-zA-Z℃°$€¥/·²³]{1,8})$/u;
const pairRE=/^([\p{Script=Han}a-zA-Z0-9][\p{Script=Han}a-zA-Z0-9 ._/-]*?)(\s*[:=为]\s*|\s*)([+-]?(?:\d+)(?:\.\d+)?)\s*([%\p{Script=Han}a-zA-Z℃°$€¥/·²³]{0,8})$/u;
const totalName=/^(总计|合计|期末|期末余额|结余|余额|净额|最终|最终值|净利润|最终余额)$/;
const check=(ok,why)=>{if(!ok)throw Error('数据图表：'+why);};
function clean(s) {
  return s.replace(/[０-９％＋－：＝．]/g,z=>String.fromCharCode(z.charCodeAt(0)-65248))
    .replace(/−/g,'-').replace(/[，、；;。\n]/g,',').trim();
}
function lookOf(s){
  if(/海报|包豪斯|孟菲斯|明黄|大胆撞色/.test(s))return 'poster';
  if(/科技|夜色|深色|暗色|暗黑|深蓝|霓虹|夜幕/.test(s))return 'night';
  return /杂志|报刊|印刷|白纸|纸张|米白/.test(s)?'editorial':null;
}
// Glimmer may first name the sequence, then restate the same series once
// per chart. Accept a restatement only after validating every single field.
// A second dataset is not an implicit request to transform or aggregate it.
function verifySeries(groups,declared,unit) {
  check(groups.length>=2&&groups.length<=3,'逐图复述需包含两至三组数据');
  const order=groups.map(g=>g.mode);
  check(order.every(Boolean)&&new Set(order).size===order.length,'每组数据须对应一种不同的图形');
  check(!order.includes('waterfall'),'瀑布图使用增减量，请单独成镜');
  const sequence=order.join('/');
  check(declared.join('/')===sequence||declared.join('/')===sequence+'/'+sequence,
    '图形声明与分组数据的顺序不一致');
  let baseline;
  for(const {mode,rows} of groups){
    const composition=mode==='ring'||mode==='dots';
    const last=rows.at(-1);
    const claim=composition&&/^(?:百分比|占比)?(?:合计|总计|总和)$/.test(last.name)?last:null;
    const items=claim?rows.slice(0,-1):rows;
    check(items.length>=2&&items.length<=8,'每组均须包含二至八个原始项目');
    const localUnit=unit||items[0].suffix;
    check(items.every(i=>i.suffix===localUnit||(unit&&!i.suffix)),'分组内的单位不一致');
    // Scale the original decimal strings; never sum percentages as floats.
    const scale=10**Math.max(...rows.map(d=>d.raw.split('.')[1]?.length??0));
    const total=items.reduce((a,d)=>a+Math.round(d.value*scale),0);
    if(claim){
      check(!claim.suffix||claim.suffix===localUnit,'合计单位不符');
      if(/^(百分比|占比)/.test(claim.name))check(localUnit==='%','百分比合计须对应百分比数据');
      check(Math.round(claim.value*scale)===total,'声明的合计与逐项相加不符');
    }
    if(!baseline){baseline={items,unit:localUnit};continue;}
    const hundredDots=mode==='dots'&&baseline.unit==='%'&&!localUnit&&total===100*scale
      &&items.every(d=>Number.isInteger(d.value)&&d.value>=0);
    check(localUnit===baseline.unit||hundredDots,'不同图形的单位不一致');
    check(items.length===baseline.items.length,'不同图形的项目数量不一致');
    items.forEach((d,i)=>{
      const original=baseline.items[i];
      check(d.name===original.name,'第'+(i+1)+'项名称或顺序在各图间不同');
      check(d.raw===original.raw,d.name+' 在各图中的正负号、精度或数值不同');
    });
  }
  return {items:baseline.items,modes:order};
}
const highlightColors={
  '橙':'#ff791b','红':'#dd3445','蓝':'#235ce2','绿':'#09945d',
  '黄':'#f9b300','紫':'#9245d3','青':'#00b4ca','粉':'#f25c99'
};
function highlightRequest(raw){
  const t=raw.replace(/\s+/g,'').replaceAll('橘','橙');
  check(!/最低|最小|倒数|前[一二两三四五六七八九十]|不要|不变色|取消|非最高|除.*外|之外|其它|其他/.test(t),
    '仅支持在最后高亮最高柱');
  const colors=[...t.matchAll(/([橙红蓝绿黄紫青粉])色?|([\u4e00-\u9fa5])色/g)];
  const tint=colors[0]?.[1];
  check(colors.length<=1&&(!colors.length||tint),'最高柱请指定一个支持的颜色');
  check(/高亮|突出|强调|醒目|变成|变为|改为|变色|染成|标为|标成|涂成|着色|换成|标[橙红蓝绿黄紫青粉]|颜色/.test(t)||tint,'请说明最高柱要怎样高亮');
  check(!/(?:变成|改为|涂成|染成|换成|标为|变为|标成)(?![橙红蓝绿黄紫青粉])/.test(t),'无法识别指定颜色');
  const all=/并列|所有|全部|全都|都(?:变|标|用|高亮|改|涂|换)/.test(t);
  const unique=/只|仅|单根|一根|那根|那一|唯一/.test(t)&&!all;
  return {color:tint??'橙',unique};
}
// A report heading may sit before a comma or directly before the chart name.
// Consume only leading production words. Do not remove words inside a title.
function reportIntro(raw){
  const line=raw.trim()
    .replace(/^(?:(?:请|帮我|给我)\s*)*(?:剪辑|剪|做|来|生成|制作)(?=一?[条个段]|约|横[屏版]|竖[屏版]|时长|\d)/u,'')
    .replace(/^(?:一?[条个段]|约|左右|横屏|竖屏|横版|竖版|的|时长|[0-9一二两三四五六七八九十]+\s*秒(?:钟)?|\s)+/u,'');
  if(!line||/^(动画|视频|短片|图表|动效)$/.test(line))return '';
  const match=line.match(/^([\p{Script=Han}A-Za-z]{0,8}(?:日报|周报|月报|季报|年报|简报|快报))(?:动画|视频|短片|图表|动效)?(?:的|用|以)?$/u);
  return match?match[1]:null;
}
function firstBarRow(line,inline=false){
  // Allow compound cues such as 按原句顺序从左到右展示, but only on the first row.
  const data=line.replace(/^(?:(?:按(?:原句|原文|原始|给定|输入|原有|原)?顺序|按原序|按序|从左到右|从左至右|依次|逐一|逐个|先后|分别)\s*)+(?:展示|显示|呈现|绘制|画出|列出|升起|出现|长出)?(?:以下)?\s*:?\s*/u,'');
  if(data!==line)return data;
  return inline?line.replace(/^(?:展示|显示|呈现|绘制|画出|列出)(?:以下)?\s*:?\s*/u,''):
    line.replace(/^(?:展示|显示|呈现|绘制|画出|列出)(?:以下)?\s*:\s*/u,'');
}
function story(prompt) {
  check(typeof prompt==='string'&&prompt.trim(),'缺少原句');
  let title='';
  let body=clean(prompt.replace(titleRE,(_,t)=>{
    check(!title,'只接受一个标题，项目名称请直接写');
    title=t.trim();return ',';
  }));
  // A postposed chart name still describes the same series. Move only the
  // grammar marker, keeping all values in order for the ordinary validators.
  const suffix=/(?:的)(柱状图|柱形图|竖柱图|竖向柱图)(?=,|$)/u.exec(body);
  if(suffix && [...body.matchAll(chartRE)].length===1) {
    const words=body.slice(0,suffix.index).split(',');
    let start=words.length;
    while(start>0 && pairRE.test(firstBarRow(words[start-1].trim(),true)))start--;
    if(words.length-start>=2){
      words.splice(start,0,suffix[1]);
      body=words.join(',')+body.slice(suffix.index+suffix[0].length);
    }
  }
  // This renderer cannot draw an unrelated chart inline, or put two axes
  // on screen. Reject explicit unsupported requests instead of dropping them
  // when splitting a chart declaration off its trailing prose.
  const unsupported=body.match(/(?:条形|条状|散点|气泡|饼状|饼|扇形|雷达|热力|桑基|箱线|直方|漏斗|堆叠|树状|旭日|玫瑰|甘特|矩形树|词云|弦|等高线|小提琴)图/);
  check(!unsupported,'此模块不支持'+unsupported?.[0]+'，请单独选择支持的图形');
  const barPrompt=/柱状图|柱形图|竖柱图|竖向柱图/.test(body);
  let emphasis=null,reportTitle='';
  function rememberReport(name){
    if(!name)return;
    check(!reportTitle||reportTitle===name,'请仅给出一条报告标题');
    reportTitle=name;
  }
  if(barPrompt){
    check(!/升序|降序|排序(?!不变)|倒序|逆序|重排|重新排列|从右(?:到|至|向)左|(?:从|由)[低高大小多少](?:到|至|往)[低高大小多少]|按(?:数值|大小|高低|数量)(?:顺序|排列)/.test(body.replace(/(?:不(?:要|用|做|再)?|切勿|禁止|请勿)排序/g,'')),
      '柱状图依原始顺序展示，排序请用动态排行');
    check(!/横向柱|水平柱|堆叠|堆积|双轴|叠加|分组柱/.test(body),'只支持单系列竖向柱状图');
  }
  let modes=[],items=[],active=null;
  const groups=[];
  let unit='';
  const looks=[];
  for(let raw of body.split(',')){
    let line=raw.trim();
    if(!line)continue;
    if(barPrompt){
      if(/^(?:单系列|非负数|切勿排序|禁止排序|请勿排序|保留整镜至结尾|柱子从左到右按原句顺序长出)$/.test(line))continue;
      const intro=reportIntro(line);
      if(intro!==null){
        rememberReport(intro);
        continue;
      }
      if(/最高|最大|峰值/.test(line)&&!/\d/.test(line)&&![...line.matchAll(chartRE)].length){
        check(!emphasis,'重复指定最高柱样式');
        emphasis=highlightRequest(line);
        continue;
      }
      if(!/\d/.test(line)&&/最低|最小|高亮|变色|改色/.test(line)&&!/最高|最大|峰值/.test(line))
        check(false,'只支持按最大值选择高亮柱');
    }
    // Descriptive preservation instructions never introduce a new unit or measure.
    if(/^(?:保留|保持|沿用|照抄)?(?:全部|所有|原有)?(?:原值|原始数值|原顺序|原序|原单位|原有单位|单位[与和及]顺序|原单位[与和及]顺序)(?:不变)?$/.test(line))continue;
    const un=line.match(unitRE);
    if(un){check(!unit,'请只写一次单位');unit=un[1];continue;}
    const heading=line.match(/^标题(?:为|是)?\s*:?\s*(.+)$/);
    if(heading){check(!title,'重复标题');title=heading[1].trim();continue;}
    if(/^(?:共|总共|时长|大约|约|长|用)?\s*(?:\d+|[一二三四五六七八九十]+)\s*秒(?:左右|钟)?$/.test(line))continue;
    // Only strip production directions at the start of a chart clause.
    // Reject unknown numeric clauses, since they could be omitted observations.
    const chartHits=[...line.matchAll(chartRE)];
    if(chartHits.length){
      if(items.length){groups.push({mode:active,rows:items});items=[];}
      active=kinds[chartHits.at(-1)[0]];
      for(const hit of chartHits){
        const mode=kinds[hit[0]];
        if(mode!==modes.at(-1))modes.push(mode);
      }
      const lead=line.slice(0,chartHits[0].index);
      if(active==='bar')rememberReport(reportIntro(lead));
      const production=line.slice(0,chartHits.at(-1).index).replace(/\d+\s*(?:秒钟?|帧|fps|p|幕|镜)/gi,'');
      check(!/\d/.test(production),'图形前若有数据，请用逗号分隔');
      looks.push(lead);
      line=line.slice(chartHits.at(-1).index+chartHits.at(-1)[0].length).replace(/^\s*[:：]?\s*/,'');
      if(active==='bar'){
        if(/最高|最大|峰值/.test(line)&&!/\d/.test(line)){
          check(!emphasis,'不能重复指定最高柱');
          emphasis=highlightRequest(line);
          continue;
        }
        line=firstBarRow(line,true);
      }
      if(active==='dots'){
        line=line.replace(/^(?:用|以)?(?:非负)?(?:整数)?(?:点阵|圆点|点数|格子)(?:分别)?(?:对应|表示|展示|呈现|标出)\s*:?\s*/,'');
      }
      const inline=line.match(unitRE);
      if(inline){check(!unit,'重复单位');unit=inline[1];continue;}
      if(!line||!/[\d]/.test(line)){looks.push(line);continue;}
    }
    if(!chartHits.length&&active==='bar'&&!items.length&&/\d/.test(line))line=firstBarRow(line);
    line=line.replace(/^(?:数据如下|数据为|数值为|内容为)\s*:?\s*/,'')
      .replace(/^(?:原始数据|数据项|数据)(?:$|\s*:\s*)/,'');
    if(!line)continue;
    if(!/\d/.test(line)){
      if(/杂志|报刊|印刷|白纸|纸张|米白|海报|包豪斯|孟菲斯|明黄|大胆撞色|科技|夜色|深色|暗色|暗黑|深蓝|霓虹|夜幕/.test(line)){
        looks.push(line);continue;
      }
      check(/字幕|横屏|竖屏|横版|竖版|一镜到底|原顺序|按顺序|按原序|按原文|保留原值|标题|一镜|单镜|逐个|扫过|依次|从左到右|动态呈现|不排序|数据故事|动态图解|不要配音|不要旁白|数据不变|丝滑|连续|同一组数据|只显示|平滑|动画|画面|展示|固定镜头/.test(line),
        '无法识别“'+line+'”，请将项目和原始数值放在一起');
      continue;
    }
    if(/^(?:请|做|做一条|给我|生成|制作|时长|共|约|大约|横屏|竖屏|横版|竖版|一条|的|\s)*(?:\d+\s*秒(?:钟|左右)?)(?:横屏|竖屏|横版|竖版|视频|短片|的|动画|左右|\s)*$/.test(line))continue;
    if(/^(?:\d+(?:fps|p|帧每秒)|(?:帧率|分辨率)\d+(?:fps|p|帧))$/i.test(line))continue;
    check(!/^(?:时长|用时|帧率|分辨率)[:=]?\s*\d+\s*(秒钟?|fps|p|帧)$/.test(line),'请将时长与数据分开');
    check(!/\d[eE][+-]?\d/.test(line),'请将科学计数法展开为原始小数');
    const hit=line.match(pairRE);
    check(hit,'每项用“名称:数字”或“名称数字单位”，用逗号分隔');
    const [,label,gap,number,suffix]=hit;
    const name=label.trim();
    check(/[\p{Script=Han}a-zA-Z]/u.test(name)||gap.trim(), '纯数字标签需用冒号分开');
    check(!/\d$/.test(name)||gap.length,'以数字结尾的名称后请加冒号');
    check(!/[-+./负]$/.test(name)&&!/^[-+.]/.test(name),'数字或符号有歧义，请加冒号');
    check([...name].length<=10,'项目名最多十字');
    check(!items.some(d=>d.name===name),'重复项目名“'+name+'”');
    check(/^[+-]?(?:0|[1-9]\d{0,7})(?:\.\d{1,4})?$/.test(number),'数值最多八位整数和四位小数，不支持千位分隔符');
    items.push({name,raw:number,suffix,value:Number(number)});
  }
  if(items.length)groups.push({mode:active,rows:items});
  if(groups.length>1)({items,modes}=verifySeries(groups,modes,unit));
  else if(groups.length===1)items=groups[0].rows;
  title=title||reportTitle;
  check([...title].length<=16,'标题最多十六字');
  check(modes.length>=1&&modes.length<=3,'请指定一至三种图形');
  check(!modes.includes('waterfall')||modes.length===1,'瀑布图使用增减量，请单独成镜');
  if(modes.length>1)check(!/(同屏|双轴|叠加|叠在|并排|同时显示|同时展示|同时绘制)/.test(body),
    '多图仅支持分幕切换，请勿要求同屏叠加');
  check(new Set(modes).size===modes.length,'同一种图形请只指定一次');
  check(items.length>=2&&items.length<=8,'请提供二至八项数据');
  if(unit)check(items.every(d=>!d.suffix||d.suffix===unit),'各项单位和声明单位不一致');
  else{
    unit=items[0].suffix;
    check(items.every(d=>d.suffix===unit),'请统一给出单位，勿混用或漏标');
  }
  const requestedTheme=lookOf(looks.join(' '));
  let bar;
  if(modes.includes('bar')){
    check(modes.length===1,'柱状图单独成镜，不混入其它图形');
    check(items.every(d=>d.value>=0),'柱状图暂只支持非负值');
    const max=Math.max(...items.map(d=>d.value));
    const winners=emphasis?items.flatMap((d,i)=>d.value===max?[i]:[]):[];
    check(!emphasis||max>0,'全为零时没有可高亮的柱体');
    check(!emphasis?.unique||winners.length===1,'最高值并列，不能只选一根。请改为高亮所有并列最高柱');
    bar={winners,color:emphasis?.color??null,max};
  }
  return {title,unit,modes,...(bar?{bar}:{}),theme:requestedTheme??'editorial',requestedTheme,items:items.map(({name,raw,value})=>({name,raw,value}))};
}
function decimal(v,places){
  const abs=String(Math.abs(v)).padStart(places+1,'0');
  return (v<0?'-':'')+(places?abs.slice(0,-places)+'.'+abs.slice(-places):abs);
}
export function describe(prompt='',seconds=8){
  check(Number.isInteger(seconds)&&seconds>=5&&seconds<=12,'时长须为五至十二整秒');
  const d=story(prompt),{items,modes,unit}=d;
  const places=Math.max(...items.map(x=>x.raw.split('.')[1]?.length??0));
  const precision=10**places;
  const fixed=items.map(x=>Math.round(x.value*precision));
  const prefix=Array.from(cumsum(fixed));
  if(modes[0]==='waterfall'){
    check(!['%','百分数','百分比'].includes(unit),'百分比基数不明确，若为增量请使用百分点');
    const hasTotal=totalName.test(items.at(-1).name);
    check(!items.slice(1,-1).some(d=>totalName.test(d.name)),'中途不能直接插入合计项');
    if(hasTotal)check(prefix.at(-2)===fixed.at(-1),'末尾合计必须等于起点与各增减之和');
    d.steps=items.map((x,i)=>({
      from:i===0||hasTotal&&i===items.length-1?0:prefix[i-1]/precision,
      to:hasTotal&&i===items.length-1?x.value:prefix[i]/precision,
      total:hasTotal&&i===items.length-1
    }));
    d.final=decimal(prefix.at(hasTotal?-2:-1),places);
  }
  if(modes.includes('ring')||modes.includes('dots')){
    check(!items.some(d=>/^(?:总计|合计|总量|总数)$/.test(d.name)),'构成图仅填写组成部分，请去掉合计项');
    check(fixed.every(x=>x>=0)&&prefix.at(-1)>0,'构成图只支持非负值且总量须大于零');
    if(['%','百分数','百分比'].includes(unit))check(prefix.at(-1)===100*precision,'百分比合计须恰好为100%，不会自动归一化');
    if(modes.includes('dots')){
      check(items.every(d=>Number.isInteger(d.value))&&prefix.at(-1)<=400*precision,'点阵需非负整数，合计最多400点');
      if(/百格图/.test(prompt))check(prefix.at(-1)===100*precision,'百格图需要恰好100点');
    }
    d.total=decimal(prefix.at(-1),places);
    d.arcs=pie(fixed);
  }
  return {...d,seconds};
}
export function checkSource(source,prompt) {
  const a=describe(source),b=describe(prompt);
  check(a.title===b.title,'标题与原句不一致');
  check(a.unit===b.unit,'单位与原句不一致');
  check(a.modes.join('/')===b.modes.join('/'),'图形或出场顺序与原句不一致');
  check(JSON.stringify(a.bar)===JSON.stringify(b.bar),'最高柱的高亮、颜色或数据与原句不符');
  check(!a.requestedTheme||a.theme===b.theme,'出版风格与原句不一致');
  check(a.items.length===b.items.length,'项目数量与原句不一致');
  a.items.forEach((d,i)=>{
    check(d.name===b.items[i].name,'第'+(i+1)+'个项目名或顺序与原句不一致');
    check(d.raw===b.items[i].raw,d.name+' 的正负号、精度或数值与原句不一致');
  });
  return true;
}
export const style={lighting:false,shadows:false};

const sans='"Helvetica Neue", "PingFang SC", "Noto Sans CJK SC", sans-serif';
const serif='"Times New Roman", "Songti SC", "STSong", serif';
const num='"Helvetica Neue", Arial, sans-serif';
const palettes={
  editorial:{bg:'#f7f3eb',wash:'#ede8de',fg:'#16272c',muted:'#4c5d61',axis:'#687875',
    accent:'#c73e24',down:'#c9472e',up:'#08746b',title:serif,weight:650,
    colors:['#c73e24','#0f716b','#e1a038','#524976','#82a876','#2e6399','#b05c8c','#7d5b37']},
  night:{bg:'#061327',wash:'#10354b',fg:'#f4fbfd',muted:'#adc6dd',axis:'#8eb3d8',
    accent:'#5fecdf',down:'#ff7998',up:'#60e7d3',title:sans,weight:700,
    colors:['#58ecdf','#7b9aff','#ffa854','#eb7ebc','#c8eb6a','#bb89f7','#f76677','#75c4ff']},
  poster:{bg:'#f9db54',wash:'#f9db54',fg:'#121830',muted:'#3c3b32',axis:'#302c24',
    accent:'#1443ce',down:'#dc4225',up:'#1554c3',title:sans,weight:900,
    colors:['#1232b0','#e4442e','#088272','#822e91','#131c32','#962523','#666538','#387e9f']}
};
const clamp=(t,a=0,b=1)=>Math.max(a,Math.min(b,t));
const section=(u,start,end)=>clamp((u-start)/(end-start));
const alpha=(hex,t)=>hex+Math.round(clamp(t)*255).toString(16).padStart(2,'0');
const mix=(a,b,t)=>a+(b-a)*t;
function drawText(c,t,x,y,size,color,cap,align='left',weight=600,family=sans){
  c.font=weight+' '+size+'px '+family;
  c.fillStyle=color;c.textAlign=align;c.textBaseline='middle';
  c.fillText(t,x,y,cap);
  return Math.min(cap,c.measureText(t).width);
}
function stroke(c,color,width,dash=[]){
  c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dash);c.stroke();c.setLineDash([]);
}
function line(c,x,y,x2,y2,color,w=2,dash=[]){
  c.beginPath();c.moveTo(x,y);c.lineTo(x2,y2);stroke(c,color,w,dash);
}
function mark(c,x,y,r,color,poster=false){
  c.beginPath();
  if(poster)c.rect(x-r,y-r,r*2,r*2);else c.arc(x,y,r,0,tau);
  c.fillStyle=color;c.fill();
}
function arc(c,x,y,r,a,b,color,w=2){
  if(b-a<1e-8)return;
  c.beginPath();c.arc(x,y,r,a-Math.PI/2,b-Math.PI/2);stroke(c,color,w);
}
function header(g,mode){
  const {c,p,d,wide,poster,night}=g;
  const x=wide?111:89,y=wide?99:155;
  const end=wide?1804:991;
  const a=p.accent;
  c.save();
  c.lineCap='butt';
  if(mode==='ring'){
    arc(c,x+19,y,17,0,3.9,p.accent,10);arc(c,x+19,y,17,4.2,tau-.18,p.fg,10);
  }else if(mode==='dots'){
    for(let i=0;i<9;i++)mark(c,x+4+15*(i%3),y-15+15*Math.floor(i/3),5,i<5?a:p.fg,poster);
  }else if(mode==='bar'){
    c.fillStyle=p.fg;
    [21,37,28].forEach((h,i)=>c.fillRect(x+i*16,y+18-h,11,h));
  }else if(mode==='waterfall'){
    for(let i=0;i<3;i++){
      c.fillStyle=i===1?p.fg:a;c.fillRect(x+i*16,y+[2,-16,-9][i],12,[16,18,7][i]);
    }
  }else{
    c.beginPath();c.moveTo(x,y+12);c.lineTo(x+14,y-4);c.lineTo(x+25,y+4);c.lineTo(x+47,y-18);
    stroke(c,a,6);
    if(mode==='area'){c.lineTo(x+47,y+17);c.lineTo(x,y+17);c.fillStyle=a+'72';c.fill();}
  }
  let currentX=x+68;
  for(const m of d.modes){
    const active=m===mode;
    const size=wide?32:33;
    const len=drawText(c,kindName[m],currentX,y,size,active?p.fg:p.muted,150,'left',active?720:430);
    currentX+=len+18;
    if(m!==d.modes.at(-1)){
      drawText(c,'→',currentX,y,29,p.muted,45);currentX+=48;
    }
  }
  if(d.unit)drawText(c,'单位  '+d.unit,end,y,wide?32:33,p.muted,Math.min(320,end-currentX),'right',550);
  line(c,x,y+52,end,y+52,alpha(p.fg,night?.32:poster?.93:.75),poster?5:2.2);
  if(!night&&!poster)line(c,x,y+59,end,y+59,p.axis+'93',1.25);
  c.restore();
}
function heading(g,composition){
  const {c,p,d,wide,poster}=g;
  const x=wide?108:86;
  const t=d.title||(d.modes.length===1?kindName[d.modes[0]]:'数据图解');
  if(wide&&t.length>8){
    const mid=Math.ceil([...t].length/2);
    drawText(c,[...t].slice(0,mid).join(''),x,244,74,p.fg,535,'left',p.weight,p.title);
    drawText(c,[...t].slice(mid).join(''),x,333,74,p.fg,535,'left',p.weight,p.title);
  }else{
    drawText(c,t,x,wide?280:337,wide?92:102,p.fg,wide?540:907,'left',p.weight,p.title);
  }
  if(poster){
    const xx=wide?106:89,y=wide?409:439;
    for(let i=0;i<13;i++)line(c,xx+i*16,y+12,xx+i*16+11,y-10,p.fg,4);
  }else if(wide){
    line(c,x+2,407,x+(composition?543:452),407,p.axis+'65',1.6);
  }
}
function legend(g,focus,progress){
  const {c,p,d,wide,poster}=g,n=d.items.length;
  const left=wide?113:93,right=wide?659:986;
  const useColumns=!wide&&n>4;
  const rows=useColumns?Math.ceil(n/2):n;
  const ymax=wide?937:1647;
  const spacing=Math.min(wide?111:97,(ymax-(wide?430:1230))/rows);
  const top=((wide?431:1223)+ymax-rows*spacing)/2;
  const width=useColumns?(right-left-47)/2:right-left;
  d.items.forEach((item,i)=>{
    const local=i%rows;
    const x=left+(useColumns?Math.floor(i/rows)*(width+47):0);
    const y=top+spacing*(local+.5),end=x+width;
    const complete=progress>=i,weight=i===focus?1:0;
    const color=p.colors[i];
    const r=Math.min(14,spacing*.165);
    const font=Math.min(wide?41:44,spacing*.46);
    const amount=item.raw+d.unit;
    c.save();c.globalAlpha*=complete?1:.55;
    const share=Math.min(width*.57,Math.max(120,font*.59*amount.length+16));
    mark(c,x+r,y,r,color,poster);
    if(weight)arc(c,x+r,y,r+6,0,tau,color,2.4);
    drawText(c,item.name,x+47,y,font,p.fg,width-share-68,'left',weight?730:510);
    drawText(c,amount,end,y,font,p.fg,share,'right',700,num);
    line(c,x,y+spacing/2,end,y+spacing/2,p.axis+'58',1.4);
    c.restore();
  });
}
function compositionBox(wide){
  return wide?{x:1283,y:581,r:319}:{x:540,y:821,r:304};
}
function ring(g,progress,fade=1){
  const {c,p,d,poster,night,wide}=g;
  const {x,y,r}=compositionBox(wide);
  const width=r*.36,outer=r+width/2;
  const focus=Math.min(d.items.length-1,Math.floor(progress));
  c.save();c.lineCap='butt';c.globalAlpha*=fade;
  arc(c,x,y,r,0,tau,p.axis+'23',width);
  for(let i=0;i<100;i++){
    const angle=i*tau/100;
    const extent=i%10===0?20:i%5===0?13:6;
    const dx=Math.sin(angle),dy=-Math.cos(angle);
    line(c,x+dx*(outer+11),y+dy*(outer+11),x+dx*(outer+11+extent),y+dy*(outer+11+extent),
      alpha(p.axis,i%5===0?.85:.52),i%5===0?2.4:1.3);
  }
  for(const [i,seg] of d.arcs.entries()){
    const t=clamp(progress-i);
    if(seg.startAngle===seg.endAngle)continue;
    const end=mix(seg.startAngle,seg.endAngle,cubicInOut(t));
    const color=p.colors[i];
    // The sector boundaries always encode the full supplied proportion.
    // A travelling highlight traces a complete but initially muted arc.
    arc(c,x,y,r,seg.startAngle,seg.endAngle,alpha(color,t>0?.67:.30),width);
    if(!t)continue;
    if(night){
      c.save();c.shadowColor=color+'67';c.shadowBlur=24;
      arc(c,x,y,r,seg.startAngle,end,color,width-6);
      c.restore();
    }
    arc(c,x,y,r,seg.startAngle,end,color,width);
    if(!poster)arc(c,x,y,r-width*.36,seg.startAngle,end,'#ffffff36',width*.062);
    if(i===focus&&progress<d.items.length){
      const dx=Math.sin(end),dy=-Math.cos(end);
      const edge=outer+11;
      mark(c,x+dx*edge,y+dy*edge,12,p.bg);
      mark(c,x+dx*edge,y+dy*edge,8,p.fg);
    }
  }
  const done=progress>=d.items.length;
  const entry=d.items[focus];
  const name=done?'合计':entry.name;
  const number=(done?d.total:entry.raw)+d.unit;
  const pulse=done?1:cubicOut(clamp((progress-focus)*4));
  const base=r*1.31;
  drawText(c,name,x,y-90,47,p.muted,base,'center',600);
  drawText(c,number,x,y+13+(1-pulse)*18,114,p.fg,base,'center',720,num);
  line(c,x-53,y+109,x+53,y+109,done?p.fg:p.colors[focus],8);
  c.restore();
}
function dots(g,progress,morph=null) {
  const {c,p,d,wide,poster}=g;
  const {x,y,r}=compositionBox(wide);
  const count=Number(d.total);
  const cols=Math.ceil(Math.sqrt(count)),rows=Math.ceil(count/cols);
  const gap=Math.min(122,(wide?718:670)/cols);
  const y0=y-gap*(rows-1)/2;
  let i=0;
  for(const [j,row] of d.items.entries()){
    const seg=d.arcs[j];
    for(let z=0;z<row.value;z++,i++){
      const targetX=x+(i%cols-(cols-1)/2)*gap,targetY=y0+gap*Math.floor(i/cols);
      let xx=targetX,yy=targetY,scale=1;
      if(morph!==null){
        const phase=cubicInOut(section(morph,.29*(i/count),.68+.29*(i/count)));
        const a=mix(seg.startAngle,seg.endAngle,(z+.5)/row.value);
        const R=r*(1+Math.sin(i*2.4)*.10);
        xx=mix(x+R*Math.sin(a),targetX,phase)+Math.sin(Math.PI*phase)*42;
        yy=mix(y-R*Math.cos(a),targetY,phase)-Math.sin(Math.PI*phase)*47;
        scale=mix(.38,1,phase)*cubicOut(section(morph,0,.16));
      }else {
        const local=clamp(progress-j);
        const offset=.66*z/row.value;
        scale=cubicOut(section(local,offset,offset+.34));
        if(scale<1)mark(c,targetX,targetY,gap*.36,p.colors[j]+'4a',poster);
      }
      if(scale>0)mark(c,xx,yy,gap*(poster?.385:.398)*scale,p.colors[j],poster);
    }
  }
}

function hero(g,active,pulse){
  const {c,p,d,wide,poster}=g;
  const row=d.items[active];
  const x=wide?113:89,y=wide?535:523;
  const amount=row.raw;
  const color=d.steps?(d.steps[active].total?p.accent:row.value<0?p.down:p.up):p.accent;
  const cap=wide?512:898;
  const unitWidth=d.unit?Math.min(195,Math.max(58,d.unit.length*40)):0;
  const unitSize=wide?42:48;
  const rise=11*(1-pulse);
  mark(c,x+12,y,12,color,poster);
  drawText(c,row.name,x+48,y,wide?56:58,p.fg,cap-48,'left',620,sans);
  const valueY=wide?704:654;
  const width=drawText(c,amount,x-6,valueY+rise,wide?157:151,color,cap-unitWidth-14,'left',730,num);
  if(d.unit)drawText(c,d.unit,x+width+12,valueY+29+rise,unitSize,p.fg,unitWidth,'left',560);
}
function cartesian(g,mode,v,fillAmount=1){
  const {c,p,d,wide,poster,night}=g;
  const n=d.items.length,water=mode==='waterfall';
  const values=water?d.steps.map(v=>v.to):d.items.map(d=>d.value);
  const lo=Math.min(...values,0),hi=Math.max(...values,0);
  const span=hi-lo||1;
  const [L,R,T,B]=wide?[820,1763,295,824]:[185,972,849,1445];
  const labelY=B+108;
  const Y=z=>B-(B-T)*(z-lo)/span;
  const margin=water?0:wide?53:45;
  const width=(R-L-2*margin)/(water?n:n-1);
  const X=i=>L+margin+(i+(water ? .5 : 0))*width;
  const target=section(v,.05,.845);
  const phase=water?mix(.53,n,section(v,0,.86)):(n-1)*target;
  const focus=Math.min(n-1,Math.floor(phase));
  const fraction=phase-focus;
  const progress=water?phase:focus+cubicInOut(section(fraction,.12,.96));
  hero(g,focus,cubicOut(section(fraction,0,.2)));
  for(const tick of ticks(lo,hi,5)){
    const y=Y(tick);
    const raw=String(+tick.toPrecision(12));
    line(c,L-9,y,R+12,y,alpha(p.axis,tick===0?.79:poster?.49:.34),tick===0?2.7:1.6,tick===0?[]:[5,7]);
    drawText(c,raw,L-28,y,wide?34:30,p.muted,wide?126:122,'right',520,num);
  }
  const glyph=(i,y,up,color,opacity)=>{
    const item=d.items[i];
    const align='center';
    const maxWidth=Math.min(wide?214:161,width*.88);
    c.save();c.globalAlpha*=opacity;
    const size=Math.min(40,Math.max(27,maxWidth*.27));
    const railY=y+(up?-1:1)*(water?35:49);
    const f=item.raw;
    c.font='660 '+size+'px '+num;
    // Label isolation prevents a steep adjacent segment obscuring the value.
    const w=Math.min(maxWidth,c.measureText(f).width);
    const left=X(i)-w/2;
    c.fillStyle=alpha(p.bg,.88);
    c.beginPath();c.roundRect(left-6,railY-size*.60,w+12,size*1.2,9);c.fill();
    drawText(c,f,X(i),railY,size,color,maxWidth,align,700,num);
    c.restore();
  };
  for(let i=0;i<n;i++){
    const x=X(i),isFocus=focus===i;
    const max=Math.min(wide?205:160,width*.85);
    const label=d.items[i].name;
    const split=label.length>Math.max(2,Math.floor(max/28));
    const size=Math.min(39,Math.max(28,max/2.7));
    const cut=split?Math.ceil(label.length/2):label.length;
    const align='center';
    const color=isFocus?p.fg:p.muted;
    drawText(c,label.slice(0,cut),x,labelY,size,color,max,align,isFocus?720:510);
    if(split)drawText(c,label.slice(cut),x,labelY+size*1.1,size,color,max,align,isFocus?720:510);
    if(isFocus)line(c,x-21,labelY-35,x+21,labelY-35,p.accent,5.5);
  }
  if(water){
    const w=width*.64;
    for(let i=0;i<n;i++){
      const t=clamp(progress-i);
      if(!t)continue;
      const x=X(i),a=d.steps[i],y0=Y(a.from),y1=Y(a.to);
      const color=a.total||i===0?p.accent:a.to<a.from?p.down:p.up;
      if(i)line(c,X(i-1)+w/2,Y(d.steps[i-1].to),x-w/2,Y(d.steps[i-1].to),p.axis,2.4,[6,5]);
      // Preserve the destination even during the growing wash.
      c.fillStyle=color+'39';c.fillRect(x-w/2,y0,w,y1-y0);
      const end=mix(y0,y1,cubicOut(t));
      if(night){
        const grad=c.createLinearGradient(x-w/2,y0,x+w/2,y1);
        grad.addColorStop(0,color+'80');grad.addColorStop(1,color);
        c.fillStyle=grad;
      }else c.fillStyle=color;
      c.fillRect(x-w/2,y0,w,end-y0);
      if(poster){
        c.lineWidth=3.7;c.strokeStyle=p.fg;
        c.strokeRect(x-w/2,y0,w,end-y0);
      }
      if(a.total||i===0){
        c.save();c.beginPath();c.rect(x-w/2,y0,w,end-y0);c.clip();
        for(let z=Math.min(y0,end)-w;z<Math.max(y0,end);z+=16)line(c,x-w/2,z,x+w/2,z+w,p.bg+'72',3);
        c.restore();
      }
      line(c,x-w/2,end,x+w/2,end,poster?p.fg:color,4);
      glyph(i,y1,y1<=y0,p.fg,cubicOut(section(t,.32,.86)));
    }
    return;
  }
  const curve=()=>{
    c.beginPath();
    if(mode==='area'){
      const graph=new MonotoneX(c);
      graph.lineStart();values.forEach((v,i)=>graph.point(X(i),Y(v)));graph.lineEnd();
    }else{
      values.forEach((v,i)=>i===0?c.moveTo(X(i),Y(v)):c.lineTo(X(i),Y(v)));
    }
  };
  const tip=X(progress);
  curve();stroke(c,p.accent+'4d',4);
  for(let i=0;i<n;i++)mark(c,X(i),Y(values[i]),6,p.accent+'71',poster);
  c.save();
  c.beginPath();c.rect(L-20,T-34,tip-L+22,B-T+68);c.clip();
  if(mode==='area'){
    c.save();c.globalAlpha*=fillAmount;
    curve();c.lineTo(X(n-1),Y(0));c.lineTo(X(0),Y(0));c.closePath();
    const fill=c.createLinearGradient(0,T,0,B);
    fill.addColorStop(0,p.accent+'ba');fill.addColorStop(1,p.accent+'19');
    c.fillStyle=fill;c.fill();
    if(!night){
      c.save();c.clip();
      for(let x=L-(B-T);x<R;x+=21)line(c,x,B,x+(B-T)*.5,T,p.accent+'73',2.3);
      c.restore();
    }
    c.restore();
  }
  curve();
  if(night){c.shadowColor=p.accent+'da';c.shadowBlur=17;}
  stroke(c,p.accent,poster?10:7);
  c.restore();
  for(let i=0;i<n;i++){
    if(progress<i-.001)continue;
    const x=X(i),y=Y(values[i]);
    const radius=i===focus?14:10;
    const up=i>0&&i<n-1?values[i]>=Math.min(values[i-1],values[i+1]):true;
    if(i===focus){
      const pulse=section(fraction,0,.82);
      arc(c,x,y,20+18*pulse,0,tau,alpha(p.accent,.7*(1-pulse)),2.7);
    }
    mark(c,x,y,radius+4,p.accent,poster);mark(c,x,y,radius-2,p.bg,poster);
    glyph(i,y,up,p.fg,1);
  }
}

function blendHex(a,b,t){
  return '#'+[1,3,5].map(i=>Math.round(mix(parseInt(a.slice(i,i+2),16),
    parseInt(b.slice(i,i+2),16),t)).toString(16).padStart(2,'0')).join('');
}
// Each category grows from zero in source order. The color phase starts
// after all labels have settled. Only matching columns change in that phase.
export function barFrame(d,u) {
  const {items,bar,theme}=d;
  const hasHighlight=bar.winners.length>0;
  const n=items.length;
  const last=hasHighlight?.65:.79;
  const grow=last/(1+.73*(n-1));
  const span=(last-grow)/(n-1);
  const fill=theme==='night'?'#7ed5eb':theme==='poster'?'#172c55':'#146781';
  const pigment=bar.color?highlightColors[bar.color]:fill;
  const on=cubicInOut(section(u,.765,.91));
  const rows=items.map((item,i)=>{
    const start=i*span;
    const shown=section(u+(i===0?.035:0),start,start+grow);
    const win=bar.winners.includes(i);
    return {shown:cubicOut(shown),opacity:cubicOut(section(shown,.38,.88)),
      color:win?blendHex(fill,pigment,on):fill,win};
  });
  let focus=0;
  for(let i=1;i<n;i++)if(rows[i].shown>0)focus=i;
  const summary=hasHighlight&&u>=.705;
  if(summary)focus=bar.winners[0];
  return {rows,focus,summary,on};
}
const columnBox=wide=>wide?[791,1795,292,830]:[175,985,858,1454];
// The scale is invariant for a single dataset. Draw it once with the paper
// texture to keep rasterization unchanged during out-of-order frame reads.
function columnGrid({c,d,p,wide,poster}){
  const [L,R,T,B]=columnBox(wide);
  const Y=x=>B-x*(B-T)/(d.bar.max||1);
  const axis=ticks(0,d.bar.max,5);
  for(const value of axis){
    const y=Y(value);
    line(c,L,y,R,y,alpha(p.axis,value===0?.9:poster?.54:.38),value===0?2.7:1.65,value===0?[]:[6,6]);
    drawText(c,String(+value.toPrecision(12)),L-21,y,wide?32:31,p.muted,wide?110:114,'right',540,num);
  }
}
function columnChart(g,u){
  const {d,c,p,wide,night,poster}=g;
  const {rows,focus,summary}=barFrame(d,u);
  const [L,R,T,B]=columnBox(wide);
  const n=rows.length;
  const band=(R-L)/n, bw=Math.min(wide?198:179,band*(n<4?.58:.63));
  const X=i=>L+(i+.5)*band, Y=x=>B-x*(B-T)/(d.bar.max||1);
  const label=summary&&d.bar.winners.length>1?'并列最高':d.items[focus].name;
  const cap=wide?531:898;
  const x=wide?111:89,y=wide?528:516;
  const row=d.items[focus];
  const unitWidth=d.unit?Math.min(183,Math.max(62,d.unit.length*44)):0;
  const categoryColor=night?'#7ed5eb':poster?'#172c55':'#146781';
  // The hero is always an observation, never an interpolated number.
  const pulse=summary?1:cubicOut(section(rows[focus].shown,0,.62));
  const tag=summary&&d.bar.winners.length===1?'最高  ·  '+label:label;
  c.save();
  const labelSize=wide?50:49;
  c.fillStyle=categoryColor;
  c.fillRect(x+2,y-16,9,33);
  drawText(c,tag,x+36,y,labelSize,p.fg,cap-37,'left',600);
  const vy=wide?691:653;
  const w=drawText(c,row.raw,x-7,vy+(1-pulse)*11,wide?178:150,p.fg,cap-unitWidth-15,'left',720,num);
  if(d.unit)drawText(c,d.unit,x+w+13,vy+30,wide?47:45,p.muted,unitWidth,'left',620);
  c.restore();
  rows.forEach(({shown,opacity,color},i)=>{
    const item=d.items[i],cx=X(i),y=Y(item.value*shown);
    const amount=item.raw;
    const h=B-y;
    const radius=poster?0:Math.min(14,bw*.10,h*.36);
    const left=cx-bw/2;
    c.save();
    if(h>0){
      c.beginPath();c.roundRect(left,y,bw,h,[radius,radius,0,0]);
      c.fillStyle=color;c.fill();
      c.clip();
      if(!poster){
        const shade=c.createLinearGradient(left,y,left,B);
        shade.addColorStop(0,'#ffffff0d');shade.addColorStop(.37,'#ffffff00');
        shade.addColorStop(.70,'#00162700');shade.addColorStop(1,'#00162736');
        c.fillStyle=shade;c.fillRect(left,y,bw,h);
        c.fillStyle='#ffffff39';c.fillRect(left,y,bw,5);
        if(night){
          c.beginPath();
          for(let z=0;z<h;z+=14){
            c.moveTo(left,y+z);c.lineTo(left+bw,y+z);
          }
          stroke(c,'#ffffff20',1.5);
        }
      }else{
        const hatchHeight=Math.min(36,h*.25);
        for(let z=-36;z<bw;z+=13)line(c,left+z,B,left+z+hatchHeight,B-hatchHeight,p.bg+'86',4);
      }
    }
    c.restore();
    if(shown>0){
      c.save();c.globalAlpha*=opacity;
      drawText(c,amount,cx,y-(wide?46:43),Math.min(wide?54:50,Math.max(33,band*.30)),p.fg,band*.90,'center',720,num);
      c.restore();
    }
    const maxWidth=band*.90;
    const label=[...item.name];
    const size=Math.min(wide?49:45,Math.max(30,band*.26));
    const cut=label.length*size>maxWidth?Math.ceil(label.length/2):label.length;
    const ty=B+(wide?79:80);
    drawText(c,label.slice(0,cut).join(''),cx,ty,size,p.fg,maxWidth,'center',620);
    if(cut<label.length)drawText(c,label.slice(cut).join(''),cx,ty+size*1.13,size,p.fg,maxWidth,'center',620);
  });
}

function panel(g,mode,v,morph){
  if(mode==='bar')return columnChart(g,v);
  const n=g.d.items.length;
  if(mode==='ring'||mode==='dots'){
    const progress=morph==null?mix(.56,n,section(v,0,.84)):n;
    const focus=progress===n?-1:Math.floor(progress);
    legend(g,focus,progress);
    if(mode==='ring')ring(g,progress);
    else if(morph!=null){
      if(morph<.34)ring(g,n,1-cubicInOut(section(morph,0,.34)));
      dots(g,n,morph);
    }else dots(g,progress);
  }else if(mode==='area'&&g.d.modes[g.d.modes.indexOf(mode)-1]==='line')
    cartesian(g,mode,1,cubicOut(section(v,0,.72)));
  else cartesian(g,mode,v);
}
// Pure normalized clock. The ring can reorganize into one dot per input
// unit. Other changes fade through the same headline without splicing digits.
export function frameState(d,u){
  const modes=d.modes,steps=modes.length;
  const time=clamp(u)*steps;
  const index=Math.min(steps-1,Math.floor(time));
  const v=time-index,mode=modes[index],previous=modes[index-1];
  const morph=previous==='ring'&&mode==='dots'?section(v,0,.73):null;
  const wipe=previous&&morph===null?cubicInOut(section(v,0,.19)):1;
  return {mode,index,previous,morph,wipe,v};
}
export default function build({T,scene,prompt,width,height,seconds=8,random}){
  const d=describe(prompt,seconds),p=palettes[d.theme],wide=width>height;
  const [W,H]=wide?[1920,1080]:[1080,1920];
  const poster=d.theme==='poster',night=d.theme==='night';
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const c=canvas.getContext('2d',{alpha:false});
  c.scale(width/W,height/H);
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;texture.generateMipmaps=false;texture.minFilter=T.LinearFilter;
  scene.background=texture;
  const bg=document.createElement('canvas');bg.width=width;bg.height=height;
  const b=bg.getContext('2d',{alpha:false});
  b.scale(width/W,height/H);
  const gradient=b.createRadialGradient(W*.72,H*.45,0,W*.64,H*.42,W*.79);
  gradient.addColorStop(0,p.wash);gradient.addColorStop(1,p.bg);
  b.fillStyle=gradient;b.fillRect(0,0,W,H);
  if(night){
    b.fillStyle=p.axis+'1d';
    for(let i=16;i<W;i+=33)for(let j=12;j<H;j+=33)b.fillRect(i,j,2,2);
  }else if(!poster){
    b.fillStyle=p.axis+'18';
    for(let i=0;i<26000;i++)b.fillRect(random(i*2)*W,random(i*2+1)*H,1.45,1.45);
  }
  const g={c,p,d,wide,poster,night,W,H};
  if(d.bar)columnGrid({...g,c:b});
  c.lineJoin='round';
  return ({u})=>{
    const {mode,previous,v,morph,wipe}=frameState(d,u);
    c.drawImage(bg,0,0,W,H);
    heading(g,mode==='ring'||mode==='dots');
    if(wipe<1&&previous==='line'&&mode==='area'){
      c.save();c.globalAlpha=1-wipe;cartesian(g,'line',1);c.restore();
      c.save();c.globalAlpha=wipe;panel(g,mode,v,morph);c.restore();
    }else if(wipe<.5){
      c.save();c.globalAlpha=1-2*wipe;panel(g,previous,1,null);c.restore();
    }else{
      c.save();
      c.globalAlpha=2*wipe-1;
      panel(g,mode,previous&&morph===null&&!(mode==='area'&&previous==='line')?section(v,.095,1):v,morph);
      c.restore();
    }
    header(g,wipe<.5?previous:mode);
    texture.needsUpdate=true;
  };
}
