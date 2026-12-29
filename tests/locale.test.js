const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/locale.js');
const { locale } = globalThis.KOE;

test('Polish shift-21 messages translate the roster, weapon and named blast victim', () => {
  locale.setLanguage('pl');
  assert.equal(locale.t('machinegun'), 'karabin maszynowy');
  assert.match(locale.t('A black helicopter lands on the roof. Six blue and red Bastards rappel into the tower!'),
    /Sześciu Drabów/);
  assert.equal(locale.t('Koval is blasted out unconscious and covered in poo!'),
    'Koval zostaje wyrzucony nieprzytomny i pokryty kupą!');
  locale.setLanguage('en');
});

test('Polish Marcus progression and ability controls are translated', () => {
  locale.setLanguage('pl');
  assert.equal(locale.t('MAX LEVEL'), 'MAKS. POZIOM');
  assert.equal(locale.t('KUNGFURIIOR'), 'KUNGFURIIOR');
  assert.equal(locale.t('ORDER OUT'), 'WYJDŹ Z UKRYCIA');
  assert.equal(locale.t('Marcus Vale used Revival and restored all HP.'),
    'Marcus Vale użył Wznowienia i odzyskał wszystkie PŻ.');
  locale.setLanguage('en');
});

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
  assert.equal(locale.t('Jammed toilet'), 'Zatkana toaleta');
  assert.equal(locale.t('Unblock the toilet'), 'Udrożnij toaletę');
  assert.equal(locale.t('Extra Toilets Tier 1'), 'Dodatkowe toalety poziom 1');
  assert.equal(locale.t('Installing extra toilet'), 'Montaż dodatkowej toalety');
  assert.match(locale.t('🚽 The new WC door is open on floor 26!'), /nowe drzwi.*piętrze 26/i);
  assert.equal(locale.t('Another building project is already underway.'), 'Trwa już inny projekt budowlany.');
  assert.equal(locale.t('Canteen'), 'Stołówka');
  assert.equal(locale.t('Canteen Connection'), 'Połączenie stołówki');
  assert.match(locale.t('Install a shower, then click an eligible diner while they eat to add laxatives to their food.'), /środki przeczyszczające/);
  assert.equal(locale.t('Activate Poo-tion on Blobfish'), 'Aktywuj Kupoołkę na: Ryba glut');
  assert.equal(locale.t('Poo-tion activated: +250 joy.'), 'Kupoołka aktywowana: +250 radości.');
  assert.match(locale.t('WC break · 12 s left'), /pozostało 12 s/);
  assert.match(locale.t('Canteen meal · 19 s left'), /pozostało 19 s/);
  assert.match(locale.t('Janusz finished the WC break: +15 stamina.'), /Janusz.*\+15 energii/);
  assert.match(locale.t('Janusz finished the canteen meal: full HP. Next meal available next shift.'), /Janusz.*pełne zdrowie/);
  assert.match(locale.t('Janusz found both WCs full or unavailable and is looking for an elevator restroom.'), /Janusz.*dwa pełne/);
  assert.match(locale.t('Janusz found the WC unavailable and is trying another toilet.'), /Janusz.*niedostępne WC/);
  assert.match(locale.t('Janusz found both WCs unavailable and is looking for an elevator restroom.'), /Janusz.*dwa niedostępne WC/);
  assert.match(locale.t('Janusz found a long toilet queue and is trying another bathroom.'), /Janusz.*kolejkę/);
  assert.match(locale.t('Janusz knocked out Grażyna in a toilet queue brawl!'), /Janusz.*Grażyna.*bójce/);
  assert.match(locale.t('Canteen food poisoning at 1000 SHP! The mystery stew has won. Diners need toilets, then the exit.'), /Zatrucie w stołówce przy 1000 PK/);
  assert.match(locale.t('Canteen inspection at 500 SHP: the mystery stew passed. This time.'), /Kontrola stołówki przy 500 PK/);
  assert.match(locale.t('Mr. Nowak left poo in elevator S. Send a janitor!'), /kupa w windzie S/);
  assert.match(locale.t('🐕 Burek the dog VOMITED in service elevator S! No joy from that cab until a janitor cleans it.'), /wymioty w windzie serwisowej S/);
  assert.match(locale.t('🐕 Burek the dog wandered into the service elevator.'), /wchodzi do windy serwisowej/);
});

test('locale switches translate dynamic interface statuses and restore original English messages', () => {
  const source = 'FREE RESCUE TEAM · Cooldown: 17s.';
  locale.setLanguage('pl');
  assert.equal(locale.t(source), 'DARMOWA EKIPA RATUNKOWA · Odnowienie: 17s.');
  assert.match(locale.t('SHIFT 10 COMPLETE'), /ZMIANA 10 ZAKOŃCZONA/);
  assert.equal(locale.t('FULL SCREEN'), 'PEŁNY EKRAN');
  assert.equal(locale.t('EXIT FULL SCREEN'), 'WYJDŹ Z PEŁNEGO EKRANU');
  assert.equal(locale.t('CLOSE PANEL'), 'ZAMKNIJ PANEL');
  assert.equal(locale.t('CCTV · Animals and NPCs'), 'Monitoring · Zwierzęta i postacie');
  assert.equal(locale.t('CCTV target'), 'Cel monitoringu');
  assert.match(locale.t('CCTV tracking stopped · target no longer available.'), /cel monitoringu/);
  locale.setLanguage('en');
  assert.equal(locale.t(source), source);
  assert.equal(locale.t('Król Wind'), 'Król Wind');
  assert.throws(() => locale.setLanguage('unsupported'));
});

test('shared ride controls and love messages translate while preserving crew names', () => {
  locale.setLanguage('pl');
  assert.equal(locale.t('Board elevator F from your current floor'), 'Wsiądź do windy F z obecnego piętra');
  assert.equal(locale.t('Catch Burek the dog (+3 XP)'), 'Złap psa: Burek (+3 PD)');
  assert.equal(locale.t('Grażyna caught Zosia the chicken and earned 7 XP.'), 'Grażyna łapie kurę: Zosia i zdobywa 7 PD.');
  assert.equal(locale.t('Assigned: Grażyna · 45% complete'), 'Przydzielono: Grażyna · ukończono 45%');
  assert.equal(locale.t('Responder arriving · 12s'), 'Pomoc przybędzie za 12 s');
  assert.equal(locale.t('Disabled: purchase Fire Systems in Improvements to unlock ceiling sprinklers.'), 'Wyłączone: kup systemy przeciwpożarowe w ulepszeniach, aby odblokować zraszacze sufitowe.');
  assert.equal(locale.t('RELEASE STOP'), 'ZWOLNIJ STOP');
  assert.equal(locale.t('Trapped in elevator S · unconscious'), 'Uwięziony w windzie S · nieprzytomny');
  assert.equal(locale.t('Manager · Trapped in elevator S'), 'Kierownik · Uwięziony w windzie S');
  assert.equal(locale.t('BOARD AND STAY'), 'WSIĄDŹ I ZOSTAŃ');
  assert.equal(locale.t('LEAVE ELEVATOR'), 'WYJDŹ Z WINDY');
  const text = locale.t('Love in elevator F: Zbyszek and Grażyna found a spark. Full health and stamina; HR has left the chat.');
  assert.match(text, /Miłość w windzie F/);
  assert.match(text, /Zbyszek i Grażyna/);
  assert.match(text, /Pełne zdrowie i energia/);
  locale.setLanguage('en');
});

test('Polish fire controls keep lockdown and server-room instructions clear', () => {
  locale.setLanguage('pl');
  assert.equal(locale.t('GET EXTINGUISHER'), 'WEŹ GAŚNICĘ');
  assert.match(locale.t('USE FOAM · 3 CHARGES'), /3 ŁADUNKI/);
  assert.match(locale.t('FIRE LOCKDOWN: all elevators frozen. Everyone aboard stays inside until every fire is extinguished.'), /aż zgaśnie każdy pożar/);
  assert.match(locale.t('No non-server fires to extinguish. Server rooms need foam or firefighters.'), /piany albo strażaków/);
  locale.setLanguage('en');
});

test('security expansion names, dispatch actions and battle events translate dynamically', () => {
  locale.setLanguage('pl');
  assert.equal(locale.t('Mammoth Marauder'), 'Mamut szabrownik');
  assert.equal(locale.t('Scumbags'), 'Skumbagi');
  assert.match(locale.t('Challenge the Mammoth Marauder (stamina battle)'), /Mamutem szabrownikiem.*energ/i);
  assert.equal(locale.t('Escort out the scumbag (uses stamina)'), 'Wyprowadź: skumbag (zużywa energię)');
  assert.equal(locale.t('Mammoth Marauder left after five minutes.'), 'Mamut szabrownik odchodzi po pięciu minutach.');
  assert.equal(locale.t('Security Guard ran out of stamina in a security battle.'), 'Ochroniarz stracił całą energię podczas starcia z ochroną.');
  assert.equal(locale.t('THEFT · Stamina: 83/100 · Visit: 245s left'), 'KRADZIEŻ · Energia: 83/100 · Pozostały pobyt: 245 s');
  assert.equal(locale.t('Security requires shift 3, CCTV Cameras and a Security Booth.'), 'Ochrona wymaga zmiany 3, kamer monitoringu i posterunku ochrony.');
  locale.setLanguage('en');
});

test('security donut cravings, item actions and notifications translate', () => {
  locale.setLanguage('pl');
  assert.equal(locale.t('Craving donuts'), 'Ma ochotę na pączki');
  assert.equal(locale.t('DONUTS!'), 'PĄCZKI!');
  assert.equal(locale.t('Eat a donut (+60 stamina; clears cravings)'), 'Zjedz pączka (+60 energii; zaspokaja ochotę)');
  assert.equal(locale.t('Security Guard eats a donut: +60 stamina. Donut craving cleared.'), 'Ochroniarz zjada pączka: +60 energii. Zachcianka na pączki minęła.');
  assert.equal(locale.t('Security Guard is craving donuts. Movement speed reduced until a donut break.'), 'Ochroniarz ma ochotę na pączki. Ruch zwalnia do przerwy na pączka.');
  assert.equal(locale.t('Donut'), 'Pączek');
  locale.setLanguage('en');
});

test('office bullies names, harassment effects and visit status translate', () => {
  locale.setLanguage('pl');
  assert.equal(locale.t('Blobfish'), 'Ryba glut');
  assert.equal(locale.t('Dick'), 'Dick');
  assert.equal(locale.t('harassing · Harassed: 3 · Visit: 175s left'), 'nęka · Przypadki nękania: 3 · Pozostały pobyt: 175 s');
  assert.equal(locale.t('Blobfish harassed Grażyna: -15 mood.'), 'Ryba glut nęka: Grażyna (-15 nastroju).');
  assert.equal(locale.t('Dick is harassing Janusz'), 'Dick nęka: Janusz');
  assert.equal(locale.t('Blobfish started harassing Grażyna.'), 'Ryba glut zaczyna nękać: Grażyna.');
  assert.equal(locale.t('Dick started harassing Janusz.'), 'Dick zaczyna nękać: Janusz.');
  assert.equal(locale.t('Janusz vomited after being harassed by Blobfish. A janitor is needed.'), 'Janusz wymiotuje po nękaniu (Ryba glut). Potrzebny dozorca.');
  assert.equal(locale.t('uncleaned vomit'), 'nieposprzątane wymiociny');
  assert.equal(locale.t('Blobfish left after three minutes.'), 'Ryba glut odchodzi po trzech minutach.');
  assert.equal(locale.t('Escort out Blobfish (uses stamina)'), 'Wyprowadź: Ryba glut (zużywa energię)');
  assert.equal(locale.t('Escort out Dick (uses stamina)'), 'Wyprowadź: Dick (zużywa energię)');
  assert.match(locale.t('Blobfish and Dick arrived at 1,000 total SHP. Three minutes of unsolicited management advice!'), /Ryba glut i Dick.*1000 łącznych PK/);
  locale.setLanguage('en');
  assert.equal(locale.t('Blobfish'), 'Blobfish');
});

test('adult lovers arrival, private elevator and return-to-service messages translate', () => {
  locale.setLanguage('pl');
  assert.match(locale.t('An adult couple entered the lobby, looking for an empty elevator.'), /Dorosła para/);
  assert.equal(locale.t('LOVE · 12s'), 'MIŁOŚĆ · 12s');
  assert.match(locale.t('Love in elevator A! A private date: +600 joy over 12 seconds, -10% durability.'), /Miłość w windzie A.*600.*12.*10%/);
  assert.equal(locale.t('The elevator date is over. Elevator A is back in service.'), 'Randka w windzie zakończona. Winda A wraca do pracy.');
  locale.setLanguage('en');
});
