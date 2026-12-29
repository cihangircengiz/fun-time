import React from 'react';
import { Wallet, X } from 'lucide-react';
import NightLedgerView from './NightLedgerView.jsx';

export default function KasaModal({
  ledger,
  onDeleteRound = null,
  onResetLedger = null,
  onClose,
}) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel kasa-modal-panel" style={{ width: 'min(860px, 100%)' }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <Wallet size={24} color="#ffe59e" />
            <h2 className="modal-title">Gece Kasası &amp; Hesaplaşma</h2>
          </div>
          {onClose && (
            <button type="button" className="icon-btn" onClick={onClose}>
              <X size={18} />
            </button>
          )}
        </div>

        <NightLedgerView
          ledger={ledger}
          onDeleteRound={onDeleteRound}
          onResetLedger={onResetLedger}
        />
      </div>
    </div>
  );
}
