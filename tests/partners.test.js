const test = require('node:test');
const assert = require('node:assert/strict');
const nunjucks = require('nunjucks');
const { JSDOM } = require('jsdom');

test('partner data follows editions, refreshes, and distinguishes errors', async (t) => {
  const previousUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const previousKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLIC_KEY;
  t.after(() => {
    if (previousUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_PUBLIC_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_PUBLIC_KEY = previousKey;
  });
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.test';
  process.env.NEXT_PUBLIC_SUPABASE_PUBLIC_KEY = 'test-anon-key';

  const partners = {
    old: [
      { name: 'With logo', partner_group: 'main', website: null, logo_path: 'folder name/logo #1.png' },
      { name: 'Without logo', partner_group: 'tech', website: 'https://example.test', logo_path: null },
    ],
    current: [],
  };
  const requestedIds = [];
  let failure = null;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const path = new URL(url).pathname;
    if (path === '/rest/v1/festivals') {
      if (failure === 'festivals') return Response.json({ message: 'festival failure' }, { status: 500 });
      return Response.json([{ id: 'old', year: 2026 }, { id: 'current', year: 2027 }]);
    }
    assert.equal(path, '/rest/v1/rpc/public_partners');
    const { p_festival_id: id } = JSON.parse(options.body);
    requestedIds.push(id);
    if (failure === 'partners') return Response.json({ message: 'partner failure' }, { status: 500 });
    return Response.json(partners[id]);
  });

  const loadPartners = require('../src/_data/partnersByYear');
  const result = await loadPartners();
  assert.deepEqual(requestedIds.sort(), ['current', 'old']);
  assert.deepEqual(result[2027], []);
  assert.equal(result[2026][0].url, null);
  assert.equal(result[2026][0].logo, 'https://example.test/storage/v1/object/public/partner-logos/folder%20name/logo%20%231.png');
  assert.equal(result[2026][1].logo, null);
  assert.equal(result[2026][1].url, 'https://example.test');

  partners.current.push({ name: 'New', partner_group: 'other', website: null, logo_path: null });
  assert.equal((await loadPartners())[2027][0].name, 'New');

  failure = 'festivals';
  await assert.rejects(loadPartners(), /Error fetching festival editions: festival failure/);
  failure = 'partners';
  await assert.rejects(loadPartners(), /Error fetching partners for (2026|2027): partner failure/);
});

test('partner templates render groups and optional fields', () => {
  const env = nunjucks.configure('src/_includes', { autoescape: true });
  const activePartners = [
    { name: 'Other', group: 'other', url: null, logo: null },
    { name: 'Tech', group: 'tech', url: 'https://example.test', logo: '/logo.png' },
    { name: 'Main', group: 'main', url: null, logo: null },
  ];
  const html = env.render('partners-register.html', {
    title: 'Partners 2026',
    partnersYear: 2026,
    partnersStatus: 'Archived',
    activePartners,
  });
  const doc = new JSDOM(html).window.document;
  assert.equal(doc.querySelector('h1').textContent, 'Partners 2026');
  assert.deepEqual(
    [...doc.querySelectorAll('.partners-page__group-name')].map(heading => heading.textContent.trim().replace(/\s+/g, ' ')),
    ['Main partners 1', 'Tech partners 1', 'Other partners 1']
  );
  const main = doc.querySelector('.partners-page__wall li');
  assert.equal(main.textContent.trim(), 'Main');
  assert.equal(main.querySelector('img, a'), null);
  assert.equal(doc.querySelector('a.partner-logo').getAttribute('href'), 'https://example.test');
  assert.equal(doc.querySelector('a.partner-logo img').getAttribute('src'), '/logo.png');
  const current = new JSDOM(env.render('partners-register.html', {
    title: 'Partners',
    partnersYear: 2027,
    partnersStatus: 'Current',
    activePartners,
  })).window.document;
  assert.equal(current.querySelector('h1').textContent, 'Partners');
});

test('partner sections use the current edition and hide empty more links', () => {
  const env = nunjucks.configure('src/_includes', { autoescape: true });
  const filters = {};
  require('../.eleventy.js')({
    addFilter: (name, fn) => { filters[name] = fn; },
    addShortcode() {},
    addPlugin() {},
    addPassthroughCopy() {},
    addTemplateFormats() {},
    addExtension() {},
    addWatchTarget() {},
  });
  env.addFilter('partnersForYear', filters.partnersForYear);
  const partnersByYear = {
    2026: [
      { name: 'Archive main', group: 'main' },
      { name: 'Archive other', group: 'other' },
    ],
    2027: [
      { name: 'Current main', group: 'main' },
      { name: 'Current other', group: 'other' },
    ],
  };
  const render = (url) => new JSDOM(env.render('layouts/site.html', {
    page: { url },
    site: { name: 'Kilele', url: 'https://example.test' },
    edition: { year: 2027 },
    partnersByYear,
  })).window.document.querySelector('.partners');

  const archive = render('/2026/lineup/');
  assert.match(archive.textContent, /Current main/);
  assert.doesNotMatch(archive.textContent, /Archive main/);
  assert.equal(archive.querySelector('.partners__more a').getAttribute('href'), '/about/partners/');

  const current = render('/');
  assert.match(current.textContent, /Current main/);
  assert.equal(current.querySelector('.partners__more a').getAttribute('href'), '/about/partners/');

  partnersByYear[2027] = [{ name: 'Current main', group: 'main' }];
  assert.equal(render('/').querySelector('.partners__more'), null);
  partnersByYear[2027] = [];
  assert.equal(render('/').querySelector('.partners__more'), null);
  partnersByYear[2027] = [{ name: 'Current other', group: 'other' }];
  assert.equal(render('/').querySelector('.partners__more a').getAttribute('href'), '/about/partners/');

  delete partnersByYear[2027];
  assert.throws(() => render('/'), /No festival edition found for 2027/);
});

test('site index links to the 2026 partner archive', () => {
  const env = nunjucks.configure('src/_includes', { autoescape: true });
  const html = env.render('site-index.html', {
    lineup: [],
    schedule_list: [],
    gallery: { photos: [] },
    projects: [],
  });
  const doc = new JSDOM(html).window.document;
  const archive = [...doc.querySelectorAll('.site-index__group')]
    .find(group => group.querySelector('h2').textContent.trim() === 'Archive 2026');
  const link = archive.querySelector('a[href="/2026/partners/"]');
  assert.equal(link.textContent.trim(), 'Partners');
});
