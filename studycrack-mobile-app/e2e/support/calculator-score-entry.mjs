import { expect } from '@playwright/test';

const scoreTitle = '2027학년도 수능 성적표';
export const calculatorScoreHeading = page => page.getByRole('heading', { name: scoreTitle, exact: true });

export async function expectCalculatorScoreEntry(page) {
  await expect(calculatorScoreHeading(page)).toBeVisible();
  const scores = page.getByRole('region', { name: scoreTitle, exact: true });
  const standard = scores.getByRole('textbox', { name: '국어 표준점수', exact: true });
  await expect(standard).toBeVisible();
  await expect(standard).toBeEditable();
  for (const name of ['국어 백분위', '국어 등급']) {
    await expect(scores.getByRole('textbox', { name, exact: true })).toHaveAttribute('readonly', '');
  }
  await expect(page.getByLabel(/원점수/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /가채점/ })).toHaveCount(0);
}
