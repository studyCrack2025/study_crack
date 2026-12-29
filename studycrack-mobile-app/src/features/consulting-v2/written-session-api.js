import { postJson } from '../../shared/api/client.js';

async function request(binding, type, data = {}, fallbackError, signal) {
  const result = await postJson({ apiFetch: binding.apiFetch, url: binding.consultingApiUrl, fallbackError, signal, payload: { type, data } });
  if (!result.ok || result.data?.success !== true || !result.data.data) return { ok: false, error: result.error || fallbackError, code: result.data?.code || result.code, status: result.status };
  return { ok: true, data: result.data.data };
}

export const getStudentReportReference = (binding, signal) => request(binding, 'student_get_report_reference_id', {}, '등록 정보를 확인하지 못했어요.', signal);
export const changeStudentReportReference = (binding, data, signal) => request(binding, 'student_change_report_reference_id', data, '등록 내용을 저장하지 못했어요.', signal);
export const getStudentWrittenSession = (binding, signal) => request(binding, 'student_get_written_session', {}, '서면상담 정보를 불러오지 못했습니다.', signal);
export const listStudentWrittenMessages = (binding, data, signal) => request(binding, 'student_list_written_messages', data, '상담 메시지를 불러오지 못했습니다.', signal);
export const sendStudentWrittenMessage = (binding, data, signal) => request(binding, 'student_send_written_message', data, '메시지를 보내지 못했습니다.', signal);
export const listCounselorWrittenSessions = (binding, signal) => request(binding, 'counselor_list_written_sessions', {}, '배정된 상담을 불러오지 못했습니다.', signal);
export const manageWrittenExtension = (binding, data, signal) => request(binding, 'admin_manage_written_handoff', data, '연장 가능 시간을 다시 확인해 주세요.', signal);
export const getCounselorWrittenSession = (binding, caseId, signal) => request(binding, 'counselor_get_written_session', { caseId }, '서면상담 정보를 불러오지 못했습니다.', signal);
export const listCounselorWrittenMessages = (binding, data, signal) => request(binding, 'counselor_list_written_messages', data, '상담 메시지를 불러오지 못했습니다.', signal);
export const sendCounselorWrittenMessage = (binding, data, signal) => request(binding, 'counselor_send_written_message', data, '메시지를 보내지 못했습니다.', signal);
export const saveCounselorSessionNote = (binding, data) => request(binding, 'counselor_save_session_note', data, '내부 메모를 저장하지 못했습니다.');
export const completeCounselorWrittenSession = (binding, data) => request(binding, 'counselor_complete_written_session', data, '상담을 완료하지 못했습니다.');
export const markWrittenRead = (binding, data, manager, signal) => request(binding, manager ? 'counselor_mark_written_read' : 'student_mark_written_read', data, '읽은 위치를 확인하지 못했습니다.', signal);
export const getWrittenPreparation = (binding, caseId, signal) => request(binding, 'counselor_get_written_preparation', { caseId }, '기초조사서를 불러오지 못했습니다.', signal);
export const getWrittenAdmissionComparison = (binding, caseId, signal, schoolQuery = '') => request(binding, 'counselor_get_written_preparation',
  { caseId, includeComparison: true, ...(schoolQuery ? { schoolQuery } : {}) }, '대학별 비교를 불러오지 못했습니다.', signal);

export const retryChatBoard = (binding, scope, mode, resultId, signal) => request(binding, 'counselor_retry_preparation_board',
  {...scope,mode,...(resultId?{resultId}:{})}, '재계산 요청 상태를 확인하지 못했어요.', signal);
export const getChatBoard = (binding, scope, signal) => request(binding, 'counselor_get_preparation_board', scope, '추천표를 불러오지 못했어요.', signal);
export const searchChatBoard = (binding, scope, board, query, signal) => request(binding, 'counselor_search_preparation_board',
  { ...scope, revision: board.revision, resultId: board.resultId, query }, '저장된 전형을 확인하지 못했어요.', signal);
