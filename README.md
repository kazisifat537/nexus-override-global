# Nexus Override Global — Official Multi-Product Website (v4)

Modular dark-mode corporate website for **Nexus Override Global** (Parent Technology Brand), engineered to scale across multiple independent products and divisions—starting with **Nexus Override Apparel (NOA v1.2.0)**.

## Highlights (v4)
- **Parent-Company-First & Multi-Product Ready:** Dedicated `Products` catalog powered by `data/products.json` so future apps from Nexus AI, Nexus Cloud, and Nexus Digital Labs drop in seamlessly alongside NOA.
- **5-Phase Public Roadmap Restored:** Overall progress bar + 3-column board (`Completed`, `In Progress`, `Planned`) with local-only interest selections, while keeping internal 10-department org details private.
- **Unified Navbar + Side Menu Drawer (`☰`) on Desktop/Web AND Mobile:** Zero three-dot (`⋮`) menus anywhere. Desktop/Web view features the full horizontal Navbar (`Home`, `Products`, `Divisions`, `Roadmap`, `About`, `Contact`), `Search Ctrl+K`, and the `☰` Side Menu Drawer; Mobile uses the clean single-line header + `☰` Drawer.
- **Bilingual (EN / বাংলা):** UI language toggle across core pages and interactive features; some technical text is intentionally retained in English.

## Local Preview
Open via VS Code **Live Server** (`Go Live`) or run:
```bash
python -m http.server 8000
```
Then visit `http://localhost:8000`.

## Release and form configuration
- The bundled download links and digests are pinned to v1.2.0. Live GitHub sync accepts a newer release only when both platform assets have SHA-256 digests. VirusTotal links are derived from each digest; the link is not evidence of a scan result.
- Contact and launch-update forms use the existing Web3Forms configuration. A successful response confirms a submission, not a subscription or email delivery. Verify actual inbox delivery before publicizing it.
- The plate calculator is a sample, not a production artwork imposition engine. Mirror and UV are sample preview controls.
- Roadmap interest selections are local to the browser; there is no shared vote database.

## Verification before production
- Run `node tests/regression.mjs` for mocked regression tests (calculator, navigation, release data, forms, clipboard).
- For a browser smoke test, install Python Playwright and Chromium (`python -m pip install playwright`, `python -m playwright install chromium`), run the local preview server, and run `python tests/smoke.py`. Set CHROMIUM_PATH if using a separate Chromium installation.
- Check the preview deployment in Vercel with desktop and mobile browsers, verify the new response headers and external font/form/API behavior, confirm actual inbox delivery, review website privacy/terms, and independently verify installer scan reports before production.
