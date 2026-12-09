import { apiInvalidResponse, postJson } from '../../shared/api/client.js';
import { normalizePlanSelection } from './calculator-plan-model.js';
import { admissionUnitId, calculatorDigest, calculatorLabel, calculatorTargetNames } from './calculator-validation.js';

export async function requestCalculatorCatalog({ apiFetch, analysisApiUrl, admissionGroup, query = '', cursor = 0, universityKey, universityName, universities = false, universityIndex = false, signal }) {
  const schoolList = universityIndex || universities;
  const view = universityIndex ? 'university_index' : universities ? 'universities' : universityKey ? 'units' : undefined;
  const contractVersion = universityIndex ? 'calculator-university-index-v1' : schoolList ? 'calculator-universities-v1' : 'calculator-catalog-v1';
  const result = await postJson({ apiFetch, url: analysisApiUrl, signal, payload: { type: 'get_calculator_catalog',
    data: { admissionGroup, query, cursor, ...(view ? { view } : {}), ...(universityKey ? { universityKey } : {}) } }, fallbackError: '모집단위를 불러오지 못했습니다. 다시 시도해주세요.' });
  if (!result.ok) return result;
  const value = result.data;
  if (!value || value.success !== true || value.contractVersion !== contractVersion || universityKey !== undefined && (value.universityKey !== universityKey || typeof universityName !== 'string') || value.admissionYear !== 2027 || value.admissionGroup !== admissionGroup || value.query !== query
    || !calculatorDigest(value.catalogDigest) || !Number.isInteger(value.total) || value.total < 0 || !Array.isArray(value.items) || value.items.length > (universityIndex ? 512 : 20) || cursor + value.items.length > value.total
    || universityIndex && value.nextCursor !== null
    || (value.nextCursor === null ? cursor + value.items.length !== value.total : !Number.isSafeInteger(value.nextCursor) || value.nextCursor !== cursor + value.items.length || value.nextCursor <= cursor || value.nextCursor >= value.total)
    || new Set(value.items.map(target => schoolList ? target?.universityKey : target?.selection?.key)).size !== value.items.length
    || !value.items.every(target => schoolList ? target && /^UNIV_[a-f0-9]{32}$/.test(target.universityKey) && calculatorLabel(target.name)
      && (target.displayName === undefined || calculatorLabel(target.displayName)) && Number.isSafeInteger(target.unitCount)
      && target.unitCount > 0 && Array.isArray(target.campuses) && target.campuses.length > 0 && target.campuses.length <= 50 && target.campuses.every(calculatorLabel)
      && (!universityIndex || Array.isArray(target.aliases) && target.aliases.length <= 50 && target.aliases.every(calculatorLabel)) : calculatorTargetNames(target)
      && admissionUnitId(target.admissionUnitId) && normalizePlanSelection(target.selection)
      && (target.calculationHoldReason === undefined || target.calculationHoldReason === 'SELECTION_EXTERNAL_REFERENCE_PENDING')
      && (!universityKey || target.selection.universityName === universityName) && target.selection.admissionGroup === admissionGroup && target.selection.catalogDigest === value.catalogDigest)) return apiInvalidResponse(result);
  return result;
}
