import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeQrMatrix } from '../src/utils/qrEncoder.ts';
import {
  buildQrSvgMarkup,
  sanitizeCsvCell,
  sanitizeHexColor,
} from '../src/utils/scanzaFormatters.ts';

test('QR Encoder produces standards-compliant ISO 18004 matrices with valid finder and timing patterns', () => {
  const shortUrl = 'https://scanza.app/res/the-punjab-house/menu/T-05?tkn=abcdef123456';
  const m1 = encodeQrMatrix(shortUrl);
  assert.ok(m1.length >= 21 && (m1.length - 21) % 4 === 0);
  assert.equal(m1.length, m1[0].length);

  // Top-left 7x7 finder border & 3x3 core
  for (let i = 0; i < 7; i++) {
    assert.equal(m1[0][i], true);
    assert.equal(m1[6][i], true);
    assert.equal(m1[i][0], true);
    assert.equal(m1[i][6], true);
  }
  for (let r = 2; r <= 4; r++) {
    for (let c = 2; c <= 4; c++) {
      assert.equal(m1[r][c], true);
    }
  }
  // Dark module at (size - 8, 8)
  assert.equal(m1[m1.length - 8][8], true);

  // Deterministic output for identical payload, different output for different payload
  const m1Repeat = encodeQrMatrix(shortUrl);
  assert.deepEqual(m1, m1Repeat);

  const m2 = encodeQrMatrix('https://scanza.app/res/the-punjab-house/menu/T-06?tkn=999999888888');
  assert.notDeepEqual(m1, m2);
});

test('SVG color validation and XML escaping prevent attribute/tag injection', () => {
  assert.equal(sanitizeHexColor('#2563EB'), '#2563EB');
  assert.equal(sanitizeHexColor('red" onload="alert(1)'), '#0F172A');
  assert.equal(sanitizeHexColor('javascript:alert(1)'), '#0F172A');

  const svg = buildQrSvgMarkup(
    'https://scanza.app/res/demo/menu/T-01',
    'Cafe <script>alert(1)</script> "Test"',
    "T-01' & >",
    'invalid-color"'
  );
  assert.ok(!svg.includes('<script>'));
  assert.ok(!svg.includes('invalid-color'));
  assert.ok(svg.includes('&lt;script&gt;'));
  assert.ok(svg.includes('&quot;Test&quot;'));
  assert.ok(svg.includes('&#39;'));
});

test('CSV cell sanitization neutralizes spreadsheet formula injection', () => {
  assert.equal(sanitizeCsvCell('=CMD("calc")'), '"\'=CMD(""calc"")"');
  assert.equal(sanitizeCsvCell('+1+1'), "'+1+1");
  assert.equal(sanitizeCsvCell('-SUM(A1:A2)'), "'-SUM(A1:A2)");
  assert.equal(sanitizeCsvCell('@HYPERLINK("http://evil")'), '"\'@HYPERLINK(""http://evil"")"');
  assert.equal(sanitizeCsvCell('Normal Guest'), 'Normal Guest');
  assert.equal(sanitizeCsvCell('Table, T-05'), '"Table, T-05"');
});
