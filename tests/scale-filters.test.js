i import test from 'node:test'
import assert from 'node:assert/strict'
import { matchesScaleFilter as match } from '../src/domain.js'

test('scale filters combine month, assignee and status, including a partially assigned Saturday', () => {
  const row = {data:'2027-01-02',p1:'Ana',p2:null}
  assert.equal(match(row,'saturday',{period:'2027-01',assignee:'Ana',shiftStatus:'pending'}),true)
  assert.equal(match(row,'saturday',{period:'2027-02'}),false)
  assert.equal(match(row,'saturday',{assignee:'Hugo'}),false)
  assert.equal(match(row,'saturday',{shiftStatus:'assigned'}),false)
  assert.equal(match({...row,p2:'Hugo'},'saturday',{assignee:'Hugo',shiftStatus:'assigned'}),true)
  assert.equal(match(row,'sunday',{shiftStatus:'assigned'}),true)
})
test('CSC and holidays respect the same filters, including vacation conflicts', () => {
  const vac = [{pessoa:'Ana',inicio:'2027-01-01',fim:'2027-01-10'}]
  assert.equal(match({data:'2027-01-04',nome:'Ana'},'csc',{shiftStatus:'conflict',assignee:'Ana'},vac),true)
  assert.equal(match({data:'2027-01-01',pessoa:'Ana'},'holiday',{shiftStatus:'conflict'},vac),true)
  assert.equal(match({data:'2027-01-01',pessoa:null},'holiday',{shiftStatus:'pending'}),true)
  assert.equal(match({data:'2027-01-11',nome:'Ana'},'csc',{shiftStatus:'conflict'},vac),false)
  assert.equal(match({data:'2027-01-02',p1:'Hugo',conflict:true},'sunday',{shiftStatus:'conflict'},vac),true)
  assert.equal(match({data:'2027-01-02',p1:'Hugo'},'sunday'),true)
})
