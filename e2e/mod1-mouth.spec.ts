import { expect, test } from '@playwright/test';

// 입 안쪽의 어두운 부분 높이를 실제 WebGL 렌더 결과에서 측정한다.
async function mouthOpeningRows(page: import('@playwright/test').Page) {
  return page.locator('#cv').evaluate((source: HTMLCanvasElement) => {
    const canvas = document.createElement('canvas');
    canvas.width = source.width;
    canvas.height = source.height;
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(source, 0, 0);
    const { data } = ctx.getImageData(430, 525, 40, 30);
    let rows = 0;
    for (let y = 0; y < 30; y++) {
      let dark = 0;
      for (let x = 0; x < 40; x++) {
        const i = (y * 40 + x) * 4;
        if (data[i] < 205 && data[i + 1] < 130 && data[i + 2] < 160) dark++;
      }
      if (dark > 20) rows++;
    }
    return rows;
  });
}

test.use({ viewport: { width: 900, height: 860 } });

test('모드 1 활짝 웃음의 입은 원본보다 약 절반만 벌어진다', async ({ page }) => {
  await page.goto('/rigs/mod1/index.html?embed=1');
  await expect(page.locator('#cv')).toHaveAttribute('data-ready', 'true');
  await page.locator('#exprBtns button:nth-child(3)').evaluate((button: HTMLButtonElement) => button.click());
  await expect(page.locator('#cv')).toHaveAttribute('data-expr', 'laugh');
  await expect.poll(() => mouthOpeningRows(page)).toBeLessThan(12);

  // 방송에서 연결되는 웃는 표정도 음량이 최대여도 입을 크게 벌리지 않는다.
  await page.evaluate(() => window.postMessage({ type: 'rig2-pose', expr: 'smile', mouth: 1 }, location.origin));
  await expect(page.locator('#cv')).toHaveAttribute('data-expr', 'smile');
  await expect.poll(() => mouthOpeningRows(page)).toBeLessThan(12);
});
