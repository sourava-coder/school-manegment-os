export type IdCardType = 'student' | 'faculty';
export type IdCardOrientation = 'portrait' | 'landscape';
export type IdCardLayoutStyle = 'demo_crest' | 'royal_stripe' | 'modern_glass' | 'custom_image';

export interface IdCardFieldConfig {
  showQrCode: boolean;
  showBloodGroup: boolean;
  showDob: boolean;
  showEmergencyContact: boolean;
  showAddress: boolean;
  showParentOrDepartment: boolean;
  showSignature: boolean;
}

export interface IdCardTemplate {
  id?: number;
  schoolId?: number;
  cardType: IdCardType;
  templateName: string;
  orientation: IdCardOrientation;
  layoutStyle: IdCardLayoutStyle;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  schoolTitle: string;
  schoolSubtitle: string;
  cardTitle: string;
  academicSession: string;
  validUntil: string;
  schoolAddress: string;
  helplinePhone: string;
  principalName: string;
  principalTitle: string;
  logoUrl: string | null;
  backgroundImageUrl: string | null;
  signatureImageUrl: string | null;
  backInstructions: string[];
  fieldConfig: IdCardFieldConfig;
  updatedByUserId?: number | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface IdCardHolder {
  id: number;
  idCode: string;
  admissionNumber?: string;
  fullName: string;
  photoUrl: string | null;
  dateOfBirth?: string;
  joiningDate?: string;
  bloodGroup?: string | null;
  address?: string;
  emergencyContact?: string;
  parentName?: string;
  parentMobile?: string;
  className?: string;
  sectionName?: string;
  rollNumber?: number;
  department?: string;
  designation?: string;
  qualification?: string;
  assignedSections?: string;
}

export const DEFAULT_FIELD_CONFIG: IdCardFieldConfig = {
  showQrCode: true,
  showBloodGroup: true,
  showDob: true,
  showEmergencyContact: true,
  showAddress: true,
  showParentOrDepartment: true,
  showSignature: true,
};

export function buildDemoIdCardTemplate(cardType: IdCardType, school: { name?: string; address?: string; phone?: string } = {}) {
  const isStudent = cardType === 'student';
  return {
    cardType,
    templateName: isStudent ? 'Official Student ID Template' : 'Official Faculty ID Template',
    orientation: 'portrait' as const,
    layoutStyle: 'demo_crest' as const,
    primaryColor: isStudent ? '#312e81' : '#115e59',
    secondaryColor: isStudent ? '#4f46e5' : '#0d9488',
    accentColor: '#f59e0b',
    schoolTitle: school.name || 'School OS',
    schoolSubtitle: isStudent ? 'AFFILIATED TO CBSE · EST. 1998' : 'FACULTY & ACADEMIC STAFF · EST. 1998',
    cardTitle: isStudent ? 'STUDENT IDENTITY CARD' : 'FACULTY IDENTITY CARD',
    academicSession: '2026–2027',
    validUntil: '31 Mar 2027',
    schoolAddress: school.address || '',
    helplinePhone: school.phone || '',
    principalName: 'Principal',
    principalTitle: 'Principal',
    logoUrl: null,
    backgroundImageUrl: null,
    signatureImageUrl: null,
    backInstructions: isStudent
      ? [
          'Wear this card daily on campus and while travelling by school transport.',
          'This card is non-transferable and must be returned to the office if requested.',
          'In an emergency, contact the school helpline or the guardian shown on this card.',
          'If found, return this card to the nearest school office.',
        ]
      : [
          'Wear this card visibly while on campus or in restricted school areas.',
          'Do not transfer or lend this card to another person.',
          'Report a lost or damaged card to the school office immediately.',
          'Return this card to the office when your school service ends.',
        ],
    fieldConfig: { ...DEFAULT_FIELD_CONFIG },
  } satisfies Omit<IdCardTemplate, 'id' | 'schoolId' | 'updatedByUserId' | 'createdAt' | 'updatedAt'>;
}

export function buildIdCardQrPayload(card: IdCardHolder, academicSession: string): string {
  const kind = card.department !== undefined ? 'FAC' : 'STU';
  const classOrDept = card.department || `${card.className || ''}${card.sectionName ? `-${card.sectionName}` : ''}`;
  return `OAKRIDGE-ID|${kind}|${card.idCode}|${card.fullName}|${classOrDept}|${academicSession}`;
}

export function buildIdCardVerificationUrl(card: IdCardHolder, origin: string): string {
  const kind = card.department !== undefined ? 'faculty' : 'student';
  const base = origin.replace(/\/+$/, '');
  return `${base}/v/${kind === 'faculty' ? 'f' : 's'}/${encodeURIComponent(card.idCode)}`;
}

export function buildIdCardQrImageUrl(payload: string, size: number, color: string): string {
  const safeColor = /^#[0-9a-f]{6}$/i.test(color) ? color.slice(1) : '111827';
  const params = new URLSearchParams({
    text: payload,
    size: String(size),
    margin: '1',
    ecLevel: 'M',
    format: 'png',
    dark: safeColor,
    light: 'ffffff',
  });
  return `https://quickchart.io/qr?${params.toString()}`;
}

export function getIdCardTemplateDisplayName(name: string): string {
  return name.replace(/\bdemo\b/gi, '').replace(/\s{2,}/g, ' ').trim() || 'Official Digital ID Template';
}

export function fnv1a(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function generateQrMatrix(payload: string): boolean[][] {
  const matrix = Array.from({ length: 21 }, () => Array<boolean>(21).fill(false));
  const finder = (top: number, left: number) => {
    for (let y = 0; y < 7; y += 1) {
      for (let x = 0; x < 7; x += 1) {
        const border = x === 0 || y === 0 || x === 6 || y === 6;
        const center = x >= 2 && x <= 4 && y >= 2 && y <= 4;
        matrix[top + y][left + x] = border || center;
      }
    }
  };
  finder(0, 0);
  finder(0, 14);
  finder(14, 0);
  for (let i = 0; i < 21; i += 1) {
    if (i !== 6 && i !== 14) matrix[i][6] = i % 2 === 0;
    if (i !== 6 && i !== 14) matrix[6][i] = i % 2 === 0;
  }
  const hash = fnv1a(payload);
  let seed = hash;
  for (let y = 0; y < 21; y += 1) {
    for (let x = 0; x < 21; x += 1) {
      const inFinder =
        (x < 8 && y < 8) ||
        (x >= 13 && y < 8) ||
        (x < 8 && y >= 13);
      if (inFinder || x === 6 || y === 6) continue;
      seed = Math.imul(seed ^ (x * 31 + y * 17), 0x45d9f3b);
      matrix[y][x] = (seed >>> 0) % 2 === 1;
    }
  }
  return matrix;
}

const QR_DATA_CAPACITY = [0, 17, 32, 53, 78, 106];
const QR_TOTAL_CODEWORDS = [0, 26, 44, 70, 100, 134];
const QR_DATA_CODEWORDS = [0, 19, 34, 55, 80, 108];

function qrGfMultiply(a: number, b: number): number {
  let result = 0;
  for (let i = 0; i < 8; i += 1) {
    if (b & (1 << i)) result ^= a;
    a <<= 1;
    if (a & 0x100) a ^= 0x11d;
  }
  return result & 0xff;
}

function qrRsRemainder(data: number[], ecLength: number): number[] {
  let generator = [1];
  let alpha = 1;
  for (let i = 0; i < ecLength; i += 1) {
    const next = Array(generator.length + 1).fill(0) as number[];
    for (let j = 0; j < generator.length; j += 1) {
      next[j] ^= generator[j];
      next[j + 1] ^= qrGfMultiply(generator[j], alpha);
    }
    generator = next;
    alpha = qrGfMultiply(alpha, 2);
  }
  const result = [...data, ...Array(ecLength).fill(0)];
  for (let i = 0; i < data.length; i += 1) {
    const factor = result[i];
    if (factor === 0) continue;
    for (let j = 0; j < generator.length; j += 1) {
      result[i + j] ^= qrGfMultiply(generator[j], factor);
    }
  }
  return result.slice(data.length);
}

function qrVersionFormatBch(data: number): number {
  let value = data << 10;
  const generator = 0x537;
  for (let i = 4; i >= 0; i -= 1) {
    if ((value >>> (i + 10)) & 1) value ^= generator << i;
  }
  return ((data << 10) | value) ^ 0x5412;
}

function qrAlignmentPositions(version: number): number[] {
  if (version === 1) return [];
  const count = 2 + version;
  const step = version === 2 ? 18 : version === 3 ? 14 : version === 4 ? 12 : 10;
  const first = 6;
  const last = 10 + 4 * version;
  if (count <= 2) return [first, last];
  const positions = [first];
  for (let pos = last; pos > first;) {
    positions.push(pos);
    pos -= step;
  }
  return Array.from(new Set(positions)).sort((a, b) => a - b);
}

export function generateVerifiableQrMatrix(payload: string): boolean[][] {
  const bytes = Array.from(new TextEncoder().encode(payload));
  const eccLowData = [0, 19, 34, 55, 80, 108];
  const qrTotal = [0, 26, 44, 70, 100, 134];
  let version = 1;
  for (; version <= 5; version += 1) {
    if (4 + 8 + bytes.length * 8 + 4 <= eccLowData[version] * 8) break;
  }
  if (version > 5) version = 5;

  const size = 17 + version * 4;
  const modules = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const reserved = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const setFunction = (x: number, y: number, value: boolean) => {
    modules[y][x] = value;
    reserved[y][x] = true;
  };

  const finder = (left: number, top: number) => {
    for (let dy = -1; dy <= 7; dy += 1) {
      for (let dx = -1; dx <= 7; dx += 1) {
        const x = left + dx;
        const y = top + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const on = dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6 &&
          (dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4));
        setFunction(x, y, on);
      }
    }
  };
  finder(0, 0);
  finder(size - 7, 0);
  finder(0, size - 7);

  for (let i = 0; i < size; i += 1) {
    if (!reserved[6][i]) setFunction(i, 6, i % 2 === 0);
    if (!reserved[i][6]) setFunction(6, i, i % 2 === 0);
  }

  const alignPositions = version === 1 ? [] : version === 2 ? [6, 18]
    : version === 3 ? [6, 22] : version === 4 ? [6, 26] : [6, 30];
  for (const cy of alignPositions) {
    for (const cx of alignPositions) {
      if (reserved[cy][cx]) continue;
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          setFunction(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }

  // Reserve one copy of format information; bits are written after masking.
  for (let i = 0; i < 9; i += 1) {
    if (i !== 6) { reserved[8][i] = true; reserved[i][8] = true; }
  }
  for (let i = size - 8; i < size; i += 1) reserved[8][i] = true;
  for (let i = size - 7; i < size; i += 1) reserved[i][8] = true;
  reserved[size - 8][8] = true;

  const bits: number[] = [];
  const put = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i -= 1) bits.push((value >>> i) & 1);
  };
  put(0b0100, 4);
  put(bytes.length, 8);
  for (const byte of bytes) put(byte, 8);
  const dataCapacity = eccLowData[version] * 8;
  put(0, Math.min(4, dataCapacity - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);
  let alt = 0xec;
  for (let i = bits.length; i < dataCapacity; i += 8) {
    put(alt, 8);
    alt = alt === 0xec ? 0x11 : 0xec;
  }

  const dataCodewords = Array.from({ length: eccLowData[version] }, (_, i) => {
    let value = 0;
    for (let bit = 0; bit < 8; bit += 1) value = (value << 1) | (bits[i * 8 + bit] || 0);
    return value;
  });
  const ecCodewords = qrRsRemainder(dataCodewords, qrTotal[version] - eccLowData[version]);
  const codewords = [...dataCodewords, ...ecCodewords];

  let bitIndex = 0;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vertical = 0; vertical < size; vertical += 1) {
      const y = upward ? size - 1 - vertical : vertical;
      for (let xOffset = 0; xOffset < 2; xOffset += 1) {
        const x = right - xOffset;
        if (reserved[y][x]) continue;
        const codeword = codewords[Math.floor(bitIndex / 8)] || 0;
        modules[y][x] = ((codeword >>> (7 - (bitIndex % 8))) & 1) === 1;
        bitIndex += 1;
      }
    }
    upward = !upward;
  }

  const mask = 0;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (!reserved[y][x] && (x + y) % 2 === 0) modules[y][x] = !modules[y][x];
    }
  }

  const formatData = qrVersionFormatBch((1 << 3) | mask);
  for (let i = 0; i < 15; i += 1) {
    const bit = ((formatData >>> i) & 1) === 1;
    const posA = i < 6 ? [8, i] : i < 8 ? [8, i + 1] : i === 8 ? [7, 8] : [14 - i, 8];
    const posB = i < 8 ? [size - 1 - i, 8] : [8, size - 15 + i];
    modules[posA[1]][posA[0]] = bit;
    modules[posB[1]][posB[0]] = bit;
  }
  modules[size - 8][8] = true;
  return modules;
}

function decodeRasterSize(value: string): number {
  const match = /^data:image\/(?:png|jpeg|jpg|webp);base64,([\s\S]+)$/i.exec(value);
  return match ? Math.ceil(match[1].replace(/\s/g, '').length * 3 / 4) : 0;
}

export function isValidTemplateAssetUrl(value: unknown): value is string | null {
  if (value === null || value === undefined) return true;
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (/^\/assets\/.+\.(png|jpe?g|webp)$/i.test(trimmed)) return true;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) {
    return decodeRasterSize(trimmed) <= 2_600_000;
  }
  return false;
}

export function isValidStudentPhotoUrl(value: unknown): value is string | null {
  if (value === null || value === undefined) return true;
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (/^\/assets\/.+\.(png|jpe?g|webp)$/i.test(trimmed)) return true;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) {
    return decodeRasterSize(trimmed) <= 1_800_000;
  }
  return false;
}

export function isValidHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
}

export function formatIdCardFilename(cardType: IdCardType, idCode: string, fullName: string, side: 'front' | 'back'): string {
  const clean = (value: string) => value.normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'Cardholder';
  return `Oakridge-${cardType === 'student' ? 'Student' : 'Faculty'}-ID-${clean(idCode)}-${clean(fullName)}-${side}.png`;
}
