console.error(
  "Product seeding is disabled: customer products are read from the shared seller catalog. No database changes were made."
);
process.exitCode = 1;
