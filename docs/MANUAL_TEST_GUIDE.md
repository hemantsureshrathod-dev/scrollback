# ScrollBack — Manual Verification Guide (Real Archive & Physical Devices)

Use this checklist to verify ScrollBack locally with your real Instagram archive (~616 MB) and physical mobile devices before Phase 09 deployment. **Do not include private chat screenshots or identifying details in shared logs.**

## Setup
1. Build and start the local production preview:
   ```bash
   npm run build
   npm run preview -- --port 5182
   ```
2. Open `http://localhost:5182/` in Desktop Chrome/Edge and open **DevTools → Network** (check *Preserve log*) and **Console**.

---

## Test A — Content Only (~616 MB Real Archive)
1. Confirm **Content Only** is selected by default.
2. Click **Get my Wrapped (Select ZIP)** and select your Instagram ZIP(s).
3. Observe processing stages and note total duration.
4. Verify in **Network**: zero requests outside `localhost:5182` (only `/assets/worker-*.js` and local chunks/fonts).
5. Verify in **Studio** and **Story Player**: zero conversation cards appear (`Inbox`, `Top Chat`, `Midnight Person`, `Streak`, `Gone Quiet`, `Unexpected`, `Comeback`, `Texting Age`).
6. Switch reporting years (if multi-year) and verify cards update cleanly.
7. Export a **Safe to Share** PNG (`Save image`) and verify `1080×1920` output redacts your name, handle, and avatar.
8. Click **Use a different export** to reset the session; confirm `localStorage` and `sessionStorage` are empty.

## Test B — Mid-Run Cancellation
1. Select the ~616 MB ZIP again.
2. Click **Cancel processing** during active reading.
3. Confirm the UI returns cleanly to the landing page with no errors and remains responsive for a new selection.

## Test C — Full Experience *(Optional — Only if you explicitly want local DM analysis)*
1. Select **Full Experience** in the mode picker (or toggle in Studio and confirm the prompt).
2. Re-select your archive, wait for completion, and spot-check a Safe to Share PNG and (if supported) MP4 export.
3. Switch back to **Content Only** and confirm conversation cards and DM data are cleared.

---

## Results Log Template
- **Browser & OS / Device:**
- **Archive Size & Format (single ZIP / multi-ZIP / folder):**
- **Test A (Content Only):** Duration `____` · Console errors `____` · External requests `____` · PNG OK `Y/N`
- **Test B (Cancel):** Clean reset `Y/N`
- **Test C (Full Experience, optional):** Duration `____` · Mode switch back to Content Only cleared DMs `Y/N` · MP4 OK `Y/N`
