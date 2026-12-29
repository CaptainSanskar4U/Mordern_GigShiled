import test from 'node:test';
import assert from 'node:assert/strict';
import { detectUrgentDanger } from './case-logic';
import { CreateCaseSchema, PasswordLoginSchema, RegisterSchema } from './validators';

test('auth and case creation validators reject invalid inputs and accept valid ones', () => {
  assert.equal(PasswordLoginSchema.safeParse({ email: 'not-an-email', password: 'password123' }).success, false);
  assert.equal(PasswordLoginSchema.safeParse({ email: 'rider@example.com', password: 'password123' }).success, true);
  assert.equal(RegisterSchema.safeParse({ email: 'rider@example.com', password: 'short' }).success, false);
  assert.equal(RegisterSchema.safeParse({ email: 'rider@example.com', password: 'StrongPassword123' }).success, true);

  assert.equal(
    CreateCaseSchema.safeParse({ category: 'false_complaint', title: 'ok', summary: 'short' }).success,
    false
  );
  assert.equal(
    CreateCaseSchema.safeParse({
      category: 'false_complaint',
      title: 'ID blocked after delivery',
      summary: 'Customer marked order missing even though handoff succeeded with confirmation.',
    }).success,
    true
  );
});

test('urgent danger detector catches English, Hindi, and Marathi threat signals', () => {
  assert.equal(detectUrgentDanger('The customer hit me and threatened to attack'), true);
  assert.equal(detectUrgentDanger('ग्राहक ने मुझे मारा और धमकी दी'), true);
  assert.equal(detectUrgentDanger('ग्राहकाने मला मारहाण केली आणि धमकी दिली'), true);
  assert.equal(detectUrgentDanger('Weekly payout was short by 300 rupees'), false);
});
