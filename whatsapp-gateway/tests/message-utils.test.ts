import { test } from 'node:test';
import assert from 'node:assert';
import { unwrapActualMessage, getNormalizedWAMessage, exceedsMediaLimit } from '../src/message-utils.js';

test('unwrapActualMessage returns standard message directly', () => {
  const msg = { conversation: 'Hello world' };
  const unwrapped = unwrapActualMessage(msg as any);
  assert.deepStrictEqual(unwrapped, msg);
});

test('unwrapActualMessage unwraps ephemeralMessage', () => {
  const inner = { imageMessage: { caption: 'Assignment screenshot' } };
  const msg = {
    ephemeralMessage: {
      message: inner,
    },
  };
  const unwrapped = unwrapActualMessage(msg as any);
  assert.deepStrictEqual(unwrapped, inner);
});

test('unwrapActualMessage unwraps viewOnceMessage and viewOnceMessageV2', () => {
  const innerImg = { imageMessage: { url: 'https://whatsapp.net/img.jpg' } };
  const v1 = {
    viewOnceMessage: {
      message: innerImg,
    },
  };
  assert.deepStrictEqual(unwrapActualMessage(v1 as any), innerImg);

  const innerDoc = { documentMessage: { fileName: 'homework.pdf' } };
  const v2 = {
    viewOnceMessageV2: {
      message: innerDoc,
    },
  };
  assert.deepStrictEqual(unwrapActualMessage(v2 as any), innerDoc);
});

test('unwrapActualMessage handles nested ephemeral and viewOnce wrappers', () => {
  const innerImg = { imageMessage: { caption: 'Disappearing view once homework' } };
  const nested = {
    ephemeralMessage: {
      message: {
        viewOnceMessage: {
          message: innerImg,
        },
      },
    },
  };
  assert.deepStrictEqual(unwrapActualMessage(nested as any), innerImg);
});

test('getNormalizedWAMessage produces WAMessage with unwrapped message', () => {
  const innerDoc = { documentMessage: { fileName: 'lab.pdf' } };
  const waMsg: any = {
    key: { remoteJid: '120363028392039203@g.us', id: 'MSG123' },
    message: {
      viewOnceMessage: {
        message: innerDoc,
      },
    },
  };

  const normalized = getNormalizedWAMessage(waMsg);
  assert.strictEqual(normalized.key.id, 'MSG123');
  assert.deepStrictEqual(normalized.message, innerDoc);
});

import { resolveSenderJid } from '../src/message-utils.js';
test('resolveSenderJid prefers the phone number over a LID', () => {
  assert.equal(resolveSenderJid({ remoteJid: '1@lid', senderPn: '2348012345678@s.whatsapp.net' }, false), '2348012345678@s.whatsapp.net');
  assert.equal(resolveSenderJid({ remoteJid: '1@lid' }, false), '1@lid');
  assert.equal(resolveSenderJid({ remoteJid: 'g@g.us', participant: '1@lid', participantPn: '234801@s.whatsapp.net' }, true), '234801@s.whatsapp.net');
  assert.equal(resolveSenderJid({ remoteJid: '234801@s.whatsapp.net' }, false), '234801@s.whatsapp.net');
});

import { summariseGroups } from '../src/message-utils.js';
test('summariseGroups lists only administrators, preferring phone numbers', () => {
  const out = summariseGroups({
    'g1@g.us': { id: 'g1@g.us', subject: 'CSC 101', participants: [
      { id: '1@lid', phoneNumber: '234801@s.whatsapp.net', admin: 'superadmin' },
      { id: '234802@s.whatsapp.net', admin: null },
      { id: '234803@s.whatsapp.net', admin: 'admin' },
    ] },
  });
  assert.deepEqual(out, [{ jid: 'g1@g.us', subject: 'CSC 101', size: 3, admins: ['234801@s.whatsapp.net', '234803@s.whatsapp.net'], members: ['234801@s.whatsapp.net', '234802@s.whatsapp.net', '234803@s.whatsapp.net'] }]);
});

test('oversized attachments are spotted before download', () => {
  assert.equal(exceedsMediaLimit(20, 10), true);
  assert.equal(exceedsMediaLimit({ toString: () => '20', valueOf: () => 20 }, 10), true);
  assert.equal(exceedsMediaLimit(10, 10), false);
  assert.equal(exceedsMediaLimit(undefined, 10), false);
});
