# Craft&Co – Customer UI (Hortibasket)

## Run it
    npm install
    npm run dev        # opens http://localhost:5173

## Day 1 checklist
- [ ] Project runs, header + footer visible on every route (/, /shop, /cart ...)
- [ ] Hamburger opens SideMenu; Esc, backdrop click and link click all close it
- [ ] Search box navigates to /shop?q=your-text
- [ ] Footer newsletter validates email; footer columns open/close on a phone-width window

## Try yourself (no AI for 20 minutes each)
1. Change --acc in src/index.css to another colour and watch the whole site update.
2. Add a "Journal" link to the header nav and to the side menu.
3. Make the header cart count turn into "9+" when the number is above 9 (fake it with a const).
4. Bug hunt: remove the cleanup `return () => ...` in SideMenu and open/close the menu a few times. What goes wrong?
