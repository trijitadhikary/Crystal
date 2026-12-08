import test from 'node:test';
import assert from 'node:assert/strict';
import { errorMessage } from '../src/lib/errors.js';

test('converts unknown failures into visible error messages', () => {
  assert.equal(errorMessage(new Error('network unavailable')), 'network unavailable');
  assert.equal(errorMessage('request rejected'), 'request rejected');
  assert.equal(errorMessage({ message: 'permission denied' }), 'permission denied');
  assert.equal(errorMessage(null), 'An unexpected error occurred.');
});
