import assert from 'node:assert/strict';
import {journeySteps,journeyView} from '../public/journey.js';
assert.deepEqual(journeySteps.map(step=>step.id),['distribution','renewal','location','hotspot','cases']);
for(const step of journeySteps)assert(step.question&&step.description&&step.action&&step.next);
for(const previous of ['building','hotspot']){
  for(const step of ['distribution','renewal','location'])assert.equal(journeyView(step,previous),'building');
  assert.equal(journeyView('hotspot',previous),'hotspot');
  assert.equal(journeyView('cases',previous),previous);
}
console.log('PASS: five research stages, non-hotspot stages always use individual houses, 100m view confined to hotspot/context');
