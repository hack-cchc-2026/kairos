# Demo mode marks each reply, not the screen

_Accepted 2026-12-19 for [#78](https://github.com/kairos-engineering/bob-platform/issues/78). Changes the demo notice of [DESIGN.md](../../DESIGN.md#state-and-copy). Keeps [0090](0090-hosted-demo-has-two-operator-provisioned-accounts.md)._

With `AGENT_MODE=demo`, every screen with the app header shows «Modo de prueba · respuestas simuladas»: in the header on wide screens and above the conversation on phones. The hosted demo is shown to people who should read the agents' work, and the notice competes with it. Each simulated reply already starts with «KAI · Modo de prueba ·» or «Bob · Modo de prueba ·» (`src/server/agent.ts`), so a reply cannot pass for the model's.

**The notices go.** `AppHeader` and `ChatPanel` stop rendering the notice on every viewport. The `demo` property that only fed it leaves `AppHeader`, `Home`, `Workspace` and `ChatPanel`, and so do the `.notice` rules of the header and the conversation in `src/app/shell.css`.

**The replies keep their mark.** The demo simulator, its prefix and `AGENT_MODE` do not change. Live mode never showed the notice and still does not.

## Considered options

- Keep the notice on phones only. Rejected: the reply prefix already identifies the simulator on every viewport.
- Keep the notice and hide it on the hosted demo. Rejected: it would need a second switch next to `AGENT_MODE` for a text the prefix already gives.

## Consequences

- A person sees that a conversation is simulated once its first reply arrives, not before.
- The browser and smoke checks of the prefix stay as they are.
