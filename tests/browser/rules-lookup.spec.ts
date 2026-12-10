import { test, expect, type Page } from "@playwright/test";

// The test server seeds this session for "browser-rules", so the spec signs
// in zero times and does not eat into the shared sign-in rate limit.
const RULES_SESSION = "browser-rules-session-token-000000000000000";

async function signIn(page: Page) {
  await page.context().addCookies([
    {
      name: "dmct_session",
      value: RULES_SESSION,
      url: test.info().project.use.baseURL!,
    },
  ]);
  const campaign = (
    await (
      await page.request.post("/api/campaigns", {
        data: { name: "Rules lookup" },
      })
    ).json()
  ).campaign;
  const monster = (
    await (
      await page.request.post(`/api/campaigns/${campaign.id}/monsters`, {
        data: {
          name: "Test mage",
          type: "Medium humanoid",
          challengeRating: "6",
          armorClass: 12,
          hitPoints: 40,
          speed: "30 ft.",
          stats: "",
          abilities: "Actions\nStaff — Melee attack.",
          spells:
            "Spellcasting\nThe mage casts spells.\nAt will: mage hand\nLevel 3 (3 slots): fireball (self only), hold person",
          notes: "",
          spellSlots: [0, 0, 3],
          source: "TST",
          favorite: false,
        },
      })
    ).json()
  ).monster;
  return { campaign, monster };
}

test("the rules lookup searches, filters, follows links and pins favourites", async ({
  page,
}) => {
  const { campaign } = await signIn(page);
  await page.goto(`/campaigns/${campaign.id}/campaign`);
  await expect(
    page.getByRole("button", { name: "Rules lookup", exact: true }),
  ).toBeVisible();

  // "/" opens the drawer from anywhere with the search box focused.
  await page.locator("body").press("/");
  const drawer = page.getByRole("dialog", { name: "Rules lookup" });
  const search = drawer.getByLabel("Search spells, items and conditions");
  await expect(search).toBeFocused();
  await expect(
    drawer.getByText(/4 spells, 7 items and 4 conditions/),
  ).toBeVisible();

  // Fuzzy search, 2024 printing first; Enter opens the best match.
  await search.fill("fbal");
  await expect(
    drawer.getByRole("button", { name: /^Fireball\s*XPHB/ }),
  ).toBeVisible();
  await search.press("Enter");
  await expect(drawer.getByRole("heading", { name: "Fireball" })).toBeVisible();
  await expect(drawer.getByText("XPHB · 2024 rules")).toBeVisible();
  await expect(drawer.getByText("150 feet")).toBeVisible();

  // Switching to 2014 rules shows the older printing.
  await drawer.getByLabel("Rules edition").selectOption("2014");
  await expect(drawer.getByText("PHB · 2014 rules")).toBeVisible();
  await drawer.getByLabel("Rules edition").selectOption("2024");

  // Pin it; it shows under Pinned with an empty search.
  await drawer.getByRole("button", { name: "Pin Fireball" }).click();
  await drawer.getByRole("button", { name: "Back" }).click();
  await search.fill("");
  await expect(drawer.getByRole("heading", { name: "Pinned" })).toBeVisible();
  await expect(drawer.getByRole("button", { name: /^Fireball/ })).toBeVisible();

  // Filters: spells of one class and level.
  await drawer.getByRole("button", { name: "Spells", exact: true }).click();
  await drawer.getByLabel("Spell level").selectOption("2");
  await expect(drawer.getByText("1 result")).toBeVisible();
  await drawer.getByRole("button", { name: /^Hold Person/ }).click();

  // A condition link inside the rules text opens that condition; Back returns.
  await drawer.getByRole("button", { name: "paralyzed" }).click();
  await expect(
    drawer.getByRole("heading", { name: "Paralyzed" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    drawer.getByRole("heading", { name: "Hold Person" }),
  ).toBeVisible();
  await drawer.getByRole("button", { name: "Close rules lookup" }).click();
  await expect(drawer).toBeHidden();

  // Items: rarity filter and item properties.
  await page.getByRole("button", { name: "Rules lookup", exact: true }).click();
  await drawer.getByRole("button", { name: "Items", exact: true }).click();
  await drawer.getByLabel("Rarity").selectOption("rare");
  await drawer.getByRole("button", { name: /^Heavy Bag of Holding/ }).click();
  await expect(drawer.getByText("It is very heavy.")).toBeVisible();
  await expect(drawer.getByText("Weight:")).toBeVisible();
});

test("monster spells and combat conditions open the rules lookup", async ({
  page,
}) => {
  const { campaign, monster } = await signIn(page);
  await page.goto(`/campaigns/${campaign.id}/bestiary/${monster.id}`);
  const block = page.getByLabel("Test mage stat block");
  await block.getByRole("button", { name: "fireball", exact: true }).click();
  const drawer = page.getByRole("dialog", { name: "Rules lookup" });
  await expect(drawer.getByRole("heading", { name: "Fireball" })).toBeVisible();
  await expect(block.getByText("(self only)")).toBeVisible();
  // Over the Bestiary entry the lookup has the keyboard: Esc closes it and
  // leaves the entry open.
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await block.getByRole("button", { name: "mage hand", exact: true }).click();
  await expect(
    drawer.getByRole("heading", { name: "Mage Hand" }),
  ).toBeVisible();
  await drawer.getByRole("button", { name: "Close rules lookup" }).click();
  await expect(block).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(block).toBeHidden();

  // Combat: a condition shows its rules as a tooltip and opens on click.
  await page.getByRole("button", { name: "Combat", exact: true }).click();
  await page
    .getByRole("button", { name: "Add combatants", exact: true })
    .click();
  const picker = page.getByRole("dialog");
  await picker.getByRole("tab", { name: "Single-use", exact: true }).click();
  await picker.getByLabel("Single-use name").fill("Victim");
  await picker
    .getByRole("button", { name: "Add single-use combatant", exact: true })
    .click();
  if (await picker.isVisible()) await page.keyboard.press("Escape");
  await page.getByLabel("Condition name", { exact: true }).fill("Prone");
  // The rules show while choosing the condition, before adding it.
  await expect(page.getByRole("note", { name: "Prone rules" })).toContainText(
    "While you have the Prone condition",
  );
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(
    page.locator('button[data-combatant-row] [title^="Prone: While"]'),
  ).toHaveCount(1);
  const prone = page.getByRole("button", { name: "Prone: show the rules" });
  await prone.hover();
  await expect(page.getByRole("tooltip")).toContainText(
    "While you have the Prone condition",
  );
  await prone.click();
  await expect(drawer.getByRole("heading", { name: "Prone" })).toBeVisible();

  // Combat shortcuts keep working while the lookup is open, outside it.
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.keyboard.press("?");
  await expect(
    page.getByRole("heading", { name: "Keyboard shortcuts", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(/Look up a spell, item or condition/),
  ).toBeVisible();
});

test("spell, item and condition names in notes open the rules lookup", async ({
  page,
}) => {
  const { campaign } = await signIn(page);
  const session = (
    await (
      await page.request.post(`/api/campaigns/${campaign.id}/sessions`, {
        data: {
          title: "Into the cave",
          date: "",
          notes:
            '<p>The shaman casts <span data-rule="spell:hold person:PHB">hold person</span> and drops a <span data-rule="item:Bag of Holding:DMG">bag</span>.</p>',
          status: "planned",
          sortOrder: 0,
        },
      })
    ).json()
  ).session;
  await page.goto(`/campaigns/${campaign.id}/sessions/${session.id}`);
  const notes = page.getByRole("textbox", { name: /notes/i }).first();
  // In the editor a click offers the lookup; it does not jump away while typing.
  await notes.getByText("hold person").click();
  await page.getByRole("button", { name: "Look up hold person" }).click();
  const drawer = page.getByRole("dialog", { name: "Rules lookup" });
  await expect(
    drawer.getByRole("heading", { name: "Hold Person" }),
  ).toBeVisible();
  await drawer.getByRole("button", { name: "Close rules lookup" }).click();
  // A link to the 2014 printing opens the 2024 one under the 2024 rules.
  await notes.getByText("bag").click({ modifiers: ["ControlOrMeta"] });
  await expect(drawer.getByText("XDMG · 2024 rules")).toBeVisible();
});
