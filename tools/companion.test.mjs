import test from 'node:test'
import assert from 'node:assert/strict'
import { composePrompt, pointAt, targetFor } from '../apps/overlay/companion.mjs'
import { providerRank, wordsFromTsv } from '../packages/dsh-assistant/screen-text.js'

test('keep current selection ahead of preferred providers without inventing models', () => {
  const groups = [{id:'other'}, {id:'custom',name:'OpenCode Go'}, {id:'deepseek-official'}, {id:'current'}]
  groups.sort((a,b) => providerRank(a,'current') - providerRank(b,'current'))
  assert.deepEqual(groups.map(x => x.id), ['current','deepseek-official','custom','other'])
})

test('OCR reports word centers and discards low confidence noise', () => {
  const row = '5\t1\t1\t1\t1\t1\t20\t30\t60\t10\t'
  assert.equal(wordsFromTsv(row+'90\tExport\n'+row+'2\tNoise'), '50,35 Export')
  assert.match(wordsFromTsv(''), /No readable/)
})

test('a dense screen retains the words nearest the resting pointer', () => {
  const tsv = Array.from({length:400}, (_,i) => [5,1,1,1,1,1,i,0,2,2,92,'word'+i].join('\t')).join('\n')
  const lines = wordsFromTsv(tsv, {x:400,y:1}).split('\n')
  assert.equal(lines.length,300)
  assert.equal(lines.at(-1),'400,1 word399')
})

test('pointer handover validates coordinates, centers boxes and expires', async () => {
  const target = targetFor({kind:'box',x:20,y:10,width:60,height:20},100,80)
  assert.equal(target.x,0.5)
  assert.equal(target.y,0.25)
  assert.equal(targetFor({kind:'circle',x:-1,y:2},100,100),null)
  assert.equal(targetFor({kind:'label',x:3,y:2},100,100),null)
  assert.equal(targetFor({kind:'arrow',toX:5,toY:7},10,10).y,0.7)
  await assert.rejects(pointAt({...target,at:0}), /fresh highlight/)
})

test('no automatic memory and no silent truncation', () => {
  assert.equal(composePrompt('hello',''),'hello')
  assert.match(composePrompt('hello','Use metric units'), /Use metric units.*hello/s)
  assert.throws(() => composePrompt('a'.repeat(8000),'units'), /Shorten/)
})
