import rhymesData from './rhymes.json' with { type: 'json' };

export const TURKISH_NUMBERS = rhymesData.numbers;
export const TOMBALA_RHYMES = rhymesData.rhymes;
export const AUDIO_CLIPS = rhymesData.clips;

export function getNumberWord(n) {
  return TURKISH_NUMBERS[String(n)] || String(n);
}

export function getNumberRhyme(n) {
  return TOMBALA_RHYMES[String(n)] || '';
}

export function getColumnRangeLabel(colIdx) {
  if (colIdx === 0) return '1-10';
  if (colIdx === 8) return '80-90';
  return `${colIdx * 10}-${colIdx * 10 + 10}`;
}

export function isNumberReasonableForColumn(num, colIdx) {
  if (!Number.isInteger(num) || num < 1 || num > 90) return false;
  // Turkish physical tombala cards use either 1-9 / 10-19 / ... / 80-90
  // OR 1-10 / 11-20 / ... / 81-90. Accept both ranges flexibly.
  const min = colIdx === 0 ? 1 : colIdx * 10;
  const max = colIdx === 8 ? 90 : (colIdx + 1) * 10;
  return num >= min && num <= max;
}

export function emptyCardGrid() {
  return [
    Array(9).fill(null),
    Array(9).fill(null),
    Array(9).fill(null),
  ];
}

export function normalizeCellValue(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(String(val).trim());
  if (!Number.isFinite(n)) return null;
  const intVal = Math.round(n);
  if (intVal < 1 || intVal > 90) return intVal;
  return intVal;
}

export function computeCardFingerprint(rows) {
  const nums = [];
  if (Array.isArray(rows)) {
    for (const row of rows) {
      if (!Array.isArray(row)) continue;
      for (const cell of row) {
        if (Number.isInteger(cell) && cell >= 1 && cell <= 90) {
          nums.push(cell);
        }
      }
    }
  }
  return nums.sort((a, b) => a - b).join('-');
}

export function validateCardGrid(rows) {
  const errors = [];
  const warnings = [];
  const numbers = [];
  const seen = new Map();

  if (!Array.isArray(rows) || rows.length !== 3) {
    return {
      valid: false,
      errors: ['Kart tam 3 satırdan oluşmalıdır.'],
      warnings: [],
      numbers: [],
      rowCounts: [0, 0, 0],
      fingerprint: '',
    };
  }

  const rowCounts = [0, 0, 0];

  for (let r = 0; r < 3; r++) {
    const row = rows[r];
    if (!Array.isArray(row) || row.length !== 9) {
      errors.push(`${r + 1}. satır tam 9 sütundan oluşmalıdır.`);
      continue;
    }

    for (let c = 0; c < 9; c++) {
      const val = row[c];
      if (val === null || val === undefined || val === '') continue;

      if (!Number.isInteger(val) || val < 1 || val > 90) {
        errors.push(`Geçersiz sayı: ${val} (1-90 arası olmalı, ${r + 1}. satır ${c + 1}. sütun).`);
        continue;
      }

      rowCounts[r] += 1;
      numbers.push(val);

      if (seen.has(val)) {
        errors.push(`${val} sayısı kartta birden fazla kez bulunuyor.`);
      } else {
        seen.set(val, { r, c });
      }

      if (!isNumberReasonableForColumn(val, c)) {
        warnings.push(`${val} sayısı genellikle ${c + 1}. sütuna ait olmayabilir (yine de kabul edilir).`);
      }
    }

    if (rowCounts[r] !== 5) {
      errors.push(`${r + 1}. satırda ${rowCounts[r]} sayı var (tam 5 sayı olmalı).`);
    }
  }

  if (numbers.length !== 15 && errors.length === 0) {
    errors.push(`Kartta toplam ${numbers.length} sayı var (15 olmalı).`);
  }

  const fingerprint = numbers.slice().sort((a, b) => a - b).join('-');

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    numbers: numbers.slice().sort((a, b) => a - b),
    rowCounts,
    fingerprint,
  };
}
