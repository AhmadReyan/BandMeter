import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  RotateCcw,
  Search,
  Smartphone,
  Trash2,
  Upload,
  Wifi,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  USAGE_CATEGORIES,
  exportEntriesToCsv,
  formatDataAmount,
  formatGbValue,
  formatMonthLabel,
  mbToGb,
  type NetworkType,
  type UsageCategory,
  type UsageEntry,
} from '../types/dataUsage';

interface UsageLogViewProps {
  selectedMonth: string;
  monthEntries: UsageEntry[];
  importingFile: boolean;
  onImportFile: (file: File) => Promise<void>;
  onOpenReset: () => void;
  onDeleteEntry: (entry: UsageEntry) => Promise<void>;
}

export function UsageLogView({
  selectedMonth,
  monthEntries,
  importingFile,
  onImportFile,
  onOpenReset,
  onDeleteEntry,
}: UsageLogViewProps) {
  const [networkFilter, setNetworkFilter] = useState<'all' | NetworkType>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | UsageCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return monthEntries
      .filter((entry) => {
        if (networkFilter !== 'all' && entry.networkType !== networkFilter) return false;
        if (categoryFilter !== 'all' && entry.category !== categoryFilter) return false;
        if (q) {
          const catText = (CATEGORY_LABELS[entry.category] ?? '').toLowerCase();
          const noteText = entry.note.toLowerCase();
          const dateText = entry.date.toLowerCase();
          if (!catText.includes(q) && !noteText.includes(q) && !dateText.includes(q)) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }, [monthEntries, networkFilter, categoryFilter, searchQuery]);

  const totals = useMemo(() => {
    let mobileMb = 0;
    let wifiMb = 0;
    for (const e of filteredEntries) {
      if (e.networkType === 'mobile') mobileMb += e.amountMb;
      else wifiMb += e.amountMb;
    }
    return {
      mobileGb: mbToGb(mobileMb),
      wifiGb: mbToGb(wifiMb),
      combinedGb: mbToGb(mobileMb + wifiMb),
    };
  }, [filteredEntries]);

  const handleDelete = async (entry: UsageEntry) => {
    setDeletingId(entry.id);
    try {
      await onDeleteEntry(entry);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  const handleExport = () => {
    exportEntriesToCsv(filteredEntries, `bandmeter-usage-${selectedMonth}.csv`);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await onImportFile(file);
  };

  return (
    <div className="space-y-5">
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv,.json,text/csv,application/json"
        className="hidden"
        onChange={handleFileChange}
      />

      {/* Compact 2-col Mobile / 3-col Desktop Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
          <div className="text-xs text-slate-500">Mobile Total</div>
          <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-blue-700 mt-1">
            {formatGbValue(totals.mobileGb)}
          </div>
        </div>
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4">
          <div className="text-xs text-slate-500">Wi-Fi Total</div>
          <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-teal-700 mt-1">
            {formatGbValue(totals.wifiGb)}
          </div>
        </div>
        <div className="col-span-2 sm:col-span-1 bg-white border border-slate-200/90 rounded-2xl p-4 flex sm:block items-center justify-between">
          <div className="text-xs text-slate-500">Captured Records</div>
          <div className="text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 sm:mt-1">
            {filteredEntries.length}
            <span className="text-xs font-normal text-slate-500 ml-2">
              ({formatGbValue(totals.combinedGb)})
            </span>
          </div>
        </div>
      </div>

      {/* Filters & List Container */}
      <section className="bg-white border border-slate-200/90 rounded-2xl overflow-hidden">
        <div className="p-4 border-b border-slate-100 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Touch-sized Segmented Network Filter */}
            <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 bg-slate-100 rounded-xl">
              {(['all', 'mobile', 'wifi'] as const).map((net) => (
                <button
                  key={net}
                  type="button"
                  onClick={() => setNetworkFilter(net)}
                  className={`min-h-[40px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    networkFilter === net
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {net === 'all' ? 'All' : net === 'mobile' ? 'Mobile' : 'Wi-Fi'}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <select
                aria-label="Filter by category"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'all' | UsageCategory)}
                className="min-h-[44px] px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="all">All Categories</option>
                {USAGE_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>

              <div className="relative flex-1 sm:w-56">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search history..."
                  className="w-full min-h-[44px] pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
          </div>

          {/* Action Buttons Strip */}
          <div className="grid grid-cols-3 sm:flex items-center gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={importingFile}
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              {importingFile ? 'Importing...' : 'Import'}
            </button>

            <button
              type="button"
              disabled={filteredEntries.length === 0}
              onClick={handleExport}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-xl hover:bg-slate-100 disabled:opacity-40 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export
            </button>

            <button
              type="button"
              onClick={onOpenReset}
              className="sm:ml-auto min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-red-50/70 border border-red-200 rounded-xl hover:bg-red-100/70 transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="px-6 py-14 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-900">
              {monthEntries.length === 0
                ? `No captured sessions for ${formatMonthLabel(selectedMonth)}`
                : 'No records match your active filters'}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {monthEntries.length === 0
                ? 'Active browser traffic is automatically captured and synced into this history. You can also import a carrier or router CSV/JSON usage file.'
                : 'Try switching networks, clearing search text, or selecting all categories.'}
            </p>
          </div>
        ) : (
          <>
            {/* Android Touch List Rows (< md) */}
            <div className="md:hidden divide-y divide-slate-100">
              {filteredEntries.map((entry) => {
                const isMobile = entry.networkType === 'mobile';
                return (
                  <div
                    key={entry.id}
                    className="px-4 py-3.5 min-h-[68px] flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                          isMobile ? 'bg-blue-50 text-blue-600' : 'bg-teal-50 text-teal-600'
                        }`}
                      >
                        {isMobile ? (
                          <Smartphone className="w-4 h-4" />
                        ) : (
                          <Wifi className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900 truncate">
                          {CATEGORY_LABELS[entry.category]}
                        </div>
                        <div className="text-xs text-slate-500 truncate">
                          {entry.date} · {entry.note || 'Auto-tracked'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-sm font-semibold font-mono tabular-nums text-slate-900">
                        {formatDataAmount(entry.amountMb)}
                      </span>
                      {confirmDeleteId === entry.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={deletingId === entry.id}
                            onClick={() => handleDelete(entry)}
                            className="min-h-[36px] px-2.5 text-xs font-semibold text-white bg-red-600 rounded-lg cursor-pointer"
                          >
                            {deletingId === entry.id ? '...' : 'Del'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="min-h-[36px] px-2 text-xs font-medium text-slate-600 cursor-pointer"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(entry.id)}
                          className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center text-slate-400 hover:text-red-600 rounded-xl cursor-pointer"
                          aria-label="Delete captured record"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table (md+) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-6">Date</th>
                    <th className="py-2.5 px-4">Network</th>
                    <th className="py-2.5 px-4">Category</th>
                    <th className="py-2.5 px-4">Source</th>
                    <th className="py-2.5 px-4 text-right">Amount</th>
                    <th className="py-2.5 px-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredEntries.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-6 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                        {entry.date}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                            entry.networkType === 'mobile' ? 'text-blue-700' : 'text-teal-700'
                          }`}
                        >
                          {entry.networkType === 'mobile' ? (
                            <Smartphone className="w-3.5 h-3.5" />
                          ) : (
                            <Wifi className="w-3.5 h-3.5" />
                          )}
                          {entry.networkType === 'mobile' ? 'Mobile' : 'Wi-Fi'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                        {CATEGORY_LABELS[entry.category]}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 max-w-xs truncate">
                        {entry.note || 'Auto-tracked session'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold text-slate-900 whitespace-nowrap">
                        {formatDataAmount(entry.amountMb)}
                      </td>
                      <td className="py-3 px-6 text-right whitespace-nowrap">
                        {confirmDeleteId === entry.id ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              disabled={deletingId === entry.id}
                              onClick={() => handleDelete(entry)}
                              className="px-2.5 py-1 text-xs font-medium text-white bg-red-600 rounded-md hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                            >
                              {deletingId === entry.id ? 'Deleting...' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(entry.id)}
                            className="p-2 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
                            aria-label="Delete captured record"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
