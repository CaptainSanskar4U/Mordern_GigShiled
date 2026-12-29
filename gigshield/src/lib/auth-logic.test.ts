import test from 'node:test';
import assert from 'node:assert/strict';
import { canAccessCaseResource } from './auth-logic';

test('row-level ownership blocks User A from accessing User B case', () => {
  const userA = { userId: 'user-a' };
  const userB = { userId: 'user-b' };
  const userBCase = { id: 'case-b1', ownerId: userB.userId };

  assert.equal(canAccessCaseResource(userA, userBCase), false);
  assert.equal(canAccessCaseResource(null, userBCase), false);
  assert.equal(canAccessCaseResource(undefined, userBCase), false);
  assert.equal(canAccessCaseResource(userB, userBCase), true);
});
