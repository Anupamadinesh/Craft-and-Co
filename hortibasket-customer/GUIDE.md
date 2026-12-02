# Customer UI guide

## What is built (all with mock data in src/data/products.js)
| Page | File | Main ideas |
|---|---|---|
| Home | pages/Home.jsx | sections, `.map()`, links with query params |
| Shop | pages/Shop.jsx | filters in state, `useMemo`, URL params with `useSearchParams` |
| Product | pages/Product.jsx | route params, pincode check, GST breakdown, related items |
| Cart | pages/Cart.jsx | quantities, totals, shipping rules |
| Checkout | pages/Checkout.jsx | form validation, COD vs online rule, order success |
| Wishlist | pages/Wishlist.jsx | shared state |
| Login | pages/Login.jsx | form validation (backend comes later) |

Shared logic: `context/StoreContext.jsx` (pincode, cart, wishlist, saved in localStorage) and `lib/shop.js` (delivery rules, GST, totals).

## Not built yet
Quick view popup, real payment, real login, order history, product reviews.

## How to study this code (do this for each page)
1. Open the page in the browser, then read its file top to bottom.
2. Find where each piece of state is created (`useState`) and where it changes.
3. Change one rule and predict the result before you save (for example the COD limit in `lib/shop.js`).
4. Break it on purpose (empty cart, wrong pincode, remove a `key`) and read the error.

## Exercises
- Add a "Recently viewed" row to the Product page.
- Add a coupon code box to the Cart (10% off with code CRAFT10).
- Add a "Rating" filter to the Shop.
- Make the Wishlist heart count show "9+" above 9.

## Next: backend (MongoDB, Express, Node)
1. `server/` folder: Express app, `.env` for secrets, Mongoose models.
2. Models: User (name, email, passwordHash, role), Product (the fields in products.js + sellerId, images), Order (items, address, payment, status).
3. Endpoints the customer UI needs:
   - GET  /api/products and /api/products/:id
   - GET  /api/delivery/check?pin=676319&productId=3
   - POST /api/auth/register, POST /api/auth/login (returns the role)
   - POST /api/orders (the server recalculates prices; never trust prices from the browser)
4. Replace `data/products.js` with fetch calls, one page at a time.
5. Security: hash passwords (bcrypt), validate input, check the role on every protected route, keep secrets out of Git.

## Deploy
Frontend on Vercel (`npm run build`, output folder `dist`). Backend on Render or Railway, database on MongoDB Atlas.
