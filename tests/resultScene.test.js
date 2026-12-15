// Verifies the Round 2 result scene module, brush stroke paths, Vietnamese duration formatting,
// wording fixes, bilingual strings, comment conventions and preserved DOM element IDs.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { BAI_STROKES, ResultScene, SHENG_STROKES, formatDuration, pickDefeatHintKey } from '../js/ui/resultScene.js';
import { i18n, t } from '../js/core/i18n.js';

const NEW_RESULT_KEYS = [
  'result.skip_hint',
  'result.more_details',
  'result.less_details',
  'result.hint_label',
  'result.hint.timeout',
  'result.hint.train_lost',
  'result.hint.starving',
  'result.hint.doctrine.IRON_WALL',
  'result.hint.doctrine.HAMMER_AND_ANVIL',
  'result.hint.doctrine.KILL_ZONE',
  'result.hint.doctrine.XIANG_YU_VANGUARD',
  'result.hint.doctrine.DECEPTIVE_TRAP',
  'result.hint.general',
];

const REQUIRED_IDS = [
  'result-canvas',
  'result-glyph',
  'result-chop',
  'watch-result-summary',
  'result-banner',
  'result-rank',
  'result-reason',
  'result-line',
  'result-seals',
  'result-highlights',
  'result-hint',
  'result-hint-text',
  'btn-result-more',
  'result-details',
  'result-doctrine-name',
  'result-doctrine-desc',
  'result-stats',
  'btn-next-stage',
  'btn-watch-replay',
  'btn-replay-same',
  'btn-replay-new',
  'btn-result-menu',
];

test('ResultScene is safe in headless Node, defines authentic 敗/勝 stroke counts and picks defeat hints', () => {
  assert.equal(BAI_STROKES.length, 11);
  assert.equal(SHENG_STROKES.length, 12);

  const scene = new ResultScene(null);
  assert.equal(scene.isPlayingIntro(), false);
  scene.present({ summary: { elapsed: 92, hanCasualties: 5, hanTotal: 10, chuDefeated: 12, chuTotal: 12 }, isWin: true });
  scene.skip();
  scene.stop();

  assert.equal(pickDefeatHintKey({ victoryReason: 'TRAIN_LOST' }), 'result.hint.train_lost');
  assert.equal(pickDefeatHintKey({ victoryReason: 'TIMEOUT' }), 'result.hint.timeout');
  assert.equal(pickDefeatHintKey({ victoryReason: 'DEFEAT' }, { provisionsLeft: -25 }), 'result.hint.starving');
  assert.equal(pickDefeatHintKey({ victoryReason: 'DEFEAT', doctrineId: 'IRON_WALL' }, { provisionsLeft: 50 }), 'result.hint.doctrine.IRON_WALL');
  assert.equal(pickDefeatHintKey({ victoryReason: 'DEFEAT', doctrineId: 'KILL_ZONE' }, { provisionsLeft: 50 }), 'result.hint.doctrine.KILL_ZONE');
  assert.equal(pickDefeatHintKey({ victoryReason: 'DEFEAT' }, { provisionsLeft: 50 }), 'result.hint.general');
});

test('Vietnamese duration formatting uses comma decimals and giây, and wording fixes apply', () => {
  assert.equal(formatDuration(118.4, 'vi'), '118,4 giây');
  assert.equal(formatDuration(0.5, 'vi'), '0,5 giây');
  assert.equal(formatDuration(118.4, 'en'), '118.4s');

  const prev = i18n.getLang();
  try {
    i18n.setLang('vi');
    assert.equal(t('result.victory'), 'Đại Thắng');
    assert.equal(t('result.defeat'), 'Thất Bại');
    assert.equal(t('result.hint_label'), 'Kế cho lần sau');

    const killZone = t('result.hint.doctrine.KILL_ZONE');
    assert.ok(killZone.includes('che tên'));
    assert.ok(killZone.includes('mưa tên'));
    assert.equal(killZone.includes('che đạn'), false);
    assert.equal(killZone.includes('hỏa lực'), false);

    const chencangLoss = t('stage.chencang.loss');
    assert.ok(chencangLoss.includes('mưa tên'));
    assert.equal(chencangLoss.includes('hỏa lực'), false);

    i18n.setLang('en');
    assert.equal(t('result.victory'), 'Victory');
    assert.equal(t('result.defeat'), 'Defeat');
  } finally {
    i18n.setLang(prev);
  }
});

test('all new result strings exist in Vietnamese and English with no dashes in prose', () => {
  const prev = i18n.getLang();
  try {
    for (const lang of ['vi', 'en']) {
      i18n.setLang(lang);
      for (const key of NEW_RESULT_KEYS) {
        const text = t(key);
        assert.notEqual(text, key, `Missing ${lang} translation for ${key}`);
        assert.equal(/[-–—]/.test(text), false, `Dash punctuation found in ${lang} string ${key}: ${text}`);
      }
    }
  } finally {
    i18n.setLang(prev);
  }
});

test('index.html preserves every result element id and new files use // comments only', () => {
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const id of REQUIRED_IDS) {
    assert.ok(html.includes(`id="${id}"`), `Missing id="${id}" in index.html`);
  }
  assert.ok(html.includes('href="css/result.css"'), 'Missing css/result.css link in index.html');

  for (const rel of ['../js/ui/resultScene.js', '../css/result.css', '../tests/resultScene.test.js']) {
    const src = fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
    assert.equal(src.includes('/' + '*'), false, `Block comment found in ${rel}`);
  }
});
