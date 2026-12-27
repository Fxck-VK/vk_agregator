import { expect, test, type Locator } from "@playwright/test";

test.skip(process.env.NEIROHUB_LOCAL_WORKSPACE_PREVIEW !== "1", "Requires local development preview.");

async function expectAtMessageStart(grid: Locator) {
  const offset = await grid.evaluate(element =>
    element.getBoundingClientRect().left - element.closest("li")!.getBoundingClientRect().left,
  );
  expect(Math.abs(offset)).toBeLessThan(1);
}

for (const { modelName, credits } of [{ modelName: "Nano Banana 2", credits: 15 }, { modelName: "Nano Banana 3", credits: 20 }]) {
test(`${modelName} accepts photos from the picker and clipboard before generation`, async ({ page }) => {
  test.setTimeout(120000);
  const prompt = "Используй оба фото как референсы.";
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/ru/app/chat/20000000-0000-4000-8000-000000000004");
  await expect(page.locator('[data-ui="local-development-tools"]')).toBeVisible();
  await page.locator('[data-variant="composer"] > button').click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("searchbox").fill(modelName);
  await dialog.getByRole("button", { name: new RegExp(modelName) }).first().click();
  await expect(dialog).toBeHidden();
  const field = page.locator("textarea");
  await field.fill(prompt);
  const form = page.locator("form").filter({ has: field });
  await form.getByRole("button", { name: "Загрузить медиа" }).click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("menuitem", { name: "Загрузить файл" }).click();
  await (await chooser).setFiles("public/assets/images/inspiration/paper-crane-cloud.png");

  const ready = form.locator('[data-ui="chat-attachment"][data-status="ready"]');
  await expect(ready).toHaveCount(1);
  await field.focus();
  await field.evaluate(async input => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#7355c4";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>(resolve => canvas.toBlob(blob => resolve(blob!), "image/jpeg"));
    const transfer = new DataTransfer();
    transfer.items.add(new File([blob], "clipboard.jpg", { type: blob.type }));
    input.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: transfer }));
  });
  await expect(ready.getByRole("img", { name: "clipboard.jpg" })).toBeVisible();
  await expect(ready).toHaveCount(2);
  await expect(field).toHaveValue(prompt);
  await expect(page.getByLabel(`Стоимость: ${credits} звёзд`, { exact: true })).toBeVisible();
  const submit = form.getByRole("button", { name: "Отправить", exact: true });

  for (const [width, height] of [[360, 800], [390, 844], [768, 1024], [1024, 768], [1440, 900], [1920, 1080], [2560, 1440], [3840, 2160]]) {
    await page.setViewportSize({ width, height });
    await expect(submit).toBeEnabled();
    await expect(submit).toBeInViewport();
    expect(await page.evaluate(() => ({
      width: innerWidth, height: innerHeight, dpr: devicePixelRatio,
      overflow: document.documentElement.scrollWidth > innerWidth,
    }))).toEqual({ width, height, dpr: 1, overflow: false });
    if (modelName === "Nano Banana 3" && process.env.NANO_BANANA_3_QA_DIR) {
      await page.screenshot({ path: `${process.env.NANO_BANANA_3_QA_DIR}/${width}x${height}.png`, animations: "disabled" });
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await submit.click();
  const message = page.getByText(prompt, { exact: true }).locator("xpath=ancestor::li[1]");
  await expect(message.locator('[data-ui="conversation-input-image"] img')).toHaveCount(2);
  const result = page.locator('[data-ui="image-generation-grid"]').last();
  await expect(result.locator('[data-ui="media-image"][data-state="ready"]')).toHaveCount(1, { timeout: 20000 });
});
}

test("a portrait fits the chat when the image result has no dimensions", async ({ page }) => {
  const chat = "20000000-0000-4000-8000-000000000004";
  const createdAt = "2026-09-11T21:00:00Z";
  await page.setViewportSize({ width: 1404, height: 814 });
  await page.addInitScript(() => sessionStorage.setItem("neirohub.local-scenarios.v1", JSON.stringify({
    enabled: false, upload: "success", quote: "success", message: "success",
  })));
  await page.route(`**/web/v1/conversations/${chat}/messages?*`, route => route.fulfill({
    json: { items: [{
      id: "30000000-0000-4000-8000-000000000001", seq: 1, role: "assistant", created_at: createdAt,
      text: "Изображение готово.",
      images: [{
        job: {
          id: "30000000-0000-4000-8000-000000000002", status: "succeeded", prompt: "Вертикальный кадр",
          model_id: "nano_banana_pro", model_name: "Nano Banana Pro", image_quality: "1K", aspect_ratio: "9:16",
          cost_estimate: 55, created_at: createdAt, updated_at: createdAt,
        },
        // Local preview fixture with an actual size of 432 × 768.
        artifact: { id: "f1000000-01b0-4300-8000-000000000111", width: 0, height: 0, mime_type: "image/jpeg", size_bytes: 1 },
      }],
    }] },
  }));
  await page.goto(`/ru/app/chat/${chat}`);
  const grid = page.locator('[data-ui="image-generation-grid"]');
  await expect(grid.locator('[data-ui="media-image"][data-state="ready"]')).toBeVisible();
  await expectAtMessageStart(grid);
  await expect(page.getByText("Изображение готово.")).toHaveCount(0);
  const image = grid.getByRole("img");
  await expect.poll(async () => (await image.boundingBox())!.height).toBeLessThanOrEqual(814 * 0.6);
  const box = (await image.boundingBox())!;
  expect(box.width / box.height).toBeCloseTo(9 / 16, 2);
  expect(box.y + box.height).toBeLessThan((await page.locator("form").boundingBox())!.y);
});

for (const count of [1, 2, 3, 4, 5]) {
  test(`chat waits for ${count} images and opens the simulated results`, async ({ page }) => {
    test.setTimeout(60000);
    const width = count === 3 ? 390 : 1440;
    await page.setViewportSize({ width, height: 950 });
    await page.emulateMedia({ colorScheme: count === 3 ? "light" : "dark" });
    await page.addInitScript(() => sessionStorage.setItem("neirohub.local-scenarios.v1", JSON.stringify({ enabled: true, upload: "success", quote: "success", message: "slow" })));
    const writes: string[] = [];
    const errors: string[] = [];
    page.on("request", request => { if (request.method() === "POST") writes.push(request.url()); });
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(count === 2 ? "/ru/app/chats?model=seedream_5_0_lite" : "/ru/app/chat/20000000-0000-4000-8000-000000000004");
    await expect(page.locator('[data-ui="local-development-tools"]')).toBeVisible();
    if (count !== 2) {
      await page.locator('[data-variant="composer"] > button').click();
      await page.getByRole("dialog").getByRole("searchbox").fill("Seedream 5.0 Lite");
      await page.getByRole("dialog").getByRole("button", { name: /Seedream 5.0 Lite/ }).first().click();
    }
    const form = page.locator("form");
    for (let i = 1; i < count; i++) await form.getByRole("button", { name: "Увеличить количество" }).click();
    await form.getByRole("button", { name: /Соотношение сторон/ }).click();
    await page.getByLabel("9:16", { exact: true }).click();
    await page.locator("textarea").fill(`Локальная проверка ${count} фото`);
    const startedAt = Date.now();
    await form.getByRole("button", { name: count === 2 ? "Начать чат" : "Отправить", exact: true }).click();
    const grid = page.locator('[data-ui="image-generation-grid"]').last();
    await expect(grid).toHaveAttribute("data-count", String(count));
    const visible = Math.min(count, 3);
    await expect(grid.getByRole("progressbar")).toHaveCount(visible);
    if (count > visible) await expect(grid.getByText(`+${count - visible}`)).toBeVisible();
    await expect(grid).toHaveCSS("--generation-aspect-ratio", String(9 / 16));
    await expect(grid.getByRole("progressbar").last()).toBeInViewport();
    await expectAtMessageStart(grid);
    await page.screenshot({ path: `test-results/chat-images-${count}-waiting.png`, animations: "disabled" });
    await expect(grid.locator('[data-ui="media-image"][data-state="ready"]')).toHaveCount(visible, { timeout: 25000 });
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(8000);
    await expect(grid.getByRole("progressbar")).toHaveCount(0);
    await expectAtMessageStart(grid);
    const reply = grid.locator("xpath=ancestor::li[1]");
    await expect(reply.getByRole("button", { name: "Копировать сообщение" })).toHaveCount(0);
    await expect(reply.getByRole("button", { name: "Лайк", exact: true })).toBeVisible();
    const images = grid.getByRole("img");
    const sources = await images.evaluateAll(elements => elements.map(element => {
      const image = element as HTMLImageElement;
      return { src: image.src, ratio: image.naturalWidth / image.naturalHeight };
    }));
    expect(new Set(sources.map(image => image.src)).size).toBe(visible);
    expect(sources.every(image => image.ratio === 9 / 16)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (count > visible) {
      await grid.getByRole("button", { name: `Открыть ещё ${count - visible} фото` }).click();
    } else {
      await grid.getByRole("button", { name: /Открыть файл/ }).last().click();
    }
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    if (count > visible) {
      const thumbnails = dialog.getByTestId("file-preview-thumbnail");
      // This conversation already contains one earlier image.
      await expect(thumbnails).toHaveCount(count + 1);
      await expect(thumbnails.nth(1 + visible)).toHaveAttribute("aria-current", "true");
    }
    await expect(dialog.locator('img[src*="f1000000-"]').first()).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    expect(writes).toEqual([]);
    expect(errors).toEqual([]);
  });
}
