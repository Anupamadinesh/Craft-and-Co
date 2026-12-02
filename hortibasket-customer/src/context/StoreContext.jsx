import {
  createContext,
  useContext,
  useEffect,
  useState
} from "react";

import {
  getCategories,
  getProducts
} from "../services/productApi.js";
import {
  getCustomerProfile,
  getCustomerState,
  saveCustomerState
} from "../services/customerApi.js";

import {
  getCustomerToken,
  clearCustomerAuth,
  subscribeCustomerAuth
} from "../services/customerAuth.js";

const Ctx = createContext(null);

const PRODUCT_ID_PATTERN = /^[a-f\d]{24}$/i;
const STALE_ITEMS_NOTICE =
  "Some saved items were outdated and removed. Add available products again from the shop.";

const load = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};

const normalizeCart = (value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {
      value: {},
      removed: Boolean(value)
    };
  }

  const entries = Object.entries(value);
  const validEntries = entries.filter(([key, quantity]) => {
    const parts = String(key).split("::");
    const [id, variantId] = parts;
    return PRODUCT_ID_PATTERN.test(id) &&
      (parts.length === 1 || (parts.length === 2 && Boolean(variantId))) &&
      (!variantId || /^[0-9a-f-]{36}$/i.test(variantId)) &&
    Number.isSafeInteger(Number(quantity)) &&
    Number(quantity) > 0;
  });

  return {
    value: Object.fromEntries(
      validEntries.map(([id, quantity]) => [id, Number(quantity)])
    ),
    removed: validEntries.length !== entries.length
  };
};

const normalizeWishlist = (value) => {
  if (!Array.isArray(value)) {
    return {
      value: [],
      removed: Boolean(value)
    };
  }

  const validItems = value.filter(
    (id) => typeof id === "string" && PRODUCT_ID_PATTERN.test(id)
  );

  return {
    value: [...new Set(validItems)],
    removed: validItems.length !== value.length
  };
};

export function StoreProvider({ children }) {
  const [pin, setPin] = useState(() => load("pin", ""));
  const [customerToken, setCustomerToken] = useState(getCustomerToken);
  const [session, setSession] = useState(null);
  const [guestCart, setGuestCart] = useState(() =>
    normalizeCart(load("craftco_guest_cart", {})).value
  );
  const [guestWish, setGuestWish] = useState(() =>
    normalizeWishlist(load("craftco_guest_wish", [])).value
  );
  const [accountCart, setAccountCart] = useState({});
  const [accountWish, setAccountWish] = useState([]);
  const [accountSyncError, setAccountSyncError] = useState("");
  const [accountStateNotice, setAccountStateNotice] = useState("");
  const [authRetry, setAuthRetry] = useState(0);
  const accountStateReady = Boolean(customerToken && session?.token === customerToken);
  const accountStateLoading = Boolean(customerToken && !accountStateReady && !accountSyncError);
  const customer = accountStateReady ? session.customer : null;
  const cart = customerToken ? (accountStateReady ? accountCart : {}) : guestCart;
  const wish = customerToken ? (accountStateReady ? accountWish : []) : guestWish;

  const setCart = (value) => {
    if (getCustomerToken() !== customerToken) return;
    if (!customerToken) setGuestCart(value);
    else if (accountStateReady) setAccountCart(value);
  };
  const setWish = (value) => {
    if (getCustomerToken() !== customerToken) return;
    if (!customerToken) setGuestWish(value);
    else if (accountStateReady) setAccountWish(value);
  };
  const retryAccount = () => {
    setAccountSyncError("");
    setAuthRetry((n) => n + 1);
  };

  const [locOpen, setLocOpen] = useState(false);

  // Dynamic product state
  const [products, setProducts] = useState([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [productsError, setProductsError] = useState("");
  const [reload, setReload] = useState(0);
  const [categories, setCategories] = useState([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoriesError, setCategoriesError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    getCategories({ signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) {
          setCategories(data);
          setCategoriesError("");
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setCategoriesError(error.message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setCategoriesLoading(false);
        }
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    localStorage.removeItem("customer");
    localStorage.removeItem("cart");
    localStorage.removeItem("wish");
    const updateAuth = () => {
      setCustomerToken(getCustomerToken());
    };
    const unsubscribe = subscribeCustomerAuth(updateAuth);
    updateAuth();
    return unsubscribe;
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setSession(null);
    setAccountCart({});
    setAccountWish([]);
    setAccountSyncError("");
    setAccountStateNotice("");
    if (!customerToken) return () => controller.abort();

    const isCurrent = () => !controller.signal.aborted &&
      getCustomerToken() === customerToken;

    async function loadAccount() {
      try {
        const [profile, saved] = await Promise.all([
          getCustomerProfile(customerToken, controller.signal),
          getCustomerState(customerToken, controller.signal)
        ]);
        if (!isCurrent()) return;
        if (!profile?.customer?.id || !saved) {
          throw new Error("Invalid customer account response");
        }
        const savedCart = normalizeCart(saved.cart);
        const savedWish = normalizeWishlist(saved.wishlist);
        setAccountCart(savedCart.value);
        setAccountWish(savedWish.value);
        if (savedCart.removed || savedWish.removed) {
          setAccountStateNotice(STALE_ITEMS_NOTICE);
        }
        setSession({ token: customerToken, customer: profile.customer });
      } catch (error) {
        if (!isCurrent()) return;
        if (error.status === 401 || error.status === 403) {
          clearCustomerAuth();
          setCustomerToken(null);
        } else {
          setAccountSyncError(error.message || "Unable to load your account");
        }
      }
    }
    loadAccount();
    return () => controller.abort();
  }, [customerToken, authRetry]);

  // Refresh products
  const refreshProducts = () => {
    setReload((current) => current + 1);
  };

  // Fetch approved products from backend
  useEffect(() => {
    const controller = new AbortController();

    setProductsLoading(true);
    setProductsError("");

    getProducts({ signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;

        if (!Array.isArray(data)) {
          throw new Error("Invalid product response");
        }

        const normalized = data.map((product) => ({
          ...product,
          id: String(product._id || product.id),
          stock: Math.max(0, Number(product.stock) || 0)
        }));

        setProducts(normalized);
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setProductsError(
            error.message || "Unable to load products"
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setProductsLoading(false);
        }
      });

    return () => controller.abort();
  }, [reload]);

  // Save pincode
  useEffect(() => {
    localStorage.setItem("pin", JSON.stringify(pin));
  }, [pin]);

  // Persist guest data only, never authenticated shopping data.
  useEffect(() => {
    localStorage.setItem("craftco_guest_cart", JSON.stringify(guestCart));
  }, [guestCart]);

  useEffect(() => {
    localStorage.setItem("craftco_guest_wish", JSON.stringify(guestWish));
  }, [guestWish]);

  useEffect(() => {
    if (!customerToken || !accountStateReady) return;
    const controller = new AbortController();
    const isCurrent = () => !controller.signal.aborted &&
      getCustomerToken() === customerToken;
    const timeout = window.setTimeout(async () => {
      if (!isCurrent()) return;
      try {
        await saveCustomerState(customerToken, accountCart, accountWish, controller.signal);
        if (isCurrent()) setAccountSyncError("");
      } catch (error) {
        if (!isCurrent()) return;
        if (error.status === 401 || error.status === 403) {
          clearCustomerAuth();
          setCustomerToken(null);
        } else {
          setAccountSyncError(error.message || "Unable to save your account items");
        }
      }
    }, 300);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [customerToken, accountStateReady, accountCart, accountWish]);

  // Add dynamic product to cart
  const add = (id, n = 1, variantId = "") => {
    const key = variantId ? `${String(id)}::${String(variantId)}` : String(id);

    const product = products.find(
      (p) => p.id === String(id)
    );

    const variant = variantId
      ? (product?.variants || []).find((item) => item.variantId === String(variantId))
      : null;
    if (!product) return;
    if (variantId && (!product.hasVariants || !variant || variant.active === false)) return;
    if (product.hasVariants && !variant) return;
    const availableStock = variant ? variant.stock : product.stock;
    if (availableStock <= 0) return;

    const quantity = Number(n);

    if (
      !Number.isInteger(quantity) ||
      quantity <= 0
    ) {
      return;
    }

    setCart((current) => {
      const existing = Number(current[key]) || 0;

      return {
        ...current,
        [key]: Math.min(
          existing + quantity,
          availableStock
        )
      };
    });
  };

  // Update cart quantity
  const setQty = (id, qty) => {
    const key = String(id);
    const quantity = Number(qty);

    if (!Number.isInteger(quantity)) return;

    setCart((current) => {
      const updated = { ...current };

      if (quantity <= 0) {
        delete updated[key];
        return updated;
      }

      const product = products.find(
        (p) => p.id === String(key).split("::")[0]
      );

      if (!product) return current;
      const [, variantId] = String(key).split("::");
      const variant = variantId
        ? (product.variants || []).find((item) => item.variantId === variantId)
        : null;
      if (variantId && (!product.hasVariants || !variant || variant.active === false)) {
        delete updated[key];
        return updated;
      }
      if (product.hasVariants && !variant) {
        delete updated[key];
        return updated;
      }
      const availableStock = variant ? variant.stock : product.stock;

      if (availableStock <= 0) {
        delete updated[key];
      } else {
        updated[key] = Math.min(
          quantity,
          availableStock
        );
      }

      return updated;
    });
  };

  // Clear cart
  const clearCart = () => setCart({});

  const logout = () => {
    clearCustomerAuth();
    setCustomerToken(null);
    setSession(null);
    setAccountCart({});
    setAccountWish([]);
    setAccountSyncError("");
    setAccountStateNotice("");
  };

  // Add or remove wishlist product
  const toggleWish = (id) => {
    const key = String(id);

    setWish((current) =>
      current.includes(key)
        ? current.filter((item) => item !== key)
        : [...current, key]
    );
  };

  // Match cart items with real MongoDB products
  const lines = Object.entries(cart)
    .map(([key, qty]) => {
      const [id, variantId] = String(key).split("::");
      const p = products.find(
        (product) => product.id === String(id)
      );
      const variant = variantId
        ? (p?.variants || []).find((item) => item.variantId === variantId)
        : null;
      return {
        p,
        variant,
        cartKey: key,
        qty: Number(qty)
      };
    })
    .filter(
      (line) =>
        line.p &&
        (!line.p.hasVariants || (line.variant && line.variant.active !== false)) &&
        Number.isInteger(line.qty) &&
        line.qty > 0
    );

  // Total cart quantity
  const cartCount = lines.reduce(
    (total, line) => total + line.qty,
    0
  );

  // Dynamic wishlist products
  const wishlistProducts = products.filter(
    (product) => wish.includes(product.id)
  );

  return (
    <Ctx.Provider
      value={{
        pin,
        setPin,
        locOpen,
        setLocOpen,

        products,
        productsLoading,
        productsError,
        refreshProducts,
        categories,
        categoriesLoading,
        categoriesError,

        cart,
        lines,
        cartCount,
        add,
        setQty,
        clearCart,

        wish,
        toggleWish,
        wishlistProducts,
        accountStateLoading,
        accountStateNotice,
        accountSyncError,
        customer,
        customerToken: accountStateReady ? customerToken : null,
        authLoading: accountStateLoading,
        retryAccount,
        isLoggedIn: accountStateReady,
        logout
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export const useStore = () => useContext(Ctx);
