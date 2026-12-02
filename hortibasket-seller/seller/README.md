# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

The Seller Portal Sales page summarizes non-cancelled order value, delivered sales, active orders, units, daily trends, top products, and recent orders with customer names and product line items for the selected 7-, 30-, or 90-day range. Order values include GST and are not payout totals.

The Payouts page lists orders eligible after all non-cancelled seller items are delivered. The estimate deducts an 8.5% commission from product value before GST and includes the product GST in the seller amount. TCS, GST on commission, and transfer charges are excluded. Transfers are manual: an admin records a completed payment and its reference; the portal does not initiate transfers.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and Oxlint's TypeScript related rules in your project.
