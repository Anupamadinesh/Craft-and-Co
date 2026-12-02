# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

## Admin portal

The admin portal includes seller and product review, category management, and order management. The Orders page supports order search and status filtering, customer and payment details, and seller-specific shipment status and tracking updates. Shipment changes use the same transition rules as the seller portal; cancelling a shipment restores its reserved stock.

The Payouts page lists seller orders eligible after every non-cancelled item for that seller has been delivered. It estimates commission at 8.5% of product value before GST. TCS, GST on commission, and transfer charges are excluded. Admins can record a completed manual transfer with its payment reference; the system does not initiate bank transfers.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and Oxlint's TypeScript related rules in your project.
