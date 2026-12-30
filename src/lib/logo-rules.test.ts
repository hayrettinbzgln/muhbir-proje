import assert from 'node:assert/strict';
import { test } from 'node:test';

import { findSite, initials, logoUrls, type LogoSite } from './logo-rules.ts';

const site = (name: string, site_url: string, icon_url: string | null = null): LogoSite => ({ name, site_url, icon_url });
const haberturk = site('Habertürk', 'https://www.haberturk.com');
const euronews = site('Euronews', 'https://euronews.com');
const euronewsTr = site('Euronews Türkçe', 'https://tr.euronews.com');
const sites = [haberturk, euronews, euronewsTr];

test('önce kaynak adıyla bulunur (Türkçe harf ve büyüklük farkı önemsiz)', () => {
  assert.equal(findSite(sites, 'HABERTÜRK', 'https://baska.com/x'), haberturk);
});

test('ad yoksa haber adresinin alan adıyla, alt alan da sayılarak bulunur', () => {
  assert.equal(findSite(sites, '', 'https://spor.haberturk.com/haber/1'), haberturk);
  assert.equal(findSite(sites, 'Bilinmeyen', 'https://www.haberturk.com/haber/1'), haberturk);
  assert.equal(findSite(sites, '', 'https://tr.euronews.com/a'), euronewsTr);
});

test('benzer ama başka alan adı eşleşmez', () => {
  assert.equal(findSite(sites, '', 'https://sahtehaberturk.com/a'), null);
  assert.equal(findSite(sites, '', 'bozuk adres'), null);
  assert.equal(findSite([], 'Habertürk', 'https://haberturk.com'), null);
});

test('iki siteye birden uyuyorsa sonuç yok', () => {
  const twins = [site('Haber', 'https://a.com'), site('Haber', 'https://b.com')];
  assert.equal(findSite(twins, 'Haber', 'https://a.com/1'), null);
  const sameHost = [site('BBC Türkçe', 'https://bbc.com/turkce'), site('BBC', 'https://bbc.com')];
  assert.equal(findSite(sameHost, '', 'https://www.bbc.com/turkce/1'), null);
});

test('aynı sitenin iki kaydı tek site sayılır, simgesi olan seçilir', () => {
  const plain = site('Sabah', 'https://www.sabah.com.tr/#sehir');
  const withIcon = site('Sabah', 'https://www.sabah.com.tr', 'https://www.sabah.com.tr/i.png');
  assert.equal(findSite([plain, withIcon], 'Sabah', 'https://www.sabah.com.tr/balikesir/1'), withIcon);
  assert.equal(findSite([plain, withIcon], '', 'https://www.sabah.com.tr/balikesir/1'), withIcon);
});

test('simge adresleri: kayıtlı olan, sonra sitenin kendi dosyası', () => {
  assert.deepEqual(logoUrls(site('A', 'http://www.a.com/haber', 'https://cdn.a.com/i.png')), [
    'https://cdn.a.com/i.png',
    'https://www.a.com/apple-touch-icon.png',
  ]);
  assert.deepEqual(logoUrls(site('A', 'a.com')), ['https://a.com/apple-touch-icon.png']);
  assert.deepEqual(logoUrls(null), []);
});

test('baş harfler', () => {
  assert.equal(initials('Anadolu Ajansı'), 'AA');
  assert.equal(initials('Habertürk'), 'H');
  assert.equal(initials('Hürriyet'), 'Hü');
  assert.equal(initials('iklim haber'), 'İH');
  assert.equal(initials('5 Ocak'), '5O');
  assert.equal(initials(' '), '?');
});
