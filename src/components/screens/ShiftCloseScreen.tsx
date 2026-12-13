import React, { useState, useEffect } from 'react';
import { DenominationTally, ShiftTransaction, ShiftSummary, ScreenType } from '../../types';
import { api } from '../../services/api';

interface ShiftCloseScreenProps {
  transactions: ShiftTransaction[];
  denominations: DenominationTally[];
  shiftSummary: ShiftSummary | null;
  cashierName: string;
  storeName: string;
  onUpdateDenominationCount: (denomination: string, count: number) => void;
  onRefreshShift: (openingFloat?: number) => void;
  onNavigate: (screen: ScreenType) => void;
}

export const ShiftCloseScreen: React.FC<ShiftCloseScreenProps> = ({
  transactions,
  denominations,
  shiftSummary,
  cashierName,
  storeName,
  onUpdateDenominationCount,
  onRefreshShift,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'reconciliation' | 'daraja' | 'print'>('reconciliation');
  const [openingFloat, setOpeningFloat] = useState<number>(shiftSummary?.openingFloat ?? 5000);
  const [managerPin, setManagerPin] = useState('');
  const [shiftFinalized, setShiftFinalized] = useState(false);
  const [sealedReport, setSealedReport] = useState<any>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (shiftSummary && shiftSummary.openingFloat !== openingFloat) {
      setOpeningFloat(shiftSummary.openingFloat);
    }
  }, [shiftSummary?.openingFloat]);

  const totalCashSales = shiftSummary?.totalCashSales ?? 0;
  const totalMpesaSales = shiftSummary?.mpesaSales ?? 0;
  const totalCreditSales = shiftSummary?.creditSales ?? 0;
  const systemExpectedCash = openingFloat + totalCashSales;
  const physicalCashTotal = Array.isArray(denominations)
    ? denominations.reduce((acc, d) => acc + d.unitValue * d.count, 0)
    : 0;
  const variance = physicalCashTotal - systemExpectedCash;
  const netSafeDrop = Math.max(0, physicalCashTotal - openingFloat);

  const handleFinalizeShift = async () => {
    setErrorMsg(null);
    if (!managerPin || managerPin.trim().length < 4) {
      setErrorMsg('Enter 4-digit Manager Authorization PIN to seal shift.');
      return;
    }
    try {
      const res = await api.lockShift(managerPin, openingFloat);
      setSealedReport(res);
      setShiftFinalized(true);
      setManagerPin('');
      onRefreshShift(openingFloat);
    } catch (err: any) {
      setErrorMsg(err.message || 'Invalid Manager Authorization PIN');
    }
  };

  return (
    <div className="space-y-6 pb-12 select-none">
      <div className="bg-white rounded-xl p-4 border border-[#dae2fd] border-t-4 border-t-[#11bf36] shadow-xs flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div>
          <h2 className="font-bold text-sm text-[#131b2e]">
            Shift Register &amp; Daily Closeout (Z-Report)
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Cashier: <strong>{cashierName}</strong> • {storeName} • Counting transactions since{' '}
            <span className="font-mono">{shiftSummary?.sinceTimestamp || 'Today'}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveSubTab('print')}
            className="px-3.5 py-1.5 bg-[#eaedff] text-[#003b1b] rounded-lg text-xs font-bold hover:bg-[#d2d9f4] transition-colors cursor-pointer"
          >
            Preview / Print 80mm Z-Report
          </button>
          <button
            onClick={handleFinalizeShift}
            disabled={shiftFinalized}
            className="px-4 py-2 bg-[#11bf36] hover:bg-[#0ea82f] text-white rounded-lg text-xs font-bold disabled:opacity-50 transition-all shadow-md cursor-pointer"
          >
            {shiftFinalized ? 'Shift Sealed ✓' : 'Lock Till & Finalize'}
          </button>
        </div>
      </div>

      {/* Live Cash Reconciliation KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs print:hidden">
        <div className="bg-white p-3.5 rounded-xl border border-[#dae2fd]">
          <div className="text-[10px] uppercase font-bold text-gray-500">Opening Float</div>
          <input
            type="number"
            min={0}
            step={100}
            value={openingFloat}
            onChange={(e) => {
              const val = Math.max(0, Number(e.target.value) || 0);
              setOpeningFloat(val);
              onRefreshShift(val);
            }}
            className="mt-1 w-full font-mono font-bold text-sm text-[#131b2e] bg-gray-50 border border-gray-200 rounded px-2 py-0.5"
          />
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-[#dae2fd]">
          <div className="text-[10px] uppercase font-bold text-gray-500">Shift Cash Sales</div>
          <div className="font-mono font-extrabold text-base text-[#003b1b] mt-1">
            KES {totalCashSales.toLocaleString()}
          </div>
          <div className="text-[10px] text-gray-500">Expected: KES {systemExpectedCash.toLocaleString()}</div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-[#dae2fd]">
          <div className="text-[10px] uppercase font-bold text-gray-500">Physical Count</div>
          <div className="font-mono font-extrabold text-base text-[#131b2e] mt-1">
            KES {physicalCashTotal.toLocaleString()}
          </div>
          <div className="text-[10px] text-gray-500">Safe Drop: KES {netSafeDrop.toLocaleString()}</div>
        </div>
        <div
          className={`p-3.5 rounded-xl border ${
            variance === 0
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : variance < 0
              ? 'bg-red-50 border-red-200 text-red-950'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          <div className="text-[10px] uppercase font-bold">Cash Variance</div>
          <div className="font-mono font-extrabold text-base mt-1">
            {variance >= 0 ? '+' : ''}KES {variance.toLocaleString()}
          </div>
          <div className="text-[10px]">{variance === 0 ? 'Balanced' : variance < 0 ? 'Shortage' : 'Surplus'}</div>
        </div>
        <div className="bg-white p-3.5 rounded-xl border border-[#dae2fd]">
          <div className="text-[10px] uppercase font-bold text-gray-500">Non-Cash (Shift)</div>
          <div className="font-mono font-bold text-xs text-emerald-800 mt-1">
            M-Pesa: KES {totalMpesaSales.toLocaleString()}
          </div>
          <div className="font-mono font-bold text-xs text-amber-800">
            Credit: KES {totalCreditSales.toLocaleString()}
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-800 rounded-xl text-xs font-bold print:hidden">
          {errorMsg}
        </div>
      )}

      {sealedReport && (
        <div className="p-4 bg-emerald-50 border border-emerald-300 text-emerald-950 rounded-xl text-xs space-y-1 print:hidden">
          <div className="font-bold text-sm">Shift {sealedReport.shiftId} Sealed &amp; Recorded!</div>
          <div>
            Sealed by <strong>{sealedReport.sealedBy}</strong> • Countersigned by{' '}
            <strong>{sealedReport.authorizedBy}</strong> • Variance:{' '}
            <strong className="font-mono">KES {Number(sealedReport.variance).toLocaleString()}</strong>
          </div>
        </div>
      )}

      <div className="flex border-b border-gray-200 gap-6 text-sm font-semibold print:hidden">
        <button
          onClick={() => setActiveSubTab('reconciliation')}
          className={`pb-3 relative transition-colors cursor-pointer ${
            activeSubTab === 'reconciliation' ? 'text-[#11bf36]' : 'text-gray-500 hover:text-gray-800'
          }`}
        >
          Physical Cash Reconciliation
          {activeSubTab === 'reconciliation' && <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#11bf36]"></span>}
        </button>
        <button
          onClick={() => setActiveSubTab('daraja')}
          className={`pb-3 relative transition-colors cursor-pointer ${
            activeSubTab === 'daraja' ? 'text-[#11bf36]' : 'text-gray-500 hover:text-gray-800'
          }`}
        >
          M-Pesa Audit Stream
          {activeSubTab === 'daraja' && <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#11bf36]"></span>}
        </button>
        <button
          onClick={() => setActiveSubTab('print')}
          className={`pb-3 relative transition-colors cursor-pointer ${
            activeSubTab === 'print' ? 'text-[#11bf36]' : 'text-gray-500 hover:text-gray-800'
          }`}
        >
          80mm Z-Report Slip
          {activeSubTab === 'print' && <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#11bf36]"></span>}
        </button>
      </div>

      {activeSubTab === 'reconciliation' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-white rounded-xl p-5 border border-[#dae2fd] shadow-xs">
            <h3 className="font-bold text-sm text-[#131b2e] mb-3">Physical Cash Denomination Audit</h3>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b text-gray-500 uppercase text-[10px] bg-gray-50">
                  <th className="py-2.5 px-3">Denomination</th>
                  <th className="py-2.5 px-3 text-right">Unit Value</th>
                  <th className="py-2.5 px-3 text-center">Count / Tally</th>
                  <th className="py-2.5 px-3 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {(Array.isArray(denominations) ? denominations : []).map((d) => (
                  <tr key={d.denomination}>
                    <td className="py-2.5 px-3 font-semibold">{d.denomination}</td>
                    <td className="py-2.5 px-3 text-right font-mono">KES {d.unitValue}</td>
                    <td className="py-2.5 px-3 text-center">
                      <input
                        type="number"
                        min={0}
                        value={d.count}
                        onChange={(e) =>
                          onUpdateDenominationCount(d.denomination, Math.max(0, parseInt(e.target.value) || 0))
                        }
                        className="w-16 text-center font-mono font-bold text-xs bg-gray-50 border rounded py-1"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-[#003b1b]">
                      KES {(d.unitValue * d.count).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-white rounded-xl p-5 border border-[#dae2fd] shadow-xs space-y-4 text-xs">
            <h3 className="font-bold text-sm text-[#131b2e]">Manager Lock Authorization</h3>
            <p className="text-gray-500">
              Locking the shift writes an immutable Z-Report audit entry and resets denomination tallies for the next cashier shift.
            </p>
            <div className="space-y-2">
              <label className="text-gray-600 block font-semibold">Manager Authorization PIN:</label>
              <input
                type="password"
                maxLength={4}
                value={managerPin}
                onChange={(e) => setManagerPin(e.target.value)}
                placeholder="4-digit Manager PIN"
                className="w-full p-2.5 bg-gray-50 border border-gray-300 rounded-lg font-mono"
              />
            </div>
            <button
              onClick={handleFinalizeShift}
              disabled={shiftFinalized}
              className="w-full py-2.5 bg-[#003b1b] hover:bg-[#14532d] text-[#b1f2be] rounded-xl font-bold disabled:opacity-50 cursor-pointer"
            >
              {shiftFinalized ? 'Shift Sealed ✓' : 'Confirm Dual-Signature Lock'}
            </button>
          </div>
        </div>
      )}

      {activeSubTab === 'daraja' && (
        <div className="bg-white rounded-xl p-5 border border-[#dae2fd] shadow-xs">
          <h3 className="font-bold text-sm text-[#131b2e] mb-3">M-Pesa Payment Verification Log</h3>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b text-gray-500 uppercase text-[10px] bg-gray-50">
                <th className="py-2 px-3">M-Pesa Code / Ref</th>
                <th className="py-2 px-3">Time</th>
                <th className="py-2 px-3">Customer</th>
                <th className="py-2 px-3 text-right">Amount</th>
                <th className="py-2 px-3 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 font-mono">
              {transactions.filter((t) => t.channel === 'M-Pesa').length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-4 text-center text-gray-400 font-sans">
                    No M-Pesa transactions recorded yet.
                  </td>
                </tr>
              ) : (
                transactions
                  .filter((t) => t.channel === 'M-Pesa')
                  .map((t) => (
                    <tr key={t.id} className="hover:bg-gray-50">
                      <td className="py-2 px-3 font-bold">{t.channelRef || t.id}</td>
                      <td className="py-2 px-3 text-gray-500 font-sans">{t.time}</td>
                      <td className="py-2 px-3 font-sans">{t.farmerName}</td>
                      <td className="py-2 px-3 text-right font-bold text-[#003b1b]">KES {t.totalAmount.toLocaleString()}</td>
                      <td className="py-2 px-3 text-center font-bold font-sans">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] ${
                            t.status === 'Cleared'
                              ? 'bg-emerald-100 text-emerald-800'
                              : t.status === 'Pending M-Pesa'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-red-100 text-red-800'
                          }`}
                        >
                          {t.status}
                        </span>
                      </td>
                    </tr>
                  ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {activeSubTab === 'print' && (
        <div className="flex flex-col items-center gap-4">
          <div className="w-[80mm] max-w-full bg-white border border-gray-300 rounded-xl p-5 font-mono text-[11px] text-black shadow-sm space-y-2">
            <div className="text-center border-b border-dashed border-gray-400 pb-2">
              <div className="font-bold text-sm uppercase">{storeName}</div>
              <div>AGROFLOW SHIFT Z-REPORT</div>
              <div>{new Date().toLocaleString('en-KE')}</div>
            </div>
            <div className="space-y-1 border-b border-dashed border-gray-400 pb-2">
              <div className="flex justify-between"><span>Cashier:</span><span>{cashierName}</span></div>
              <div className="flex justify-between"><span>Shift Tx Count:</span><span>{shiftSummary?.txCount ?? 0}</span></div>
            </div>
            <div className="space-y-1 border-b border-dashed border-gray-400 pb-2">
              <div className="flex justify-between"><span>Opening Float:</span><span>KES {openingFloat.toLocaleString()}</span></div>
              <div className="flex justify-between"><span>Cash Sales:</span><span>KES {totalCashSales.toLocaleString()}</span></div>
              <div className="flex justify-between font-bold"><span>Expected Cash:</span><span>KES {systemExpectedCash.toLocaleString()}</span></div>
              <div className="flex justify-between font-bold"><span>Physical Cash:</span><span>KES {physicalCashTotal.toLocaleString()}</span></div>
              <div className="flex justify-between font-bold"><span>Variance:</span><span>KES {variance.toLocaleString()}</span></div>
            </div>
            <div className="space-y-1 border-b border-dashed border-gray-400 pb-2">
              <div className="flex justify-between"><span>M-Pesa Sales:</span><span>KES {totalMpesaSales.toLocaleString()}</span></div>
              <div className="flex justify-between"><span>Credit Book:</span><span>KES {totalCreditSales.toLocaleString()}</span></div>
              <div className="flex justify-between font-bold">
                <span>TOTAL SHIFT SALES:</span>
                <span>KES {(totalCashSales + totalMpesaSales + totalCreditSales).toLocaleString()}</span>
              </div>
            </div>
            <div className="pt-2 text-center text-[10px]">
              <div>Cashier Sign: ________________</div>
              <div className="mt-2">Manager Sign: ________________</div>
            </div>
          </div>

          <button
            onClick={() => window.print()}
            className="px-5 py-2.5 bg-[#003b1b] text-[#b1f2be] font-bold rounded-xl text-xs cursor-pointer print:hidden"
          >
            Print 80mm Thermal Z-Report
          </button>
        </div>
      )}
    </div>
  );
};
