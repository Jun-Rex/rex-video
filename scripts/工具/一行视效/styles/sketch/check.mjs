import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {describe,checkSource} from './scene.mjs';

const one=JSON.parse(readFileSync(new URL('style.json',import.meta.url))).example;
const two='手绘白板，标题「阳台种薄荷」，「备好花盆」→「播种」→「浇水」→「移到阳光下」→「观察发芽」→「长出叶片」';
assert.deepEqual(describe(one).steps,['写脚本','拍画面','剪掉停顿','导出成片']);
assert.deepEqual(describe(two).symbols,['plant','seedling','droplet','sun','search','leaf']);
const exact='手绘白板，标题「测试」，「对比 03 与 3」→「保留 4.20 秒！」→「结束」';
assert.deepEqual(describe(exact).steps,['对比 03 与 3','保留 4.20 秒！','结束']);
assert.deepEqual(describe('手绘白板：滤纸→水粉比 1:15→注水').steps,['滤纸','水粉比 1:15','注水']);
assert.deepEqual(describe('手绘白板「 甲 」「乙」').steps,[' 甲 ','乙']);
assert.deepEqual(describe('手绘白板「甲」「乙」').symbols,['pip','pip']);
assert.deepEqual(describe('手绘白板，标题「流程」，步骤「甲→乙」').steps,['甲','乙']);
for(const label of [one,two,exact]){
  checkSource(label,label);
  for(let duration=5;duration<=12;duration++){
    const {events,steps}=describe(label,duration);
    assert.deepEqual(events.map(e=>e.text),steps);
    assert.equal(events[0].start,0);
    for(const [i,event] of events.entries()){
      assert.ok(event.start<event.end && event.end<duration);
      if(i)assert.equal(event.start,events[i-1].end);
    }
  }
}
for(const changed of [exact.replace('03','3'),exact.replace('4.20','4.2'),exact.replace(' 03','03'),exact.replace('！',''),
  exact.replace('测试','测评'),exact.replace('→「结束」',''),exact.replace('「结束」','「末尾」→「结束」'),
  exact.replace('「保留 4.20 秒！」→「结束」','「结束」→「保留 4.20 秒！」')])
  assert.throws(()=>checkSource(exact,changed),/逐字/);
for(const invalid of ['手绘白板','「甲」','「甲」「」','「甲」→丙→「乙」','「甲」「乙」「丙','「甲」「乙」「丙」「丁」「戊」「己」「庚」',
  '「甲」「'+'乙'.repeat(21)+'」','「甲」「乙\n丙」','标题「」「甲」「乙」'])assert.throws(()=>describe(invalid));
console.log('OK · 3 inputs × 8 durations, 8 edits rejected, 9 malformed inputs rejected');
