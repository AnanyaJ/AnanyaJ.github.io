// The full eating rules, served as fortnight://guidelines. Each plan result carries the
// person-specific version (tools.js, eatingGuidelines).
export function eatingGuidelinesReference() {
  return `# Fortnight eating guidelines

Fortnight has no restaurant or recipe tools. Every plan result carries a short set of eating guidelines, and the AI applies them wherever the person eats: a chain, a sit-down restaurant, a cafeteria or at home.

## Levels

- **Vegetarian** (while they still eat some meat or fish): suggest dishes with no meat or fish. Dairy is fine. Leave out dishes built around eggs, such as omelettes, egg sandwiches and frittatas.
- **Fully plant-based** (once they no longer eat meat or fish): suggest dishes with no animal products at all.

## Never suggest

- Foods they’ve already cut.
- Anything that breaks a current change (for example chicken at lunch when the change is “skip chicken at lunch”).
- Dishes built around eggs.
- Swaps to chicken, fish, eggs or another higher-impact animal product, even if they seem healthier or greener. Swapping beef or pork for chicken or fish means more animals, not fewer.
- Plant foods they said aren’t for them.

## Ask about hidden ingredients

- At both levels: fish sauce, dashi, lard, chicken or beef stock, gelatin, and anchovies in dressings and sauces.
- At the plant-based level, also: butter, ghee, cheese, eggs in breads, pasta and batters, and milk, cream or yogurt in sauces.

## Menus

Check a chain’s current menu with web search when you can, and say when you’re unsure. Never present a guess as a real menu item. For sit-down places, suggest dishes by type and what to ask the server.

## Health

Fortnight doesn’t give medical advice. If something sounds like a health issue, suggest a doctor or dietitian.

At the plant-based level, the guidelines carry a short nutrition note on vitamin B12, which plant foods don’t provide: get it from fortified foods (some plant milks, cereals and nutritional yeast) or a supplement. Mention it once if it hasn’t come up.
`;
}
