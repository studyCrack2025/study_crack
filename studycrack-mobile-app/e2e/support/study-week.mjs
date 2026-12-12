import { expect } from '@playwright/test';

export async function openStudyWeek(week) {
  const toggle = week.getByRole('button', { name: /이번 주 공부 흐름/ });
  if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');

  const details = week.locator('.sc-disclosure-region');
  await expect(details).toHaveAttribute('data-open', 'true');
  await expect(details).toHaveCSS('visibility', 'visible');
  await expect(details).toHaveCSS('opacity', '1');
  await expect.poll(() => details.evaluate(element => element.getAnimations().length)).toBe(0);
  return details;
}
