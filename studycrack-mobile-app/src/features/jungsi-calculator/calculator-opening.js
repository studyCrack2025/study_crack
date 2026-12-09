export const CALCULATOR_OPENING_AT = '2026-12-09T20:00:00+09:00';
export const productionCalculator = hostname => ['studycrack.co.kr', 'www.studycrack.co.kr'].includes(hostname);
export const calculatorOpeningTime = service => Math.max(Date.parse(CALCULATOR_OPENING_AT), Date.parse(service?.openingAt ?? CALCULATOR_OPENING_AT));
export const calculatorOpeningDelay = (service, now = Date.now()) =>
  calculatorOpeningTime(service) - (service?.serverTime ? Date.parse(service.serverTime) : now);
