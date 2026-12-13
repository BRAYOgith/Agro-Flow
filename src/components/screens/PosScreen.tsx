import React, { useState } from 'react';
import { ProductItem, CartItem, FarmerRecord, CompletedReceipt } from '../../types';

interface PosScreenProps {
  products: ProductItem[];
  cart: CartItem[];
  onAddToCart: (product: ProductItem) => void;
  onUpdateCartQty: (productId: string, delta: number) => void;
  onSetCartQty?: (productId: string, qty: number) => void;
  onRemoveFromCart: (productId: string) => void;
  onClearCart: () => void;
  farmers: FarmerRecord[];
  darajaConfigured?: boolean;
  storeTillNumber?: string;
  lastReceipt?: CompletedReceipt | null;
  onClearLastReceipt?: () => void;
  onCompleteSale: (saleData: {
    cart: CartItem[];
    farmer: FarmerRecord | null;
    paymentMethod: 'M-Pesa' | 'Cash' | 'Credit';
    mpesaPhone: string;
    mpesaManualCode?: string;
    cashTendered: number;
    sendSms: boolean;
  }) => Promise<boolean>;
  isLocked?: boolean;
  onOpenSubscriptionModal?: () => void;
}

export const PosScreen: React.FC<PosScreenProps> = ({
  products,
  cart,
  onAddToCart,
  onUpdateCartQty,
  onSetCartQty,
  onRemoveFromCart,
  onClearCart,
  farmers,
  darajaConfigured = false,
  storeTillNumber = '',
  lastReceipt,
  onClearLastReceipt,
  onCompleteSale,
  isLocked = false,
  onOpenSubscriptionModal,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFarmerId, setSelectedFarmerId] = useState<string>('');
  const [mpesaPhone, setMpesaPhone] = useState('');
  const [mpesaManualCode, setMpesaManualCode] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'M-Pesa' | 'Cash' | 'Credit'>('Cash');
  const [cashTendered, setCashTendered] = useState<number>(0);
  const [sendSms, setSendSms] = useState(true);
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [activeInfoProduct, setActiveInfoProduct] = useState<ProductItem | null>(null);

  const selectedFarmer = farmers.find((f) => f.id === selectedFarmerId) || null;
  const categories = ['All', 'Fungicides', 'Insecticides', 'Fertilizers', 'Hybrid Seeds', 'Veterinary', 'Foliar', 'Hardware'];

  const filteredProducts = products.filter((p) => {
    const matchesCategory = selectedCategory === 'All' || p.category === selectedCategory || p.categoryType === selectedCategory;
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      (p.name || '').toLowerCase().includes(q) ||
      (p.actives || '').toLowerCase().includes(q) ||
      (p.pcpbReg || '').toLowerCase().includes(q);
    return matchesCategory && matchesSearch;
  });

  const subtotal = Math.round(cart.reduce((acc, item) => acc + item.product.retailPrice * item.quantity, 0) * 100) / 100;
  const changeDue = paymentMethod === 'Cash' && cashTendered > 0 ? Math.max(0, cashTendered - subtotal) : 0;

  const handleComplete = async () => {
    if (cart.length === 0 || isProcessing) return;
    setIsProcessing(true);
    try {
      const ok = await onCompleteSale({
        cart,
        farmer: selectedFarmer,
        paymentMethod,
        mpesaPhone,
        mpesaManualCode: mpesaManualCode.trim().toUpperCase(),
        cashTendered,
        sendSms,
      });
      if (ok) {
        setShowCheckoutModal(false);
        setMpesaManualCode('');
        setCashTendered(0);
      }
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="flex flex-col lg:flex-row gap-6 h-[calc(100vh-6.5rem)] select-none">
      <div className="flex-1 flex flex-col bg-white rounded-xl border border-[#dae2fd] shadow-xs overflow-hidden print:hidden">
        <div className="bg-[#f2f3ff] p-3 border-b border-[#dae2fd] flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-bold text-white bg-[#11bf36] px-2.5 py-0.5 rounded text-[11px] shadow-xs flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse"></span>
              POS-01 ONLINE
            </span>
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-white border border-gray-200 text-gray-600">
              M-Pesa: {darajaConfigured ? 'Live STK Push' : 'Manual Code Mode'}
            </span>
          </div>

          <div className="flex items-center gap-2 text-[10px] font-mono font-semibold text-gray-600">
            <span className="bg-white px-1.5 py-0.5 rounded border border-gray-200">[F1] Clear</span>
            <span className="bg-white px-1.5 py-0.5 rounded border border-gray-200">[F3] Search</span>
            <span className="bg-[#11bf36] text-white px-2 py-0.5 rounded font-bold">[F9] Pay</span>
          </div>
        </div>

        <div className="p-3 border-b border-[#dae2fd] space-y-2.5">
          <div className="relative">
            <span className="material-symbols-outlined absolute left-3 top-2.5 text-gray-400 text-lg">
              search
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Scan barcode or search SKU, active ingredient, PCPB reg..."
              className="w-full pl-10 pr-4 py-2 text-xs bg-[#faf8ff] border border-[#c0c9be] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#11bf36] focus:border-[#11bf36] focus:bg-white transition-all"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs no-scrollbar">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1 rounded-lg whitespace-nowrap text-xs font-bold transition-colors cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-[#11bf36] text-white shadow-xs'
                    : 'bg-[#eaedff] text-[#131b2e] hover:bg-[#dae2fd]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 p-3 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 auto-rows-max bg-[#faf8ff]/50">
          {filteredProducts.length === 0 ? (
            <div className="col-span-full py-12 text-center text-xs text-gray-400">
              No matching agrovet products found. Add products under Inventory &amp; Batches.
            </div>
          ) : (
            filteredProducts.map((p) => {
              const inCart = cart.find((item) => item.product.id === p.id);
              const isLowStock = p.stockCount <= p.minStock;

              return (
                <div
                  key={p.id}
                  className="bg-white rounded-xl p-3 border border-[#dae2fd] shadow-xs hover:border-[#11bf36] transition-all flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between text-[10px] text-gray-500">
                      <span>{p.category}</span>
                      <button
                        onClick={() => setActiveInfoProduct(p)}
                        className="text-gray-400 hover:text-[#11bf36] p-0.5 cursor-pointer"
                        title="View Agronomic Info"
                      >
                        <span className="material-symbols-outlined text-sm">info</span>
                      </button>
                    </div>

                    <h4 className="font-bold text-xs text-[#131b2e] mt-1 line-clamp-1">{p.name}</h4>

                    <div className="mt-2 text-[10px] flex items-center justify-between">
                      <span className="text-gray-500 truncate pr-2">{p.packageSpec}</span>
                      <span className={`font-mono shrink-0 ${isLowStock ? 'text-red-700 font-bold' : 'text-emerald-700 font-medium'}`}>
                        Stock: {p.stockCount} {p.unit}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 pt-2 border-t border-gray-100 flex items-center justify-between">
                    <div className="font-mono font-bold text-sm text-[#003b1b]">
                      KES {p.retailPrice.toLocaleString()}
                    </div>

                    <button
                      onClick={() => onAddToCart(p)}
                      disabled={p.stockCount <= 0}
                      className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer disabled:opacity-40 ${
                        inCart
                          ? 'bg-[#11bf36]/20 text-[#11bf36] border border-[#11bf36]/40'
                          : 'bg-[#11bf36] text-white hover:bg-[#0ea82f]'
                      }`}
                    >
                      {p.stockCount <= 0 ? 'Out' : inCart ? `+ (${inCart.quantity})` : 'Add'}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Right Cart Panel */}
      <div className="w-full lg:w-88 flex flex-col bg-white rounded-xl border border-[#dae2fd] shadow-sm overflow-hidden shrink-0 print:hidden">
        <div className="p-3 bg-[#f2f3ff] border-b border-[#dae2fd] flex items-center justify-between">
          <span className="font-bold text-xs text-[#131b2e] flex items-center gap-1.5">
            <span className="material-symbols-outlined text-base text-[#006a61]">shopping_cart</span>
            Active Sale Ticket
          </span>
          {cart.length > 0 && (
            <button onClick={onClearCart} className="text-[10px] font-semibold text-red-600 hover:underline cursor-pointer">
              Clear [F1]
            </button>
          )}
        </div>

        <div className="flex-1 p-3 overflow-y-auto divide-y divide-gray-100">
          {cart.length === 0 ? (
            <div className="h-48 flex flex-col items-center justify-center text-center text-gray-400">
              <span className="material-symbols-outlined text-3xl mb-1 text-gray-300">shopping_basket</span>
              <p className="text-xs font-medium">Cart is empty</p>
              <p className="text-[10px] mt-1">Supports fractional qty (e.g. 0.5 kg / 1.5 L)</p>
            </div>
          ) : (
            cart.map((item) => (
              <div key={item.product.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-[#131b2e] truncate">{item.product.name}</div>
                  <div className="text-[10px] text-gray-500">KES {item.product.retailPrice.toLocaleString()} / {item.product.unit || 'unit'}</div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <div className="flex items-center border rounded bg-gray-50">
                    <button
                      onClick={() => onUpdateCartQty(item.product.id, -1)}
                      className="w-5 h-6 flex items-center justify-center text-gray-600 hover:bg-gray-200 cursor-pointer"
                    >
                      -
                    </button>
                    <input
                      type="number"
                      step="0.25"
                      min="0.25"
                      value={item.quantity}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        if (!isNaN(val) && val > 0 && onSetCartQty) {
                          onSetCartQty(item.product.id, val);
                        }
                      }}
                      className="w-11 text-center font-mono font-bold text-xs bg-transparent focus:outline-none"
                    />
                    <button
                      onClick={() => onUpdateCartQty(item.product.id, 1)}
                      className="w-5 h-6 flex items-center justify-center text-gray-600 hover:bg-gray-200 cursor-pointer"
                    >
                      +
                    </button>
                  </div>

                  <div className="font-mono font-bold text-xs text-[#131b2e] w-16 text-right">
                    {Math.round(item.product.retailPrice * item.quantity).toLocaleString()}
                  </div>

                  <button onClick={() => onRemoveFromCart(item.product.id)} className="text-gray-400 hover:text-red-600 cursor-pointer">
                    ×
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="p-3 bg-[#faf8ff] border-t border-[#dae2fd] space-y-3">
          <div className="flex justify-between text-base font-extrabold text-[#003b1b]">
            <span>Total Payable</span>
            <span className="font-mono">KES {subtotal.toLocaleString()}</span>
          </div>

          <button
            onClick={() => setShowCheckoutModal(true)}
            disabled={cart.length === 0}
            className="w-full py-3.5 bg-[#11bf36] hover:bg-[#0ea82f] text-white disabled:opacity-50 font-bold text-xs rounded-xl shadow-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <span className="material-symbols-outlined text-base">payments</span>
            <span>Proceed to Payment Checkout [F9]</span>
          </button>
        </div>
      </div>

      {/* Product Agronomic Info Modal */}
      {activeInfoProduct && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 print:hidden">
          <div className="bg-white rounded-xl max-w-sm w-full p-4 shadow-2xl space-y-3 text-xs">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold text-sm text-[#131b2e]">{activeInfoProduct.name}</h3>
              <button onClick={() => setActiveInfoProduct(null)} className="text-gray-400 cursor-pointer">✕</button>
            </div>
            <div className="space-y-1.5">
              <div><span className="text-gray-500">Active Ingredients:</span> <strong>{activeInfoProduct.actives}</strong></div>
              <div><span className="text-gray-500">PCPB Registration:</span> <span className="font-mono font-bold">{activeInfoProduct.pcpbReg}</span></div>
              <div><span className="text-gray-500">Supplier:</span> <strong>{activeInfoProduct.supplier}</strong></div>
              <div><span className="text-gray-500">Shelf Location:</span> <strong>{activeInfoProduct.shelfLocation}</strong></div>
              {activeInfoProduct.dosageNote && (
                <div className="p-2 bg-amber-50 text-amber-900 rounded border border-amber-200 mt-2">
                  💡 {activeInfoProduct.dosageNote}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Checkout Modal */}
      {showCheckoutModal && (
        <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4 print:hidden">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4 text-xs animate-in zoom-in-95 duration-200">
            <div className="flex justify-between items-center border-b pb-2">
              <h3 className="font-bold text-sm text-[#131b2e]">Counter Checkout &amp; Payment</h3>
              <button onClick={() => setShowCheckoutModal(false)} className="text-gray-400 font-bold cursor-pointer">✕</button>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-gray-700 block">Customer Account:</label>
              <select
                value={selectedFarmerId}
                onChange={(e) => {
                  setSelectedFarmerId(e.target.value);
                  const found = farmers.find((f) => f.id === e.target.value);
                  if (found) setMpesaPhone(found.phone.replace('+254', '0').replace(/\s+/g, ''));
                }}
                className="w-full text-xs font-semibold text-[#131b2e] bg-gray-50 border border-gray-200 rounded-lg p-2"
              >
                <option value="">Walk-in Retail Customer (Cash / M-Pesa)</option>
                {farmers.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.cooperative}) - Bal: KES {f.outstandingBalance.toLocaleString()}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(['Cash', 'M-Pesa', 'Credit'] as const).map((method) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => setPaymentMethod(method)}
                  className={`py-2 rounded-lg font-bold border cursor-pointer ${
                    paymentMethod === method ? 'bg-[#003b1b] text-white border-[#003b1b]' : 'bg-gray-50 text-gray-700 border-gray-200'
                  }`}
                >
                  {method === 'Credit' ? 'Credit Book' : method}
                </button>
              ))}
            </div>

            {paymentMethod === 'M-Pesa' && (
              <div className="space-y-2.5 p-3 bg-emerald-50/60 border border-emerald-200 rounded-xl">
                {darajaConfigured ? (
                  <div className="space-y-1">
                    <label className="text-emerald-950 font-bold block">Customer M-Pesa Phone (Live STK Push):</label>
                    <input
                      type="tel"
                      value={mpesaPhone}
                      onChange={(e) => setMpesaPhone(e.target.value)}
                      placeholder="0712345678"
                      className="w-full p-2 bg-white border border-emerald-300 rounded font-mono font-bold"
                    />
                  </div>
                ) : (
                  <>
                    <div className="text-[11px] text-emerald-950">
                      Customer pays <strong>KES {subtotal.toLocaleString()}</strong> to{' '}
                      <strong>{storeTillNumber ? `Till/Paybill ${storeTillNumber}` : 'Store M-Pesa'}</strong>, then enter their Safaricom confirmation code below:
                    </div>
                    <div>
                      <label className="text-gray-700 font-bold block mb-1">M-Pesa Confirmation Code *</label>
                      <input
                        type="text"
                        value={mpesaManualCode}
                        onChange={(e) => setMpesaManualCode(e.target.value.toUpperCase())}
                        placeholder="e.g. SJL8K4M2P1"
                        className="w-full p-2 bg-white border border-emerald-300 rounded font-mono font-bold uppercase"
                      />
                    </div>
                    <div>
                      <label className="text-gray-600 block mb-1">Customer Phone (Optional for WhatsApp/SMS Receipt)</label>
                      <input
                        type="tel"
                        value={mpesaPhone}
                        onChange={(e) => setMpesaPhone(e.target.value)}
                        placeholder="0712345678"
                        className="w-full p-2 bg-white border border-gray-300 rounded font-mono"
                      />
                    </div>
                  </>
                )}
              </div>
            )}

            {paymentMethod === 'Cash' && (
              <div className="space-y-2">
                <div>
                  <label className="text-gray-600 block mb-1">Cash Tendered (KES):</label>
                  <input
                    type="number"
                    value={cashTendered || ''}
                    onChange={(e) => setCashTendered(Number(e.target.value))}
                    placeholder={String(subtotal)}
                    className="w-full p-2 bg-gray-50 border border-gray-300 rounded font-mono font-bold"
                  />
                </div>
                {cashTendered > 0 && (
                  <div className="flex justify-between text-xs font-bold text-emerald-800 px-1">
                    <span>Change Due:</span>
                    <span className="font-mono">KES {changeDue.toLocaleString()}</span>
                  </div>
                )}
              </div>
            )}

            <label className="flex items-center gap-2 text-[11px] text-gray-600 cursor-pointer">
              <input type="checkbox" checked={sendSms} onChange={(e) => setSendSms(e.target.checked)} />
              <span>Generate SMS / WhatsApp digital receipt if phone is provided</span>
            </label>

            <div className="p-3 bg-emerald-50 rounded-xl flex justify-between font-extrabold text-sm text-[#003b1b]">
              <span>Gross Payable:</span>
              <span className="font-mono">KES {subtotal.toLocaleString()}</span>
            </div>

            {isLocked ? (
              <div className="space-y-2 pt-1">
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-950 text-xs">
                  <div className="font-bold flex items-center gap-1 text-red-900">
                    <span className="material-symbols-outlined text-sm">lock</span>
                    <span>Store Operating License Expired (Locked)</span>
                  </div>
                  <p className="mt-1">
                    Your store subscription has expired. Please renew your daily license fee to unlock POS checkout.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowCheckoutModal(false);
                    onOpenSubscriptionModal?.();
                  }}
                  className="w-full py-3 bg-[#003b1b] text-[#b1f2be] font-bold text-xs rounded-xl shadow-md flex items-center justify-center gap-2 cursor-pointer hover:bg-[#14532d]"
                >
                  <span className="material-symbols-outlined text-base">payments</span>
                  <span>Renew License Now</span>
                </button>
              </div>
            ) : (
              <button
                onClick={handleComplete}
                disabled={isProcessing}
                className="w-full py-3.5 bg-[#11bf36] hover:bg-[#0ea82f] text-white font-bold text-xs rounded-xl shadow-lg cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-base">print</span>
                <span>{isProcessing ? 'Processing Sale...' : 'Complete Sale & Generate 80mm Receipt'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Printable 80mm Thermal Receipt Modal */}
      {lastReceipt && (
        <div className="fixed inset-0 bg-black/65 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-4">
            <div className="w-full font-mono text-[11px] text-black border border-dashed border-gray-400 rounded-xl p-4 space-y-2">
              <div className="text-center border-b border-dashed border-gray-400 pb-2">
                <div className="font-bold text-sm uppercase">{lastReceipt.storeName}</div>
                <div>OFFICIAL SALES RECEIPT</div>
                <div>{lastReceipt.transactionId} • {lastReceipt.time}</div>
              </div>

              <div className="space-y-1 border-b border-dashed border-gray-400 pb-2">
                <div>Customer: {lastReceipt.farmerName}</div>
                <div>Cashier: {lastReceipt.cashierName}</div>
                <div>Method: {lastReceipt.paymentMethod} ({lastReceipt.status})</div>
                {lastReceipt.channelRef && <div>Ref: {lastReceipt.channelRef}</div>}
              </div>

              <div className="space-y-1 border-b border-dashed border-gray-400 pb-2">
                {(lastReceipt.receiptItems || []).map((item, idx) => (
                  <div key={idx} className="flex justify-between gap-2">
                    <span className="truncate">
                      {item.quantity}x {item.name}
                    </span>
                    <span className="shrink-0">{item.lineTotal.toLocaleString()}</span>
                  </div>
                ))}
              </div>

              <div className="flex justify-between font-bold text-xs">
                <span>TOTAL PAID:</span>
                <span>KES {lastReceipt.totalAmount.toLocaleString()}</span>
              </div>
              <div className="text-center text-[10px] pt-1 text-gray-600">
                Thank you for farming with us!
              </div>
            </div>

            <div className="flex flex-col gap-2 print:hidden">
              <button
                onClick={() => window.print()}
                className="w-full py-2.5 bg-[#003b1b] text-[#b1f2be] font-bold rounded-xl text-xs cursor-pointer"
              >
                Print 80mm Thermal Receipt
              </button>
              {lastReceipt.smsResult?.whatsappUrl && (
                <a
                  href={lastReceipt.smsResult.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 bg-[#11bf36] text-white font-bold rounded-xl text-xs text-center"
                >
                  Send Digital Receipt via WhatsApp
                </a>
              )}
              <button
                onClick={onClearLastReceipt}
                className="w-full py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold rounded-xl text-xs cursor-pointer"
              >
                Close &amp; Next Customer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
