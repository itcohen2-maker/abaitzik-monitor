'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs');
fs.existsSync = () => true;
const f = require('../lib/football.js');
const yes = ['כדורגל', 'וואטסאפ\nכדורגל', 'וואטסאפ\nכדורגל תמשיך\n\n(ההקשר: ההודעה האחרונה)', 'הודעה\nכדורגל העברתי 50', 'משימה: כדורגל עדכון',
  'וואטסאפ\nבהמשך להודעה שלך בוואטסאפ: "דף 50"\nכדורגל', 'וואטסאפ\n🎙️ הודעה קולית מוואטסאפ: כדורגל, מה קורה', 'הערה\nבקשר לתשובה מקלוד\n‏כדורגל'];
const no = ['ליד דרך ריל המשחקים\nכדורגל לילדים', 'ליד מהאתר\nשם: א\nכדורגל', 'וואטסאפ\nמה עם הלידים', 'וואטסאפ\nכדורגלן', 'וואטסאפ\nיש היום כדורגל בטלוויזיה', ''];
test('football wakes only on his own word', () => {
  yes.forEach((t) => assert.equal(f.hit([{ text: t }]), true, t));
  no.forEach((t) => assert.equal(f.hit([{ text: t }]), false, t));
  assert.equal(f.hit([{ text: 'הקלטה', note: 'תמלול: כדורגל, תמשיך' }]), true);
  assert.equal(f.hit([{ text: 'הקלטה', note: 'תמלול: מה עם הלידים' }]), false);
  assert.deepEqual(f.promptLines([{ text: 'מה המצב' }]), []);
});
