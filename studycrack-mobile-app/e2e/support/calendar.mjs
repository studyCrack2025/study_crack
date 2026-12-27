import { expect } from '@playwright/test';

export async function openCalendarForm(calendar) {
  await calendar.getByRole('button', { name: '+ 내 일정 추가', exact: true }).click();
  const reveal = calendar.locator('#calendar-event-form');
  const form = reveal.getByRole('region', { name: '내 일정 추가', exact: true });
  await expect(reveal).toHaveAttribute('data-open', 'true');
  await expect(form).toBeVisible();
  await expect.poll(() => reveal.evaluate(panel => panel.getAnimations().length), {
    message: '일정 입력 전에 폼의 펼침이 끝나야 한다'
  }).toBe(0);
  return form;
}
