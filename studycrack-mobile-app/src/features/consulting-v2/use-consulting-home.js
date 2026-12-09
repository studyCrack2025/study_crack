import React from 'react';
import { getConsultingHome } from './api.js';

export function useConsultingHome(binding) {
  const [revision, retry] = React.useReducer(value => value + 1, 0);
  const [resource, setResource] = React.useState({ status: 'loading', data: null, code: '' });
  React.useEffect(() => {
    const controller = new AbortController();
    let endTimer;
    setResource({ status: 'loading', data: null, code: '' });
    getConsultingHome({ ...binding, signal: controller.signal }).then(result => {
      if (controller.signal.aborted) return;
      setResource(result.ok ? { status: 'ready', data: result.data, code: '' } : { status: 'error', data: null, code: result.code });
      if (result.ok && !result.data.writtenSessionEnded) {
        const untilEnd = Date.parse(result.data.writtenSessionEndAt) - Date.parse(result.serverTime);
        if (untilEnd > 0 && untilEnd < 2147483647) endTimer = setTimeout(retry, untilEnd);
      }
    });
    return () => { controller.abort(); clearTimeout(endTimer); };
  }, [binding.apiFetch, binding.consultingApiUrl, revision]);
  return { ...resource, retry };
}
