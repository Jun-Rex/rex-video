// Deterministic local intent extraction. Supported rigs are authored, not inferred.
const forms={
 laptop:/笔记本(?:电脑)?|手提(?:电脑|机)|电脑|便携电脑/,
 rocket:/火箭|运载器|发射器/,
 butterfly:/蝴蝶|彩蝶|飞蝶|蝶翼|蝶/,
 planet:/行星|星球|星体|土星|地球|木星|星环球/,
 bird:/飞鸟|小鸟|飞鹰|鸟|海鸥|雄鹰|燕子|燕|凤凰/
};
const colors = {玫瑰金:0xf99579,香槟金:0xffcf82,鎏金:0xffab37,金:0xffb940,黄铜:0xe99c38,银灰:0xb4bdcd,银白:0xf1f5ff,银:0xe0eaff,钛:0xaac2cc,青铜:0x93bfa7,古铜:0xc76532,铜:0xff853b,冰蓝:0x76eaff,天蓝:0x70d4ff,深蓝:0x174aa7,蓝:0x309cff,赤红:0xff3926,绯红:0xff2f42,朱红:0xf83421,红:0xff4535,橙:0xff7123,紫:0x9955ff,青:0x12eddd,白:0xffffff,黑:0x404054,薄荷绿:0x50e9ba,墨绿:0x156657,绿:0x24d381};
const normalized=s=>s.normalize('NFKC').replace(/\s+/g,'');
const numbers=['零','一','二','三','四','五','六','七','八','九','十','十一','十二','十三','十四','十五'];
const numeric=s=>s==='两'?2:/^\d+$/.test(s)?Number(s):numbers.indexOf(s);
export function duration(prompt){
 const text=normalized(prompt).replace(/秒针|[「『“‘"'《【]秒[」』”’"'》】]|(?:汉字|字符|钻进|钻入|输入|聚焦)秒/g,'').replace(/(\d)s(?![a-z])/gi,'$1秒');
 if(!text.includes('秒'))return 9;
 const m=text.match(/([+\-\d.零一二两三四五六七八九十百点半到至~]+)秒/);
 return m&&!/秒半|第[\d零一二两三四五六七八九十]+秒|秒.*秒/.test(text)?numeric(m[1]):-1;
}
const byName=Object.entries(forms);
function subjects(text){
 const words=new RegExp(byName.map(([,re])=>re.source).join('|'),'g');
 return [...text.matchAll(words)].map(m=>({kind:byName.find(([,re])=>re.test(m[0]))[0],i:m.index,word:m[0]}));
}

// Bind only a noun's modifiers and predicates. Keep ring, sky and background separate.
const tint='('+Object.keys(colors).sort((a,b)=>b.length-a.length).join('|')+')色?';
const before=new RegExp(tint+'$');
const after=new RegExp('^'+tint);
const predicate=/^(?:的?颜色|的?机身|的?主体)?(?:是|为|呈现?|设为|:|换成)/;
function bindings(text,mentions){
 const result={};
 let prev=0;
 for(const {kind,i,word} of mentions){
  const left=text.slice(prev,i).replace(/带(?:着|有)?白色(?:光|星)?环的?/g,'').replace(/(?:的|机械|金属|外壳|运载|鳞片|带环)+$/,'');
  prev=i+word.length;
  const right=text.slice(prev);
  const rhs=predicate.test(right)?right.replace(predicate,''):'';
  const match=left.match(before),pre=match?.[1],post=rhs.match(after)?.[1];
  if(match&&before.test(left.slice(0,match.index)))return {error:'「'+word+'」需要单一的已支持颜色'};
  if(!pre&&/色$/.test(left)||!post&&/^[^,。;]{1,5}色/.test(rhs))
   return {error:'无法识别「'+word+'」的主体颜色，请使用支持的色名'};
  for(const c of [pre,post]){
   if(!c)continue;
   if(result[kind]!=null&&result[kind]!==colors[c])return {error:'「'+word+'」的颜色冲突，请保留一种主体颜色'};
   result[kind]=colors[c];
  }
 }
 return result;
}
const controls={
 moon:/月|日落|太阳|夕阳|日出|落日|朝阳/,dive:/穿过|穿越|钻|穿行|穿梭|冲进/,
 spin:/环绕|绕行|环拍|环视|绕着|镜头绕/,slow:/缓缓|慢动作|慢慢/,
 pull:/拉远|后退|退后/,low:/仰拍|仰视/,glide:/俯冲|掠过|下坠/,
 ignite:/点火|喷焰|熄火/,fold:/收翅|折叠|合拢/,
 vortex:/逆向|相反|双螺旋/,whiteRing:/白色(?:光|星)?环/
};
// A negation can switch off one known action. Don't invert a whole sentence.
const neg=/不要|禁止|不需要|不用|不许|不能|不可|不得|没有|无需|避免|取消|禁用|[别不没无勿]/g;
const toggle=/^(?:再|让镜头|镜头|出现|显示|有|看到)*(穿过|穿越|钻|穿行|穿梭|冲进|环绕|绕行|环拍|环视|绕着|拉远|后退|退后|仰拍|仰视|月亮|月球|明月|点火|喷焰|俯冲|掠过|下坠|收翅|折叠|合拢|慢动作)/;
function actions(text){
 const off=new Set();
 let positive=text.replace(/(?:无|不要|不加|不用)(?:字(?:幕)?|文字)|特别|分别|不锈钢/g,' ')
  .replace(/(月亮|月球|明月)(不要|不能|别|不许|禁止)(?:出现|显示)/g,'$2$1');
 for(const m of positive.matchAll(neg)){
  const start=m.index+m[0].length,rest=positive.slice(start);
  const hit=rest.match(toggle);
  if(!hit&&/^(?:变|把|让[^,。;]+变|化成|重组|拼成)/.test(rest))return {error:'本场景必须变形，请指定要变成的目标，不能禁止变形'};
  if(!hit||/^[^,。;但只再]{0,8}(?:和|或|及|、|并且|升空)/.test(rest.slice(hit[0].length)))
   return {error:'无法确定否定范围「'+positive.slice(m.index,m.index+14).split(/[,。;]/)[0]+'」，请单独写明要关闭的镜头或动作'};
  off.add(Object.keys(controls).find(k=>controls[k].test(hit[1])));
  positive=positive.slice(0,m.index)+' '.repeat(m[0].length+hit[0].length)+positive.slice(start+hit[0].length);
 }
 const flags={};
 for(const [k,re] of Object.entries(controls)){
  flags[k]=re.test(positive);
  if(flags[k]&&off.has(k))return {error:'同一动作同时要求开启和关闭「'+positive.match(re)[0]+'」，请保留一种要求'};
 }
 if(off.has('ignite')&&/升空/.test(text))return {error:'无法分别控制火箭升空和熄火时序'};
 return flags;
}
const flight=kind=>kind==='bird'||kind==='butterfly';
const flap=/(?:振翅|扑翼|展翅|拍打?|扇动?|扑扇|扑动|挥动|振动)(?:了|动)?(?:翅膀|双翼|翅|翼)?/;
const flapBefore=new RegExp(flap.source+'(?:共|连续)?$');
const flapAfter=new RegExp('^'+flap.source);
function beats(text,b,spin){
 let n=0;
 for(const m of text.matchAll(/([+\-\d.零一二两三四五六七八九十百点半到至~几多整]+)(?:下|次|回|遍|圈|周|度)/g)){
  const left=text.slice(0,m.index),right=text.slice(m.index+m[0].length);
  // film.js adds one 360-degree orbit for spin, with no arbitrary turn count.
  if(spin&&/^(?:[一1]整?[圈周]|360度)$/.test(m[0])&&/(?:环绕|绕行|环拍|环视|镜头绕)$/.test(left))continue;
  if(!flapBefore.test(left)&&!flapAfter.test(right)){
   if(/(?:圈|周|度)$/.test(m[0])&&!/(?:镜头|绕|旋转|转动)[^,;。]{0,8}$/.test(left))continue;
   return -1;
  }
  if(n||!flight(b.kind)||m.index<b.i||!/[下次回]$/.test(m[0]))return -1;
  n=numeric(m[1]);
  if(n<1||n>6)return -1;
 }
 return n;
}
const transform=/拼(?:装)?成|拼出|化(?:身)?[为成]|变(?:身)?[成为]|组(?:装)?成|聚成|展开成|组合为|汇成|卷成|重组为|缠成|折成|扣成|变作|变回|→|->/;
export function plan(prompt) {
 const text=normalized(prompt),seconds=duration(text),m=subjects(text);
 // An exploded object, passage through its parts and an emerging subject also
 // describe one transformation. A mere pair of subjects is still ambiguous.
 const emergence=m.length===2&&/穿过|穿越|穿行|钻进|穿梭/.test(text.slice(m[0].i,m[1].i))
   &&/零件|碎片|部件|齿轮|机械结构|机械装置|机芯|机械内部/.test(text.slice(m[0].i,m[1].i))
   &&/飞出|冲出|出现|浮现|显现/.test(text.slice(m[1].i));
 const pivot=text.match(transform)?.index??(/从[^,。;]+到/.test(text)?text.indexOf('到',text.indexOf('从')):emergence?m[0].i+m[0].word.length:-1);
 const a=m[0],b=m.find(x=>x.kind!==a?.kind&&x.i>pivot);
 const reject=reason=>({prompt,error:reason,forms:Object.keys(forms),next:'studio/SKILL.md'});
 if(seconds<5||seconds>15||!Number.isInteger(seconds))return reject('时长范围为 5 至 15 整秒，只能指定一次总时长');
 const flags=actions(text);
 if(flags.error)return reject(flags.error);
 if(!a||!b||a.i>pivot||m.some(x=>x.kind!==a.kind&&x.kind!==b.kind))
  return reject('需要两个可辨认的不同形态，按「起点变成终点」描述。其他题材需由 Agent 写新场景。');
 const from=a.kind,to=b.kind;
 const target=text.slice(pivot,b.i);
 if(/旁边|远处|背景|同时出现|同框/.test(target)||/^(?:变|化|拼|聚|组)[^,。;]+[,。;]/.test(target)||transform.test(text.slice(b.i)))
  return reject('仅支持一次主体变形，不能用旁景替代目标或多次变形');
 if(/[二两三四五六七八九十2-9]\d*[台枚只个颗架]|[1-9]\d+[台枚只个颗架]|一群|一对(?:飞鸟|蝴蝶)/.test(text))
  return reject('仅支持一个起始物和一个目标物');
 if(/双色|渐变色|多色|彩虹色|相间|色[和与、][^,。;]{1,4}色/.test(text))return reject('同一物体只支持一种主体颜色，请将颜色分别写在物体前');
 if(/(?<!白)色(?:光|星)环/.test(text)||flags.whiteRing&&from!=='planet'&&to!=='planet')
  return reject('只有行星支持单独指定白色光环，其他环色无法单独控制');
 const bound=bindings(text,m);
 if(bound.error)return reject(bound.error);
 const sky=/玻璃台|镜面台|展台/.test(text)?'studio':/海面|大海|海上/.test(text)?'ocean':/雪(?!白|亮)/.test(text)?'snow':/太空|深空|宇宙/.test(text)?'space':/晨光|夕阳|日落|落日|晚霞|黄昏|晨曦|日出|朝阳|黎明|破晓/.test(text)?'sunset':/紫夜|梦幻/.test(text)?'violet':'night';
 const direction=/右上/.test(text)?1:/左上/.test(text)?-1:0;
 if(/[左右]下/.test(text)||direction&&(/左上/.test(text)&&/右上/.test(text)||!flight(to)))return reject('飞行方向只支持结尾的飞鸟或蝴蝶，左上或右上二选一');
 const wingbeats=beats(text,b,flags.spin);
 if(!wingbeats&&/(?:振翅|扑翼|展翅|扇翅|拍翅膀|扇动翅膀)(?:次数|共|连续|[×x*：:])?[\d零一二两三四五六七八九十]/.test(text))
  return reject('振翅要写明次数和单位，例如「振翅三次」');
 if(wingbeats<0)return reject('只能指定结尾飞鸟或蝴蝶振翅 1 至 6 次，环绕只支持一周，其他动作不能指定次数或角度');
 if(!flight(to)&&/振翅|扑翼|扇翅/.test(text.slice(b.i)))return reject('振翅需要飞鸟或蝴蝶作为目标');
 if(flags.fold&&!flight(from))return reject('收翅只支持起始飞鸟或蝴蝶');
 if(/镜头(?:保持)?静止|固定镜头|俯拍|推近|拉近|锁定镜头/.test(text))return reject('不支持静止、俯拍或推近镜头，可选仰拍、穿越、环绕或拉远');
 if(flags.ignite&&(from!=='rocket'&&to!=='rocket'||/熄火/.test(text)&&from!=='rocket'||to!=='rocket'&&/点火|喷焰/.test(text.slice(b.i))))return reject('起始火箭可熄火，目标火箭可点火');
 if(to==='rocket'&&/升空/.test(text))flags.ignite=true;
 return {prompt,seconds,fps:30,from,to,sky,
  start:bound[from]??0xc8d5e1,end:bound[to]??0xffb940,
  ...flags,direction,wingbeats,
  foley:({rocket:'launch',butterfly:'wing',bird:'wing',planet:'orbit',laptop:'dock'})[to],
  scope:'按封装模型和动作组合渲染。其他修饰语、部件指定与物理因果均不保证，检查 plan.json。'};
}
