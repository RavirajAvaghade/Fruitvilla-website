import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { KEYS, SERVICEABLE_PINCODES } from '../data/config';
import { seedFruits } from '../data/seedFruits';
import { load, save } from '../services/storage';
import { makeOrderId, uid } from '../services/helpers';

const StoreCtx = createContext(null);
export const useStore = () => useContext(StoreCtx);

const initialProducts = () => {
  const saved = load(KEYS.products, null);
  return Array.isArray(saved) && saved.length ? saved : seedFruits();
};

export function StoreProvider({ children }) {
  const [products, setProducts] = useState(initialProducts);
  const [orders, setOrders] = useState(() => load(KEYS.orders, []));

  useEffect(() => { save(KEYS.products, products); }, [products]);
  useEffect(() => { save(KEYS.orders, orders); }, [orders]);

  // keep other tabs of the same browser in sync
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === KEYS.products) setProducts(load(KEYS.products, seedFruits()));
      if (e.key === KEYS.orders) setOrders(load(KEYS.orders, []));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const addProduct = useCallback((p) => {
    setProducts((list) => [...list, { ...p, id: uid() }]);
  }, []);
  const updateProduct = useCallback((id, patch) => {
    setProducts((list) => list.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }, []);
  const deleteProduct = useCallback((id) => {
    setProducts((list) => list.filter((p) => p.id !== id));
  }, []);

  const isServiceable = (pin) => SERVICEABLE_PINCODES.includes(String(pin).trim());

  // lines: [{ id, qty }]. Returns { ok, order?, error? }
  const placeOrder = useCallback(
    ({ lines, customer, address, payment }) => {
      const detailed = [];
      for (const l of lines) {
        const p = products.find((x) => x.id === l.id);
        if (!p || !p.available) return { ok: false, error: `${p ? p.name : 'An item'} is no longer available.` };
        detailed.push({ id: p.id, name: p.name, unit: p.unit, price: p.price, qty: l.qty });
      }
      const subtotal = detailed.reduce((s, l) => s + l.price * l.qty, 0);
      const order = {
        id: makeOrderId(orders),
        createdAt: new Date().toISOString(),
        customer,
        address,
        items: detailed,
        subtotal,
        delivery: payment.delivery,
        total: subtotal + payment.delivery,
        paymentMethod: payment.method,
        paymentStatus: payment.method === 'COD' ? 'Pay on Delivery' : 'Pending',
        status: 'Placed',
      };
      setOrders((o) => [order, ...o]);
      return { ok: true, order };
    },
    [products, orders]
  );

  const updateOrder = useCallback((id, patch) => {
    setOrders((list) => list.map((o) => (o.id === id ? { ...o, ...patch } : o)));
  }, []);

  return (
    <StoreCtx.Provider
      value={{ products, orders, addProduct, updateProduct, deleteProduct, placeOrder, updateOrder, isServiceable }}
    >
      {children}
    </StoreCtx.Provider>
  );
}
