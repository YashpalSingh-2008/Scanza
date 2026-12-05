import React from 'react';
import { motion } from 'framer-motion';
import { X } from 'lucide-react';
import type {
  RestaurantProfile,
  ServiceRequestOption,
  ServiceRequestRecord,
} from '../../types/scanza';
import { getServiceRequestStatusLabel } from '../../utils/scanzaFormatters';
import { ServiceIcon } from './MenuShared';

interface ServiceRequestModalProps {
  restaurant: RestaurantProfile;
  tableNumber: string;
  serviceNote: string;
  onServiceNoteChange: (val: string) => void;
  serviceRequests: ServiceRequestRecord[];
  onSendRequest: (option: ServiceRequestOption) => void;
  onClose: () => void;
}

export const ServiceRequestModal: React.FC<ServiceRequestModalProps> = ({
  restaurant,
  tableNumber,
  serviceNote,
  onServiceNoteChange,
  serviceRequests,
  onSendRequest,
  onClose,
}) => {
  return (
    <motion.div
      className="sm-backdrop centered"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={onClose}
    >
      <motion.div
        className="sm-sheet"
        role="dialog"
        aria-modal="true"
        aria-label="Table Service Requests"
        initial={{ y: 36, opacity: 0.9 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 36, opacity: 0 }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm-sheet-header">
          <div>
            <h2 className="sm-sheet-title">Table {tableNumber} Service</h2>
            <span style={{ fontSize: 12, color: 'var(--sm-muted)' }}>
              Tap a quick request to alert the floor team in the dashboard
            </span>
          </div>
          <button
            type="button"
            className="sm-close-btn"
            onClick={onClose}
            aria-label="Close service requests"
          >
            <X size={18} />
          </button>
        </div>

        <div className="sm-sheet-body">
          <div className="sm-service-grid">
            {restaurant.serviceRequestOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className="sm-service-tile"
                onClick={() => onSendRequest(opt)}
              >
                <span className="sm-service-tile-icon">
                  <ServiceIcon icon={opt.icon} />
                </span>
                <strong style={{ fontSize: 14 }}>{opt.label}</strong>
                <span style={{ fontSize: 12, color: 'var(--sm-muted)' }}>{opt.description}</span>
              </button>
            ))}
          </div>

          <div style={{ marginTop: 16 }}>
            <label
              htmlFor="sm-service-note"
              className="sm-detail-block-title"
              style={{ display: 'block' }}
            >
              Optional Note for Server
            </label>
            <input
              id="sm-service-note"
              type="text"
              className="sm-search-input"
              style={{ paddingLeft: 14, paddingRight: 14, borderRadius: 10 }}
              placeholder="e.g., 2 glasses of warm water, baby chair..."
              value={serviceNote}
              onChange={(e) => onServiceNoteChange(e.target.value)}
              maxLength={120}
            />
          </div>

          {serviceRequests.length > 0 && (
            <div className="sm-detail-block" style={{ marginTop: 18 }}>
              <h4 className="sm-detail-block-title">Recent Requests for {tableNumber}</h4>
              {serviceRequests.slice(0, 4).map((req) => (
                <div
                  key={req.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 13,
                    padding: '6px 0',
                    borderBottom: '1px solid var(--sm-border)',
                  }}
                >
                  <span>
                    <strong>{req.label}</strong>
                    {req.note ? ` — ${req.note}` : ''}
                  </span>
                  <span style={{ color: 'var(--sm-muted)' }}>
                    {getServiceRequestStatusLabel(req.status)} · {req.createdAt}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
};
