import type { Page, Request } from "@playwright/test";
import { expect, test } from "./fixture";

const CHAT = "https://chat.test/";
const PASSWORD = "correct horse battery";

type Sent = { messages: { role: string; content: { type: string; text: string }[] }[] };

const sse = (...events: object[]) => events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join("");

const answer = (text: string) =>
  sse(
    { type: "step", name: "read_yc_profile", input: { slug: "taiga" } },
    { type: "text", text },
    {
      type: "done",
      stopReason: "end_turn",
      messages: [
        { role: "assistant", content: [{ type: "tool_use", id: "t1", name: "read_yc_profile", input: { slug: "taiga" } }] },
        { role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: [] }] },
        {
          role: "assistant",
          content: [
            { type: "text", text, citations: [{ type: "search_result_location", source: "https://example.com/report", title: "Billing report 2026", cited_text: "x", search_result_index: 0, start_block_index: 0, end_block_index: 1 }] },
          ],
        },
      ],
    },
  );

async function fakeChat(page: Page, reply: (body: Sent) => string) {
  const requests: Request[] = [];
  await page.route(CHAT, (route) => {
    const request = route.request();
    requests.push(request);
    if (request.headers().authorization !== `Bearer ${PASSWORD}`) return route.fulfill({ status: 401, contentType: "application/json", body: '{"error":"Wrong password."}' });
    return route.fulfill({ status: 200, contentType: "text/event-stream", body: reply(request.postDataJSON() as Sent) });
  });
  return requests;
}

async function unlock(page: Page, password = PASSWORD) {
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Unlock" }).click();
}

test("companies added as context reach Claude once, and the answer shows with its sources", async ({ page }) => {
  const requests = await fakeChat(page, (body) => answer(body.messages.length === 1 ? "[Taiga](company:taiga) beats [ClaimGlide](company:claimglide) in [RCM](group:rcm). [Ghost](company:ghost)" : "Vets pay less per claim."));

  await page.goto("./healthcare/rcm?company=taiga");
  await page.getByRole("complementary", { name: "Taiga details" }).getByRole("button", { name: "Chat", exact: true }).click();
  const rail = page.getByRole("navigation", { name: "Industries and groups" });
  await expect(rail.getByRole("link", { name: /^Ask/ })).toHaveText("Ask1");
  await rail.getByRole("link", { name: /^Ask/ }).click();

  await unlock(page, "wrong password");
  await expect(page.getByRole("region", { name: "Taiga in focus" })).toBeVisible();
  await page.getByLabel("Question").fill("Who does Taiga sell to?");
  await page.getByLabel("Question").press("Enter");
  await expect(page.getByText("That password did not work.")).toBeVisible();
  await unlock(page);
  await expect(page.getByLabel("Question")).toHaveValue("Who does Taiga sell to?");

  const picker = page.getByRole("combobox", { name: "Add a company to the chat" });
  await picker.fill("ClaimGl");
  await page.getByRole("option", { name: /ClaimGlide/ }).click();
  await expect(page.getByRole("region", { name: "Companies in this chat" }).getByRole("listitem")).toHaveText([/Taiga$/, /ClaimGlide$/, "Remove all", ""]);

  await page.getByLabel("Question").fill("Who does Taiga sell to?");
  await page.getByRole("button", { name: "Send" }).click();
  const thread = page.locator(".exchange");
  await expect(thread.locator(".question")).toHaveText("Who does Taiga sell to?");
  await expect(thread.locator(".context-note")).toHaveText("Added Taiga, ClaimGlide");
  await expect(thread.locator(".markdown")).toHaveText("Taiga beats ClaimGlide in RCM. Ghost");
  await expect(thread.locator(".steps")).toContainText("Read the YC profile of Taiga");
  await expect(thread.locator(".markdown").getByRole("link", { name: "RCM" })).toHaveAttribute("href", /\/yc-dashboard\/healthcare\/rcm/);
  await expect(thread.getByRole("link", { name: "Open side by side" })).toHaveAttribute("href", /\/compare\?.*cmp=\d+%2C\d+/);
  await thread.getByRole("button", { name: "ClaimGlide" }).click();
  await expect(page.getByRole("complementary", { name: "ClaimGlide details" })).toBeVisible();
  await page.getByRole("button", { name: "Close details" }).click();
  await expect(thread.getByRole("link", { name: "Billing report 2026" })).toHaveAttribute("href", "https://example.com/report");

  const first = requests.at(-1)!.postDataJSON() as Sent;
  expect(first.messages).toHaveLength(1);
  expect(first.messages[0]!.content[0]!.text).toMatch(/^<companies_added>\n<company name="Taiga"[\s\S]*<company name="ClaimGlide"/);
  expect(first.messages[0]!.content[1]!.text).toBe("Who does Taiga sell to?");

  await page.reload();
  await expect(thread).toHaveCount(1);
  await page.getByRole("button", { name: "Remove ClaimGlide from the chat" }).click();
  await page.getByLabel("Question").fill("What if it sold to vets?");
  await page.getByLabel("Question").press("Enter");
  await expect(thread.nth(1).locator(".markdown")).toHaveText("Vets pay less per claim.");
  await expect(thread.nth(1).locator(".context-note")).toHaveText("Removed ClaimGlide");

  const second = requests.at(-1)!.postDataJSON() as Sent;
  expect(second.messages.map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant", "user"]);
  expect(second.messages[2]).toEqual({ role: "user", content: [{ type: "tool_result", tool_use_id: "t1", content: [] }] });
  expect(second.messages[4]!.content.map((b) => b.text)).toEqual(["<companies_removed>ClaimGlide</companies_removed>", "What if it sold to vets?"]);

  await page.getByRole("button", { name: "New chat" }).click();
  await expect(thread).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Companies in this chat" })).toContainText("Taiga");
});

test("a failed answer can be tried again, and the compare page sends its companies to the chat", async ({ page }) => {
  let calls = 0;
  await fakeChat(page, () => (++calls === 1 ? sse({ type: "text", text: "Half" }, { type: "error", message: "Claude is not available now. Try again soon." }) : answer("Done now.")));

  await page.goto("./healthcare/rcm?company=taiga");
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await page.getByRole("button", { name: "ClaimGlide", exact: true }).click();
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await page.getByRole("link", { name: /Compare/ }).click();
  await page.getByRole("button", { name: "Ask about these" }).click();
  await expect(page).toHaveURL(/\/yc-dashboard\/ask/);
  await unlock(page);

  await expect(page.getByRole("region", { name: "Companies in this chat" })).toHaveText(/Taiga.*ClaimGlide/);
  await page.getByRole("button", { name: /Compare Taiga and ClaimGlide/ }).click();
  await expect(page.getByRole("alert")).toHaveText(/Claude is not available now/);
  await expect(page.locator(".exchange")).toHaveCount(0);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".exchange .markdown")).toHaveText("Done now.");
  await expect(page.getByRole("alert")).toHaveCount(0);

  const removeAll = page.getByRole("button", { name: "Remove all companies from the chat" });
  await removeAll.click();
  await expect(page.getByRole("region", { name: "Companies in this chat" }).getByRole("listitem")).toHaveCount(1);
  await expect(removeAll).toHaveCount(0);
  await expect(page.getByLabel("Question")).toBeFocused();
  await page.getByLabel("Question").fill("Which groups grew the most?");
  await page.getByLabel("Question").press("Enter");
  await expect(page.locator(".exchange").nth(1).locator(".context-note")).toHaveText("Removed Taiga, ClaimGlide");
});
