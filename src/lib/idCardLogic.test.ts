import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDemoIdCardTemplate,
  buildIdCardQrImageUrl,
  formatIdCardFilename,
  generateQrMatrix,
  getIdCardTemplateDisplayName,
  isValidHexColor,
  isValidStudentPhotoUrl,
  isValidTemplateAssetUrl,
} from './idCardLogic';

test('generates the official student and faculty templates', () => {
  const student = buildDemoIdCardTemplate('student', { name: 'Test School' });
  const faculty = buildDemoIdCardTemplate('faculty', { name: 'Test School' });
  assert.equal(student.templateName, 'Official Student ID Template');
  assert.equal(student.primaryColor, '#312e81');
  assert.equal(faculty.templateName, 'Official Faculty ID Template');
  assert.equal(faculty.primaryColor, '#115e59');
  assert.equal(student.backInstructions.length, 4);
  assert.equal(faculty.backInstructions.length, 4);
});

test('builds a colored QR image URL that encodes the verification link', () => {
  const url = new URL(buildIdCardQrImageUrl('https://school.example/v/s/STU-1', 512, '#312e81'));
  assert.equal(url.hostname, 'quickchart.io');
  assert.equal(url.searchParams.get('text'), 'https://school.example/v/s/STU-1');
  assert.equal(url.searchParams.get('dark'), '312e81');
  assert.equal(url.searchParams.get('light'), 'ffffff');
});

test('hides legacy demo wording from the displayed template title', () => {
  assert.equal(getIdCardTemplateDisplayName('Official Student Demo Template'), 'Official Student Template');
  assert.equal(getIdCardTemplateDisplayName(''), 'Official Digital ID Template');
});

test('generates a 21x21 QR matrix with finder and timing patterns', () => {
  const matrix = generateQrMatrix('SCHOOL-ID|STU|STU-1|Test Student|10-A|2026');
  assert.equal(matrix.length, 21);
  assert.ok(matrix.every((row) => row.length === 21));
  assert.ok(matrix[0][0] && matrix[0][6] && matrix[6][0]);
  assert.ok(matrix[0][14] && matrix[6][14] && matrix[14][0]);
  assert.ok(matrix[14][14]);
  for (let i = 0; i < 21; i += 1) assert.equal(typeof matrix[i][6], 'boolean');
});

test('validates raster asset URLs and rejects unsafe URLs', () => {
  assert.equal(isValidTemplateAssetUrl('/assets/logo.png'), true);
  assert.equal(isValidTemplateAssetUrl('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isValidTemplateAssetUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isValidTemplateAssetUrl('javascript:alert(1)'), false);
  assert.equal(isValidTemplateAssetUrl('https://example.com/photo.png'), false);
  assert.equal(isValidStudentPhotoUrl('data:image/jpeg;base64,/9j/4AA='), true);
  assert.equal(isValidStudentPhotoUrl('data:image/webp;base64,UklGRg=='), true);
  assert.equal(isValidStudentPhotoUrl(''), true);
});

test('validates colors and formats downloadable filenames', () => {
  assert.equal(isValidHexColor('#ABCDEF'), true);
  assert.equal(isValidHexColor('#12345G'), false);
  assert.equal(formatIdCardFilename('student', 'STU-001', 'Asha Khan', 'front'), 'Oakridge-Student-ID-STU-001-Asha-Khan-front.png');
});
