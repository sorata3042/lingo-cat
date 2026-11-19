# CatSpanish look — design (short)

**Intent:** Make LingoCat feel like Memrise's CatSpanish (2013 iOS app) as a homage, based on a screenshot of its
quiz and reveal screens. Feel, not a copy: no CatSpanish name, logo or art.

**Reference (screenshot):** blue textured top band; square cat photo in a white frame with soft shadow, centered and
straddling the band; phrase in bold blue rounded type, translation smaller and lighter below; answers as full-width
stacked blue buttons (slightly rounded, white text); green "Got it" button; thin yellow-on-blue progress bar at the
very bottom; flat, calm 2013 iOS feel.

**Goals**

- Learn and Quiz screens match the reference layout.
- Home screen takes the colors and fonts only (layout unchanged).

**Non-goals / anti-goals**

- No meme captions, chunky outlines or LOLcat styling (rejected in an earlier attempt).
- No pause button, Facebook icon or photo credit.
- No logic, data or keyboard-shortcut changes.

**Approaches considered**

1. Restyle only (colors, fonts, frames), keep current layouts. Rejected: the resemblance lives in the layout.
2. **Match session layouts + carry colors/fonts to home (chosen by user).**
3. Rebuild every screen, home included, in the CatSpanish layout. Rejected: the screenshot shows no home screen to
   match.

**Design (as approved)**

- **Session shell:** blue band (subtle texture) across the top; exit ✕, session title and reading toggle in white on
  it. White body. Thin yellow-on-blue progress bar fixed to the bottom of the viewport.
- **Learn:** square framed photo straddling the band → reading aid (when on) → phrase (bold blue) → translation
  (smaller, lighter). Green **"Got it"** replaces Next (Enter still advances); Back becomes a small text link. Phrase
  case is as authored (no forced lowercase).
- **Cat-to-Phrase & Reading Recognition:** square photo → prompt → 4 full-width stacked blue answer buttons (`1`–`4`).
  Reading Recognition now also shows the photo.
- **Phrase-to-Meaning:** phrase in the band, no top photo (it would give the answer away); options stay a 2×2 grid of
  square photos with the meaning below each.
- **After answering:** options turn green/red; a short "Purr-fect!" / "Not quite" line plus a green **Got it** button
  replace the current feedback panel.
- **Home:** blue band holds the "LingoCat" title and language switcher; white page; cards and buttons in the slightly
  rounded blue style; stats and level path layout unchanged.
- **Type & color:** Nunito (Google Font) as the app font; JP/KR font stacks unchanged. Blue (`blue-*`) stays the
  accent; green only for "Got it".
- **Docs:** update CLAUDE.md styling notes to describe the look.

**Left to the builder:** exact blue shades and band texture, spacing, band height per screen, how the summary and
"level learned" screens adopt the style (keep them consistent with the above).
