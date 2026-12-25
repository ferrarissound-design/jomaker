import { validateStage, stableJSON } from './stage.js';

const FORMAT = 'jomaker.backup.v1';
export const MAX_FILE_BYTES = 16 * 1024 * 1024;

export function exportLibrary(rows, draft) {
  const stages = rows.map((row) => validateStage(row.data));
  if (draft) stages.push(validateStage(draft.data));
  return JSON.stringify({ format: FORMAT, stages });
}

export function readBackup(text) {
  try {
    if (text.length > MAX_FILE_BYTES) throw new Error();
    const data = JSON.parse(text);
    if (data?.format !== FORMAT || !Array.isArray(data.stages) || !data.stages.length) throw new Error();
    return data.stages.map(validateStage);
  } catch {
    throw new Error('バックアップを読み込めません。ジョーメーカーで保存したファイルを選んでください。');
  }
}

// Ignore field order, but include the name, scenery and order of placed parts.
export function missingStages(stages, rows) {
  const known = new Set(rows.map((row) => stableJSON(row.data)));
  return stages.filter((stage) => {
    const key = stableJSON(stage);
    if (known.has(key)) return false;
    known.add(key);
    return true;
  });
}
