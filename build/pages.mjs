import { readFileSync, writeFileSync } from 'node:fs';
import { UI_TEXT } from '../docs/lib/i18n.js';

const root = 'https://iggykimi.github.io/pbz-save-analyzer/';
const pages = { en: root, es: root + 'es.html' };
const template = readFileSync(new URL('page.html', import.meta.url), 'utf8');
const save = (file, content) => writeFileSync(new URL('../docs/' + file, import.meta.url), content);

for (const [lang, url] of Object.entries(pages)) {
  const copy = UI_TEXT[lang].landing;
  const metadata = {
    lang, url, root, ...copy, locale: lang === 'es' ? 'es_ES' : 'en_US',
    schema: JSON.stringify({
      '@context': 'https://schema.org', '@type': 'WebApplication',
      name: copy.pageTitle, url, description: copy.description,
      applicationCategory: 'UtilitiesApplication', operatingSystem: 'Any',
      inLanguage: lang, image: root + 'assets/og-cover.jpg',
      offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
    }),
  };
  function escaped(key) {
    return metadata[key].replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
  }
  const html = template
    .replace(/{{(\w+)}}/g, (_, key) => key === 'schema' ? metadata.schema : escaped(key))
    .replace(/data-copy="(\w+)">/g, (tag, key) => tag + escaped(key));
  save(lang === 'en' ? 'index.html' : 'es.html', html);
}

save('sitemap.xml', [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...Object.values(pages).map(url => '  <url><loc>' + url + '</loc></url>'),
  '</urlset>', '',
].join('\n'));
