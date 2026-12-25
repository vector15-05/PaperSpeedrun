# React Bits components

Copied from [React Bits](https://reactbits.dev) (TypeScript + CSS variants) by
David Haz, under the MIT + Commons Clause license in `LICENSE.md`: free to use
as part of this site, not to be resold or redistributed as components.

| Component | Used for | Changes from upstream |
| --- | --- | --- |
| Aurora | Animated background behind the home page hero | none |
| BlurText | The hero headline's blur-in reveal | `as` prop, so it can render as a heading |
| GradientText | The brand name in the header | none |
| ShinyText | The badge above the headline | none |
| SpotlightCard | Cards that light up under the pointer | none |

They are written without `noUncheckedIndexedAccess`, so `apps/web/tsconfig.json`
leaves that check off (the rest of the repo keeps it on).
