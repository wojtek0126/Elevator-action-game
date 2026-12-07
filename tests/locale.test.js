const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/locale.js');
const { locale } = globalThis.KOE;

test('Polish event translations preserve names, money, severity and actionable emergency instructions', () => {
  locale.setLanguage('pl');
  const fine = locale.t('💢 Janusz is FURIOUS about the trip! Fined $125 and -150 joy.');
  assert.match(fine, /Janusz/);
  assert.match(fine, /\$125/);
  assert.match(fine, /-150/);
  const injury = locale.t('🩹 Grażyna has a serious injury on floor 13!');
  assert.match(injury, /Grażyna/);
  assert.match(injury, /ciężkie/);
  assert.match(injury, /13/);
  const overdose = locale.t('Mr. Nowak has overdosed. Send a medic to stabilize them, then call an ambulance.');
  assert.match(overdose, /przedawkowania/);
  assert.match(overdose, /stabilizacji/);
  assert.match(overdose, /karetkę/);
  assert.match(locale.t('🔥 The photocopier tried to print a barbecue invitation. It supplied the barbecue. Call the Fire Brigade!'), /Wezwij straż pożarną/);
  assert.match(locale.t('🩹 Grażyna stabilized. Waiting for the ambulance...'), /karetkę/);
});

test('locale switches translate dynamic interface statuses and restore original English messages', () => {
  const source = 'FREE RESCUE TEAM · Cooldown: 17s.';
  locale.setLanguage('pl');
  assert.equal(locale.t(source), 'DARMOWA EKIPA RATUNKOWA · Odnowienie: 17s.');
  assert.match(locale.t('SHIFT 10 COMPLETE'), /ZMIANA 10 ZAKOŃCZONA/);
  locale.setLanguage('en');
  assert.equal(locale.t(source), source);
  assert.equal(locale.t('Król Wind'), 'Król Wind');
  assert.throws(() => locale.setLanguage('unsupported'));
});

test('shared ride controls and love messages translate while preserving crew names', () => {
  locale.setLanguage('pl');
  assert.equal(locale.t('BOARD AND STAY'), 'WSIĄDŹ I ZOSTAŃ');
  assert.equal(locale.t('LEAVE ELEVATOR'), 'WYJDŹ Z WINDY');
  const text = locale.t('Love in elevator F: Zbyszek and Grażyna found a spark. Full health and stamina; HR has left the chat.');
  assert.match(text, /Miłość w windzie F/);
  assert.match(text, /Zbyszek i Grażyna/);
  assert.match(text, /Pełne zdrowie i energia/);
  locale.setLanguage('en');
});
