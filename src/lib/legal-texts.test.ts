import assert from 'node:assert/strict';
import { test } from 'node:test';

import { SUPPORT_EMAIL, SUPPORT_MAIL_URL } from '../constants/app-info.ts';
import { PRIVACY_POLICY, TERMS_OF_USE, type LegalText } from './legal-texts.ts';

const TEXTS: LegalText[] = [PRIVACY_POLICY, TERMS_OF_USE];
const sentences = (text: LegalText) => text.sections.flatMap((s) => [s.title, ...s.blocks.flat()]);

test('boş bölüm, boş paragraf ve yinelenen başlık yok', () => {
  for (const text of TEXTS) {
    assert.ok(text.title && /^\d{1,2} \p{L}+ 20\d\d$/u.test(text.effectiveDate));
    assert.ok(text.sections.length > 5);
    for (const section of text.sections) {
      assert.ok(section.blocks.length > 0, section.title);
      for (const block of section.blocks) assert.ok(block.length > 0, section.title);
    }
    for (const sentence of sentences(text)) assert.equal(sentence, sentence.trim());
    assert.ok(sentences(text).every((s) => s.length > 0));
    const titles = text.sections.map((s) => s.title);
    assert.equal(new Set(titles).size, titles.length);
  }
});

test('destek adresi iki metinde de var', () => {
  for (const text of TEXTS) assert.ok(sentences(text).join('\n').includes(SUPPORT_EMAIL), text.title);
  assert.equal(SUPPORT_MAIL_URL, `mailto:${SUPPORT_EMAIL}?subject=Muhbir%20destek`);
});

test('reklamsız ya da ücretsiz kalma sözü verilmez', () => {
  for (const text of TEXTS) {
    for (const sentence of sentences(text).flatMap((s) => s.split(/(?<=[.!?])\s+/))) {
      if (!/reklam|ücretsiz/i.test(sentence)) continue;
      assert.doesNotMatch(sentence, /asla|hiçbir zaman|her zaman|daima|sonsuza|olmayacak|göstermeyeceğiz|kalacak/i);
    }
  }
});

test('iki metin tarafsız ve resmî dilde: "sen" ya da "siz" hitabı yok', () => {
  // "hesabın", "cihazın", "verilerin" gibi sözcükler tamlama da olabildiği için listede yok
  const address =
    /^(sen|seni|sana|sende|senden|senin|seninle|sence|siz|sizi|size|sizin|sizinle|şehrin|şehrini|şehrinin|adın|adını|şifren|şifreni|e-postan|e-postanı|telefonun|telefonunun|telefonunda|telefonuna|takiplerin|hakların|istersen|isterseniz|dilersen|yaz|yazın|aç|oku|yapma|paylaşma|verme)$/;
  // Fiil çekimleri: "silebilirsin", "okursun", "silersen", "girdiysen"
  const verb = /(ebilir|abilir|er|ar|ır|ir|ur|ür|yor|mış|miş|muş|müş|acak|ecek)(sın|sin|sun|sün|sınız|siniz|sunuz|sünüz)$|(ırsan|irsen|ursan|ürsen|arsan|ersen|yorsan|dıysan|diysen|duysan|düysen|mazsan|mezsen)$/;
  for (const text of TEXTS) {
    for (const sentence of sentences(text)) {
      for (const word of sentence.toLocaleLowerCase('tr').match(/[\p{L}-]+/gu) ?? []) {
        assert.ok(!address.test(word) && !verb.test(word), `${text.title}: "${word}" — ${sentence}`);
      }
    }
  }
  assert.ok(address.test('şehrin') && verb.test('silebilirsin') && verb.test('girdiysen'));
});
