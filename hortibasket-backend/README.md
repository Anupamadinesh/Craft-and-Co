# HortiBasket customer backend

## Setup
1. Copy `.env.example` to `.env`.
2. Set `MONGO_URI` to the existing `craftandco` database. It is the customer backend's primary connection for customer accounts, orders, and atomic inventory reservations; it must not point at a new database.
3. Set `SELLER_MONGODB_URI` to the same `craftandco` database using a separate MongoDB user with read-only access to `products`, `sellers`, and `categories`. The customer backend uses it for the current catalog, category options, and seller delivery settings. Development can temporarily fall back to `MONGO_URI`; production requires the read-only URI. Never put either URI in frontend configuration or commit `.env`.
4. `SELLER_UPLOADS_DIR` must point to the persistent uploads directory used by the seller backend. The default `../backend/uploads` is correct for this workspace. In deployment, mount the same persistent volume at this path for both backends.
5. Run:
       npm install
       npm run dev      # API on http://localhost:5000

Both backends use the same `craftandco` database but remain separate services. The seller/admin backend owns seller, admin, product, category, and approval writes. On seller-backend startup, five initial categories are inserted only when missing; existing category settings and product data are not overwritten. The customer backend reads the catalog and active category options from the same database and owns customer/order writes; checkout also atomically decrements product stock, and seller cancellation atomically restores stock. Return requests are created by the customer backend and reviewed by the seller/admin backend through the shared `returnrequests` collection. Grant the customer primary database user the minimum collection-level permissions needed for `customers`, `orders`, and `returnrequests` reads/writes and `products` reads/updates. Its `SELLER_MONGODB_URI` user should remain read-only for `products`, `sellers`, and `categories`. The seller backend needs read/write access to the collections it owns plus product stock updates, order reads/status updates, and `returnrequests` reads/writes. Do not grant either application admin privileges. Products are limited to approved, active products whose seller is approved.

## Test
- http://localhost:5000/api/health
- http://localhost:5000/api/categories
- http://localhost:5000/api/products
- http://localhost:5000/api/products?cat=wooden
- http://localhost:5000/api/delivery/check?pin=676319&productId=YOUR_24_CHARACTER_PRODUCT_ID

Start the customer frontend with `npm run dev` from `hortibasket-customer`. It uses `http://localhost:5000` by default; set `VITE_CUSTOMER_API_URL` only when the customer API is hosted elsewhere. Product images from `/uploads/...` are served by the customer API at `/catalog-images/...` using the shared uploads volume.
