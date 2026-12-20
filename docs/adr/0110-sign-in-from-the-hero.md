# Visitors sign in from the hero of the public page

_Accepted 2026-12-20 for [#102](https://github.com/kairos-engineering/bob-platform/issues/102). Extends [0098](0098-public-construction-story.md). Keeps the registration rule of [0090](0090-hosted-demo-has-two-operator-provisioned-accounts.md)._

A visitor who wanted to sign in pressed the header link, waited for `/login` and typed the credentials there. The story already holds the visitor's attention, so the credentials go on the page itself.

**One form, two places.** `LoginForm` renders the form alone. `/login` wraps it in a centered `main`. The public page mounts it through `HeroSignIn` when the visitor has no session. Both show the same fields and errors, and both read the same registration rule: **Crear cuenta** appears only where `signUpOpen` allows it, so the hosted demo shows only **Iniciar sesión**. A successful sign-in opens `/chat`.

**Fixed over the story.** The form sits in a card fixed to the viewport, over the story, up to `max-w-sm`, always centered horizontally. It stays put while the story plays, scrolls or resizes, and the card keeps a frosted background so the story shows through. Around the card the story stays clickable, so the pause control still works. On a phone the card is centered on the screen. From 1000 px wide it centers between the header and the characters' faces, so it never covers a face, including when the characters jump at the ribbon cut. The heading is an `h2`: the story's opening line stays the page's only `h1`, and the form takes its name from that heading. On screens up to 700 px tall the card tightens its padding and gaps so it covers less.

**The headline stays clear of the card.** From 1000 px wide the headline column ends before the card's left edge and the type is slightly smaller. Measured from 1000 × 700 up to 1920 × 1080, and on a 390 × 844 phone, no word of the headline or the promise sits under the card and no face does.

**Private pages still use `/login`.** `/chat`, `/tenders` and `/received` send a visitor without a session to `/login`, and the browser scenarios start there. The page stays and shares the form.

**One entry for visitors.** The header no longer shows «Iniciar sesión» to a visitor. The form is always on screen, so a second entry would repeat it. A signed-in visitor sees no form, and the header keeps «Abrir agente» for them.

Out of scope: password reset and any change to the registration rule.

## Considered options

- A dialog opened from the header link. Rejected: it keeps the extra press this record removes.
- The form beside the story in a split layout. Rejected: the request places the form in the middle of the screen.
- Redirect `/login` to `/`. Rejected: the page is the target of the private pages' redirects and of the browser scenarios, and it needs none of the story.
- Keep the header link beside the form. Rejected: two entries for one action, and the form never leaves the screen.
- Move the characters to make room for a centered card. Rejected: the story is a separate decision, so the card moves and the headline gives way.

## Consequences

- Below 1000 px wide, such as a small window or a tablet in portrait, the card is centered and can cover part of the headline, and at 900 × 700 or smaller part of the characters' faces. A 375 × 667 phone loses about 6 px at the bottom of the last headline line, and a 320 × 568 phone loses part of the headline, under the card.
- On desktop the card sits above the middle of the screen, not on it, because the characters stand in the middle of the lower half.
- Every visitor to `/` loads the sign-in form's code with the story.
