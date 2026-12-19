'use strict';
// 19.12.2026: private messages are split before anything is sent. Run: node tests/dm-class.test.js
const assert = require('assert');
const C = require('../lib/dm-class.js');
const is = (kind, texts, o) => assert.strictEqual(C.classify(Object.assign({ who: 'x', plat: 'instagram', texts: [].concat(texts) }, o)).kind, kind, kind + ': ' + texts);
// the real messages of 19.12
is('crowd', 'שלח לי את הנוסח'); is('crowd', ['שלח לי את הנוסח', 'Following', 'Following']); is('crowd', 'חשוד'); is('crowd', 'משחק'); is('crowd', 'בוט'); is('crowd', '');
is('warm', 'לא אני רוצה שתשלח את הריפואים האלו יש לי משחק שבניתי בתלת מימד ואני רוצה להחיות אותו יותר חסר לי בעיקרון סביבה וריג טוב לאובייקטים');
is('crowd', 'להתחלה', { plat: 'messenger' }); is('crowd', 'Get started', { plat: 'messenger' });
is('stuck', ['', 'לא נשלח ימאח']); is('stuck', 'היי, לא קבלתי את ההודעה.');
is('offer', 'היי איציק! כאן ליעד מטאסקאפ. מקבלים הצעות מחיר מנותני שירות. חשבנו על שיתוף פעולה פשוט, עד 500 ש"ח');
is('hot', 'כמה עולה לבנות אפליקציה?'); is('hot', 'תתקשר אליי 050-1234567'); is('hot', ['חשוד', '0501234567']);
// after a person answered, everything counts: one word, a video
is('warm', 'Unity', { talk: true }); is('warm', '', { talk: true }); is('crowd', 'Following', { talk: true });
is('warm', 'אני צריך אתר לעסק שלי'); is('warm', 'גם אני חליתי ואתה נותן לי כוח'); is('warm', 'היי', { plat: 'messenger' });
is('crowd', 'Hey, click below and I will send you the guide for your business', { bot: true }); is('crowd', 'בדיקה של מערכת', { who: 'itsolution.ai' });
const tpl = (t) => ({ attachments: { data: [{ generic_template: { title: 'x', cta: [{ title: t }] } }] } });
is('crowd', 'כן, תשלח לי עכשיו את המדריך החדש על העסק', { btn: C.buttons([tpl('כן, תשלח לי עכשיו את המדריך החדש על העסק')]) });
const mine = () => true;
assert.ok(C.talked([{ message: 'אפשר לקבל סרטון קצר?' }], mine)); assert.ok(!C.talked([tpl('a')], mine));
assert.ok(!C.talked([{ message: 'היי, כאן איציק. ביקשת את נוסח החקירה ולא הספקתי' }], mine)); assert.ok(!C.talked([{ message: '🔥' }], mine));
console.log('dm-class ok');
