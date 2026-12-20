# Keep sign-in clear of the story on short screens

2026-12-20. [#111](https://github.com/kairos-engineering/bob-platform/issues/111). Amends the narrow-screen placement in [0110](0110-sign-in-from-the-hero.md).

Centering the card at every phone height hid the end of the headline. The sign-in fields and buttons were also 32 px tall. The shared form now gives the controls and account type labels at least 44 px of height through 699 px wide, both on the landing page and on the login page.

Below 1000 px wide, reserve room for four lines of the story and for the playback control. Center the card in the viewport when it fits and move it below the text when it does not. The card scrolls internally for longer forms and errors. Below 800 px tall, tighten its spacing and keep the heading as its accessible name. The submit button still names the action visually.

The desktop layout, playback, reduced motion and local registration rule stay the same.
